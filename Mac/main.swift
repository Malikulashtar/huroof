import AppKit
import UniformTypeIdentifiers
import WebKit

/// Serves the page that is inside the app. An address of its own lets the page keep your work between visits.
final class Page: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.path == "/", let file = Bundle.main.url(forResource: "Huroof", withExtension: "html"), let data = try? Data(contentsOf: file),
              let head = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/html; charset=utf-8", "Content-Length": String(data.count)])
        else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        task.didReceive(head); task.didReceive(data); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@MainActor
final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    var loaded = false
    var waiting: [URL] = []
    let test = SelfTest(CommandLine.arguments)

    func applicationDidFinishLaunching(_ note: Notification) {
        let setup = WKWebViewConfiguration()
        setup.setURLSchemeHandler(Page(), forURLScheme: "huroof")
        setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "save")
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1360, height: 860), configuration: setup)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Huroof"
        window.contentMinSize = NSSize(width: 820, height: 560)
        window.contentView = web
        window.isReleasedWhenClosed = false
        window.center()
        if test == nil { window.setFrameAutosaveName("Huroof") }
        window.makeKeyAndOrderFront(nil)
        NSApp.mainMenu = menu()
        NSApp.activate(ignoringOtherApps: true)
        web.load(URLRequest(url: URL(string: "huroof://app/")!))
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // MARK: Files dropped on the icon

    func application(_ application: NSApplication, open urls: [URL]) { waiting += urls; if loaded { handOver() } }
    private func handOver() {
        let urls = waiting; waiting = []
        for url in urls {
            guard let data = try? Data(contentsOf: url) else { continue }
            web.callAsyncJavaScript("if(!$('start').hidden&&!finding){const f=await(await fetch('data:application/octet-stream;base64,'+data)).blob();addFiles([new File([f],name)])}",
                                    arguments: ["data": data.base64EncodedString(), "name": url.lastPathComponent], in: nil, in: .page) { _ in }
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true; handOver()
        if let test { Task { await test.run(web) } }
    }

    // MARK: What the page asks for

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowedContentTypes = [.pdf, .png, .jpeg]
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
    /// Saves a file where you say. Replies with its name, or with nothing if you cancel.
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let name = body["name"] as? String, let text = body["data"] as? String, let data = Data(base64Encoded: text) else { replyHandler(nil, "The file did not arrive whole."); return }
        func write(_ url: URL) { do { try data.write(to: url, options: .atomic); replyHandler(url.lastPathComponent, nil) } catch { replyHandler(nil, error.localizedDescription) } }
        if let test { write(test.output); return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.allowedContentTypes = [.zip]
        panel.beginSheetModal(for: window) { answer in
            if answer == .OK, let url = panel.url { write(url) } else { replyHandler("", nil) }
        }
    }
    /// The app never leaves its own page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.scheme == "huroof" ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loaded = false; webView.reload() }

    // MARK: Menu

    private func menu() -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) { let m = NSMenu(title: title); items.forEach(m.addItem); let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
        func item(_ title: String, _ action: Selector, _ key: String, _ flags: NSEvent.ModifierFlags = .command) -> NSMenuItem { let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = flags; return i }
        add("Huroof", [item("About Huroof", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), .separator(), item("Hide Huroof", #selector(NSApplication.hide(_:)), "h"),
                       item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(), item("Quit Huroof", #selector(NSApplication.terminate(_:)), "q")])
        add("Edit", [item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("Window", [item("Close", #selector(NSWindow.performClose(_:)), "w"), item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        return bar
    }
}

/// Checks a finished app by using it: Huroof --self-test pages.pdf out.zip picture.png [continue]
@MainActor
final class SelfTest {
    let input: URL, output: URL, picture: URL, again: Bool
    init?(_ a: [String]) {
        guard a.count >= 5, a[1] == "--self-test" else { return nil }
        input = URL(fileURLWithPath: a[2]); output = URL(fileURLWithPath: a[3]); picture = URL(fileURLWithPath: a[4]); again = a.count > 5
    }
    static let steps = """
    const until=async(f,t,what)=>{const s=Date.now();while(!f()){if(Date.now()-s>t)throw Error('waited too long: '+what+' / '+$('say').textContent);await wait(100)}};
    await until(()=>$('say').textContent==='Ready.',30000,'the engine');
    if(again){await until(()=>!$('resume').hidden,5000,'the kept work');$('resume').click()}
    else{const f=await(await fetch('data:application/pdf;base64,'+data)).blob();addFiles([new File([f],'test.pdf')]);$('go').click()}
    await until(()=>$('start').hidden,120000,'the finding');
    if(again)return $('count').textContent;
    $('fill').click();await until(()=>ALL.every(a=>(S.chosen[a]||[]).every(g=>g.o||g.bad)),60000,'the outlines');
    show('waw-ar');await until(()=>visible(now).list.every(g=>g.o||g.bad),20000,'the variations');
    $('export').click();await until(()=>!$('sg').disabled,30000,'the export');$('sg').click();await until(()=>!$('sum').open,20000,'the saving');await wait(1500);
    return $('count').textContent+' / '+$('say').textContent+' / threads '+threads;
    """
    func run(_ web: WKWebView) async {
        var failed = false
        do {
            let data = try Data(contentsOf: input).base64EncodedString()
            let said = try await web.callAsyncJavaScript(Self.steps, arguments: ["data": data, "again": again], in: nil, contentWorld: .page)
            print("SELF-TEST OK:", said as? String ?? "nothing said")
        } catch { print("SELF-TEST FAILED:", (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error); failed = true }
        if let image = try? await web.takeSnapshot(configuration: nil), let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) { try? png.write(to: picture) }
        fflush(stdout)
        exit(failed ? 1 : 0)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = App()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    withExtendedLifetime(delegate) { app.run() }
}
