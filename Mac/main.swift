import AppKit
import UniformTypeIdentifiers
import WebKit

/// Serves the page that is inside the app, and the files that are being opened. An address of its own lets the page keep your work between visits.
final class Page: NSObject, WKURLSchemeHandler {
    var opened: [String: URL] = [:]
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let path = task.request.url?.path ?? ""
        let file = path == "/" ? Bundle.main.url(forResource: "Huroof", withExtension: "html") : path.hasPrefix("/open/") ? opened.removeValue(forKey: String(path.dropFirst(6))) : nil
        guard let url = task.request.url, let file, let data = try? Data(contentsOf: file, options: .mappedIfSafe),
              let head = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": path == "/" ? "text/html; charset=utf-8" : "application/octet-stream", "Content-Length": String(data.count)])
        else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        task.didReceive(head); task.didReceive(data); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@MainActor
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuDelegate, NSMenuItemValidation, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    private let page = Page()
    private var loaded = false
    private var waiting: [URL] = []
    /// Files on their way from the page, piece by piece.
    private var arriving: [String: URL] = [:]
    private var hasBatch = false, chosen = 0
    /// Set once the question about saving has been answered.
    private var settled = false, drops = false
    /// In a self-test: the buttons to press, one for each time it asks.
    var answers: [Int] = []
    private var leaving: (() -> Void)?
    private let recent = NSMenu(title: "Open Recent")
    private let test = SelfTest(CommandLine.arguments), updateTest = UpdateTest(CommandLine.arguments)
    private let batch = UTType(exportedAs: "com.huroof.batch")

