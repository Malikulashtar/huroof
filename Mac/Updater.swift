import AppKit
import CryptoKit

/// Looks on GitHub for a newer Huroof, asks, and puts it in place of this one. It only reads from GitHub; nothing
/// about your pages is sent.
@MainActor
final class Updater: NSObject {
    static let shared = Updater()

    weak var app: App?
    /// Set when the app is only checking itself: buttons are pressed by themselves, and the feed is a file.
    var test: UpdateTest?

    private(set) var isBusy = false
    /// Version that is waiting next to this one. It takes its place when the app closes.
    private var ready: String?
    /// Open again after closing.
    private(set) var restarts = false
    private let installer = UpdateInstaller(bundle: Bundle.main.bundleURL)
    private var timer: Timer?
    private var lastCheck = Date.distantPast
    /// Set by "Later": the same version is not offered again until then, or until the app is next opened.
    private var later: (version: String, until: Date)?
    /// A version that was found while the app was in the background or busy with something else.
    private var waiting: AppUpdate?
    private var task: URLSessionDownloadTask?
    private var watch: NSKeyValueObservation?

    private let hour: TimeInterval = 3600
    private static let key = "looksForUpdates"

    var installed: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0" }
    private var system: String { let v = ProcessInfo.processInfo.operatingSystemVersion; return "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)" }

    var isAutomatic: Bool {
        get { UserDefaults.standard.object(forKey: Updater.key) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: Updater.key); if newValue { checkQuietly() } }
    }

    // MARK: Checking

    func start() {
        try? FileManager.default.removeItem(at: folder)
        installer.tidy()
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.tick() }
        timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { _ in Task { @MainActor in Updater.shared.tick() } }
    }

    /// Called every few minutes and whenever the app comes to the front.
    func tick() {
        if let u = waiting { offer(u) } else if Date().timeIntervalSince(lastCheck) > hour { checkQuietly() }
    }

    private func checkQuietly() { if isAutomatic, !isBusy { check(asked: false) } }

    @objc func checkNow(_ sender: Any?) { if !isBusy { check(asked: true) } }

    private func check(asked: Bool) {
        isBusy = true; lastCheck = Date()
        var request = URLRequest(url: test?.feed ?? AppUpdate.feed, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: request) { data, response, _ in
            let code = Updater.code(response)
            let found = code == 200 ? data.flatMap { try? AppUpdate.read($0) } : nil
            DispatchQueue.main.async { self.finished(found, asked: asked, reached: code != nil) }
        }.resume()
    }

    /// The answer of the server. A file, which only the self-test reads, counts as found.
    nonisolated private static func code(_ r: URLResponse?) -> Int? { (r as? HTTPURLResponse)?.statusCode ?? (r?.url?.isFileURL == true ? 200 : nil) }

    private func finished(_ found: AppUpdate?, asked: Bool, reached: Bool) {
        isBusy = false
        guard let u = found else {
            if asked { tell("Huroof could not look for updates.", reached ? "GitHub answered, but the list of versions could not be read. Try again later." : "Check your internet connection and try again.") }
            return
        }
        if asked, let ready, let has = AppVersion(ready), let new = AppVersion(u.version), new <= has { askToRestart(ready); return }
        if u.isUseful(installed: ready ?? installed, system: system) {
            if asked { later = nil }
            offer(u, asked: asked)
        } else if asked {
            if let new = AppVersion(u.version), let old = AppVersion(installed), new > old {
                tell("Huroof \(u.version) needs macOS \(u.system) or later.", "You have Huroof \(installed), the newest version for this Mac.")
            } else {
                tell("You have the newest version.", "Huroof \(installed) is up to date.")
            }
        }
    }

    // MARK: Asking

    /// The window to ask in. Nil while the app is in the background or another question is open.
    private var window: NSWindow? {
        guard test != nil || NSApp.isActive, NSApp.modalWindow == nil, let w = app?.window, w.isVisible, w.attachedSheet == nil else { return nil }
        return w
    }

    /// Asks, unless pages are being read or another question is open. Then it waits.
    private func offer(_ u: AppUpdate, asked: Bool = false) {
        if let l = later, l.version == u.version, l.until > Date() { waiting = nil; return }
        waiting = u
        guard !isBusy, window != nil, let app else { return }
        isBusy = true
        app.isWorking { working in
            self.isBusy = false
            guard asked || !working, let window = self.window else { return }
            self.ask(u, in: window)
        }
    }

    private func ask(_ u: AppUpdate, in window: NSWindow) {
        waiting = nil; isBusy = true
        let a = NSAlert()
        a.messageText = "Huroof \(u.version) is here. Update now?"
        a.informativeText = "You have version \(installed)." + (u.notes.isEmpty ? "" : "\n\nNew in this version:\n" + u.notes.prefix(6).map { "• " + $0 }.joined(separator: "\n"))
        a.addButton(withTitle: "Update"); a.addButton(withTitle: "Later")
        press(a, picture: true)
        a.beginSheetModal(for: window) { r in
            self.isBusy = false
            if r == .alertFirstButtonReturn { DispatchQueue.main.async { self.download(u, in: window) } } else { self.postpone(u) }
        }
    }

    private func postpone(_ u: AppUpdate) { later = (u.version, Date().addingTimeInterval(24 * hour)) }

    /// In a self-test: presses the first button by itself.
    private func press(_ a: NSAlert, picture: Bool = false) {
        guard let test else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            if picture { test.photograph(a.window) }
            print("SELF-TEST ASKED:", a.messageText); fflush(stdout)
            a.buttons[0].performClick(nil)
        }
    }

    private func tell(_ title: String, _ text: String) {
        if test != nil { print("SELF-TEST SAID:", title, text); fflush(stdout); exit(2) }
        let a = NSAlert()
        a.messageText = title; a.informativeText = text
        a.addButton(withTitle: "OK")
        if let window { a.beginSheetModal(for: window) } else { a.runModal() }
    }

    // MARK: Downloading and installing

    private var folder: URL { FileManager.default.temporaryDirectory.appendingPathComponent("Huroof Update", isDirectory: true) }

    private func download(_ u: AppUpdate, in window: NSWindow) {
        guard !isBusy, let from = (test.map { $0.feed.deletingLastPathComponent().appendingPathComponent(u.file) } ?? u.download) else { return }
        switch installer.obstacle {
        case .notInApplications?:
            postpone(u)
            tell("Move Huroof to Applications first.", "It is running from the disk image or from Downloads, where it cannot update itself. Drag it onto Applications and open it from there. It will ask you again.")
            return
        case .some:
            postpone(u)
            tell("Huroof cannot update itself here.", "You are not allowed to change the folder it is in. Drag Huroof into the Applications folder of your own account and open it from there.")
            return
        case nil: break
        }
        isBusy = true
        let bar = NSProgressIndicator(), label = NSTextField(labelWithString: "Downloading Huroof \(u.version)")
        bar.isIndeterminate = false; bar.minValue = 0; bar.maxValue = 1
        label.font = .boldSystemFont(ofSize: 13)
        let cancel = NSButton(title: "Cancel", target: self, action: #selector(stop)); cancel.keyEquivalent = "\u{1b}"
        let stack = NSStackView(views: [label, bar, cancel])
        stack.orientation = .vertical; stack.alignment = .leading; stack.spacing = 14
        stack.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 20, right: 20)
        bar.widthAnchor.constraint(equalToConstant: 340).isActive = true
        let sheet = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 380, height: 130), styleMask: [.titled], backing: .buffered, defer: false)
        sheet.contentView = stack
        window.beginSheet(sheet)

        let folder = self.folder, image = folder.appendingPathComponent(u.file), installer = self.installer
        let task = URLSession.shared.downloadTask(with: URLRequest(url: from, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 60)) { file, response, error in
            // The downloaded file is gone once this closure returns, so it is checked and moved here.
            var good = false
            if let file, Updater.code(response) == 200, let data = try? Data(contentsOf: file, options: .mappedIfSafe), data.count == u.size {
                let sum = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
                if sum == u.sha256.lowercased() {
                    let fm = FileManager.default
                    try? fm.removeItem(at: folder)
                    try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
                    good = (try? fm.moveItem(at: file, to: image)) != nil
                }
            }
            let stopped = (error as? URLError)?.code == .cancelled
            guard good else {
                DispatchQueue.main.async {
                    self.end(sheet, in: window)
                    self.postpone(u)
                    if !stopped { self.tell("The new version could not be downloaded.", "Your Huroof was not changed. Check your internet connection, then choose Check for Updates in the Huroof menu.") }
                }
                return
            }
            DispatchQueue.main.async { self.task = nil; label.stringValue = "Installing Huroof \(u.version)"; bar.isIndeterminate = true; bar.startAnimation(nil); cancel.isEnabled = false }
            let result = Result { try installer.prepare(image: image, version: u.version) }
            DispatchQueue.main.async {
                self.end(sheet, in: window)
                switch result {
                case .success:
                    try? FileManager.default.removeItem(at: folder)
                    self.ready = u.version
                    self.askToRestart(u.version)
                case .failure(let e): self.failed(u, e, image: image, in: window)
                }
            }
        }
        watch = task.progress.observe(\.fractionCompleted) { p, _ in
            let f = p.fractionCompleted
            DispatchQueue.main.async { bar.doubleValue = f }
        }
        self.task = task
        task.resume()
    }

    @objc private func stop() { task?.cancel() }

    private func end(_ sheet: NSWindow, in window: NSWindow) {
        watch = nil; task = nil; isBusy = false
        window.endSheet(sheet)
    }

    private func reason(_ e: Error) -> String {
        switch e as? UpdateInstaller.Problem {
        case .damaged?: return "The downloaded app is not complete."
        case .noPermission?: return "macOS did not allow Huroof to be replaced."
        case .notInApplications?: return "Huroof has to be in Applications."
        case .failed(let text)?: return text
        case nil: return e.localizedDescription
        }
    }

    private func failed(_ u: AppUpdate, _ e: Error, image: URL, in window: NSWindow) {
        if test != nil { print("SELF-TEST SAID: not installed.", reason(e)); fflush(stdout); exit(3) }
        postpone(u)
        let a = NSAlert()
        a.messageText = "The update could not be installed."
        a.informativeText = "Your Huroof was not changed. \(reason(e))\n\nYou can try again, or open the disk image and drag the new version onto Applications yourself."
        a.addButton(withTitle: "Try Again"); a.addButton(withTitle: "Cancel"); a.addButton(withTitle: "Open Disk Image")
        a.beginSheetModal(for: window) { r in
            if r == .alertFirstButtonReturn { DispatchQueue.main.async { self.download(u, in: window) } }
            if r == .alertThirdButtonReturn { NSWorkspace.shared.open(image) }
        }
    }

    private func askToRestart(_ version: String) {
        let a = NSAlert()
        a.messageText = "Huroof \(version) is ready."
        a.informativeText = "Restart Huroof to use it. Your batch comes back as you left it. If you choose Later, the new version will be there the next time you open Huroof."
        a.addButton(withTitle: "Restart Now"); a.addButton(withTitle: "Later")
        let done: (NSApplication.ModalResponse) -> Void = { r in
            guard r == .alertFirstButtonReturn else { return }
            // Not from the main queue: the page still has to answer while the app is closing.
            self.perform(#selector(self.restart), with: nil, afterDelay: 0, inModes: [.common])
        }
        press(a)
        if let window { a.beginSheetModal(for: window, completionHandler: done) } else { done(a.runModal()) }
    }

    @objc private func restart() {
        restarts = true
        NSApp.terminate(nil)
        // Still here: the new version could not be put in place.
        restarts = false
    }

    /// Called when nothing stands in the way of closing any more. False keeps the app open.
    func finish() -> Bool {
        guard let version = ready else { return true }
        do {
            try installer.swap()
            ready = nil
            if restarts { try? installer.reopen(after: ProcessInfo.processInfo.processIdentifier) }
            return true
        } catch {
            ready = nil
            installer.tidy()
            guard restarts else { return true }
            let a = NSAlert()
            a.messageText = "Huroof \(version) could not be installed."
            a.informativeText = "Your Huroof was not changed. \(reason(error))"
            a.addButton(withTitle: "OK")
            a.runModal()
            return false
        }
    }
}