    func applicationDidFinishLaunching(_ note: Notification) {
        let setup = WKWebViewConfiguration()
        setup.setURLSchemeHandler(page, forURLScheme: "huroof")
        setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "save")
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1360, height: 860), configuration: setup)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Huroof"
        window.contentMinSize = NSSize(width: 820, height: 560)
        window.contentView = web
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        if test == nil, updateTest == nil { window.setFrameAutosaveName("Huroof") }
        window.makeKeyAndOrderFront(nil)
        NSApp.mainMenu = menu()
        NSApp.activate(ignoringOtherApps: true)
        web.load(URLRequest(url: URL(string: "huroof://app/")!))
        Updater.shared.app = self
        Updater.shared.test = updateTest
        if test == nil, updateTest?.asks != true { Updater.shared.start() }
    }
    func applicationDidBecomeActive(_ n: Notification) { if test == nil, updateTest == nil { Updater.shared.tick() } }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // MARK: Closing

    func windowShouldClose(_ sender: NSWindow) -> Bool { NSApp.terminate(nil); return false }
    /// The page keeps the last changes first, and a new version that is ready takes the place of this one.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard loaded else { return Updater.shared.finish() ? .terminateNow : .terminateCancel }
        guard leaving == nil else { return .terminateLater }
        if window.isDocumentEdited, !settled, !Updater.shared.restarts, updateTest == nil, !askToSave() { return .terminateCancel }
        leaving = { [weak self] in
            self?.leaving = nil; self?.settled = false; self?.drops = false
            sender.reply(toApplicationShouldTerminate: Updater.shared.finish())
        }
        web.callAsyncJavaScript("await keepNow(drop)", arguments: ["drop": drops], in: nil, in: .page) { _ in self.leaving?() }
        // Closes in any case, even if the page does not answer.
        let limit = Timer(timeInterval: 5, repeats: false) { _ in MainActor.assumeIsolated { self.leaving?() } }
        RunLoop.main.add(limit, forMode: .common)
        return .terminateLater
    }

    /// Asks about work that is not saved. False means stay: for good, or until it is saved.
    private func askToSave() -> Bool {
        window.deminiaturize(nil); window.makeKeyAndOrderFront(nil)
        let a = NSAlert(), named = window.representedURL != nil
        a.messageText = named ? "Save changes to “\(window.title)” before closing?" : "Save your batch before closing?"
        a.informativeText = (chosen > 0 ? "You have chosen \(chosen) \(chosen == 1 ? "glyph" : "glyphs"). " : "") + (named ? "Your changes will be lost if you don’t save them." : "Your pages, choices and cuts are saved together in one file.")
        a.addButton(withTitle: named ? "Save" : "Save…"); a.addButton(withTitle: "Cancel"); a.addButton(withTitle: "Don’t Save")
        if !answers.isEmpty {
            let n = answers.removeFirst()
            RunLoop.main.add(Timer(timeInterval: 0.8, repeats: false) { _ in MainActor.assumeIsolated { print("SELF-TEST ASKED:", a.messageText, "→", a.buttons[n].title); fflush(stdout); a.buttons[n].performClick(nil) } }, forMode: .common)
        }
        switch a.runModal() {
        case .alertFirstButtonReturn:
            web.callAsyncJavaScript("return await save()", arguments: [:], in: nil, in: .page) { r in
                guard (try? r.get()) as? Bool == true else { return }
                self.settled = true
                self.perform(#selector(self.close), with: nil, afterDelay: 0, inModes: [.common])
            }
            return false
        case .alertThirdButtonReturn: drops = true; return true
        default: return false
        }
    }
    @objc private func close() { NSApp.terminate(nil) }

    // MARK: Opening

    func application(_ application: NSApplication, open urls: [URL]) { take(urls) }
    func take(_ urls: [URL]) { waiting += urls; if loaded { handOver() } }
    private func handOver() {
        guard !waiting.isEmpty else { return }
        var list: [[String: String]] = []
        for url in waiting {
            guard FileManager.default.isReadableFile(atPath: url.path) else { continue }
            let id = UUID().uuidString
            page.opened[id] = url
            list.append(["id": id, "name": url.lastPathComponent, "path": url.path])
            if url.pathExtension.lowercased() == "huroof" { NSDocumentController.shared.noteNewRecentDocumentURL(url) }
        }
        waiting = []
        web.callAsyncJavaScript("const got=[];for(const f of list){const b=await(await fetch('/open/'+f.id)).blob(),x=new File([b],f.name);x.path=f.path;got.push(x)}take(got)", arguments: ["list": list], in: nil, in: .page) { _ in }
    }
    @objc func openDocument(_ sender: Any?) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = [batch, .pdf, .png, .jpeg]
        panel.message = "Choose a saved batch, or pages to read."
        panel.beginSheetModal(for: window) { if $0 == .OK { self.take(panel.urls) } }
    }
    @objc private func openRecent(_ item: NSMenuItem) {
        guard let url = item.representedObject as? URL else { return }
        if FileManager.default.fileExists(atPath: url.path) { take([url]); return }
        let a = NSAlert()
        a.messageText = "“\(url.lastPathComponent)” is not there any more."
        a.informativeText = "It was moved, renamed or deleted."
        a.beginSheetModal(for: window)
    }
    func menuNeedsUpdate(_ menu: NSMenu) {
        guard menu === recent else { return }
        menu.removeAllItems()
        for url in NSDocumentController.shared.recentDocumentURLs {
            let i = NSMenuItem(title: url.lastPathComponent, action: #selector(openRecent(_:)), keyEquivalent: "")
            i.target = self; i.representedObject = url
            menu.addItem(i)
        }
        if menu.items.isEmpty { let i = NSMenuItem(title: "No Recent Batches", action: nil, keyEquivalent: ""); i.isEnabled = false; menu.addItem(i) }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true; handOver()
        if let test { Task { await test.run(self) } }
        if updateTest?.asks == true { Updater.shared.checkNow(nil) }
    }

    // MARK: What the page asks for

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.pdf, .png, .jpeg]
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let op = body["op"] as? String else { replyHandler(nil, "Huroof did not understand the page."); return }
        let text = { (k: String) in body[k] as? String ?? "" }
        switch op {
        case "title":
            let path = text("path")
            hasBatch = !text("name").isEmpty
            window.title = hasBatch ? text("name") : "Huroof"
            window.representedURL = path.isEmpty ? nil : URL(fileURLWithPath: path)
            window.isDocumentEdited = body["edited"] as? Bool ?? false
            chosen = body["chosen"] as? Int ?? 0
            replyHandler(NSNull(), nil)
        case "open": openDocument(nil); replyHandler(NSNull(), nil)
        case "part": replyHandler(NSNull(), append(text("data"), to: text("id")) ? nil : "The disk may be full.")
        case "save": save(text("id"), name: text("name"), path: text("path"), replyHandler)
        default: replyHandler(nil, "Huroof did not understand the page.")
        }
    }
    private func append(_ piece: String, to id: String) -> Bool {
        guard let data = Data(base64Encoded: piece) else { return false }
        let file = arriving[id] ?? FileManager.default.temporaryDirectory.appendingPathComponent("huroof-\(UUID().uuidString)")
        if arriving[id] == nil { guard FileManager.default.createFile(atPath: file.path, contents: nil) else { return false }; arriving[id] = file }
        do { let h = try FileHandle(forWritingTo: file); defer { try? h.close() }; try h.seekToEnd(); try h.write(contentsOf: data); return true } catch { return false }
    }
    /// Saves what has arrived: over the batch it came from, or where you say. Replies with its name and place, or with nothing if you cancel.
    private func save(_ id: String, name: String, path: String, _ reply: @escaping (Any?, String?) -> Void) {
        guard let part = arriving.removeValue(forKey: id) else { reply(nil, "The file did not arrive whole."); return }
        let isBatch = name.lowercased().hasSuffix(".huroof")
        func write(_ url: URL) {
            do {
                try Data(contentsOf: part, options: .mappedIfSafe).write(to: url, options: .atomic)
                if isBatch { NSDocumentController.shared.noteNewRecentDocumentURL(url) }
                reply(["name": url.lastPathComponent, "path": url.path], nil)
            } catch { reply(nil, error.localizedDescription) }
            try? FileManager.default.removeItem(at: part)
        }
        if isBatch, path.lowercased().hasSuffix(".huroof"), FileManager.default.fileExists(atPath: path) { write(URL(fileURLWithPath: path)); return }
        if let test { write(test.place(for: name)); return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.allowedContentTypes = [isBatch ? batch : .zip]
        if isBatch { panel.message = "Saves the scans, what was found, your choices and your cuts in one file." }
        panel.beginSheetModal(for: window) { answer in
            if answer == .OK, let url = panel.url { write(url) } else { try? FileManager.default.removeItem(at: part); reply(NSNull(), nil) }
        }
    }
    /// Whether the page is in the middle of something.
    func isWorking(_ done: @escaping (Bool) -> Void) {
        guard loaded else { done(false); return }
        web.callAsyncJavaScript("return finding||busy||blocked()", arguments: [:], in: nil, in: .page) { r in done((try? r.get()) as? Bool ?? false) }
    }
    /// The app never leaves its own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "huroof" ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loaded = false; leaving?(); webView.reload() }

    // MARK: Menu

    private func tell(_ what: String) { web.callAsyncJavaScript("menu(what)", arguments: ["what": what], in: nil, in: .page) { _ in } }
    @objc func newDocument(_ s: Any?) { tell("new") }
    @objc func addPages(_ s: Any?) { tell("add") }
    @objc func findAgain(_ s: Any?) { tell("again") }
    @objc func saveDocument(_ s: Any?) { tell("save") }
    @objc func saveDocumentAs(_ s: Any?) { tell("saveAs") }
    @objc func exportGlyphs(_ s: Any?) { tell("export") }
    @objc func checkForUpdates(_ s: Any?) { Updater.shared.checkNow(s) }
    @objc func toggleUpdates(_ s: Any?) { Updater.shared.isAutomatic.toggle() }
    func validateMenuItem(_ m: NSMenuItem) -> Bool {
        if window.attachedSheet != nil, m.action != #selector(toggleUpdates(_:)) { return false }
        switch m.action {
        case #selector(newDocument(_:)), #selector(addPages(_:)), #selector(findAgain(_:)), #selector(saveDocument(_:)), #selector(saveDocumentAs(_:)), #selector(exportGlyphs(_:)): return hasBatch
        case #selector(checkForUpdates(_:)): return !Updater.shared.isBusy
        case #selector(toggleUpdates(_:)): m.state = Updater.shared.isAutomatic ? .on : .off; return true
        default: return true
        }
    }
    private func menu() -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) { let m = NSMenu(title: title); items.forEach(m.addItem); let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ flags: NSEvent.ModifierFlags = .command, mine: Bool = false) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = flags
            if mine { i.target = self }
            return i
        }
        let recentItem = item("Open Recent", nil)
        recentItem.submenu = recent; recent.delegate = self
        add("Huroof", [item("About Huroof", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(),
                       item("Check for Updates…", #selector(checkForUpdates(_:)), mine: true), item("Look for Updates Automatically", #selector(toggleUpdates(_:)), mine: true), .separator(),
                       item("Hide Huroof", #selector(NSApplication.hide(_:)), "h"), item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(),
                       item("Quit Huroof", #selector(NSApplication.terminate(_:)), "q")])
        add("File", [item("New Batch…", #selector(newDocument(_:)), "n", mine: true), item("Open…", #selector(openDocument(_:)), "o", mine: true), recentItem, .separator(),
                     item("Add Pages…", #selector(addPages(_:)), "o", [.command, .shift], mine: true), item("Find the Glyphs Again", #selector(findAgain(_:)), mine: true), .separator(),
                     item("Save Batch", #selector(saveDocument(_:)), "s", mine: true), item("Save Batch As…", #selector(saveDocumentAs(_:)), "s", [.command, .shift], mine: true),
                     item("Export SVG…", #selector(exportGlyphs(_:)), "e", mine: true), .separator(), item("Close", #selector(NSWindow.performClose(_:)), "w")])
        add("Edit", [item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        return bar
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = App()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    withExtendedLifetime(delegate) { app.run() }
}
