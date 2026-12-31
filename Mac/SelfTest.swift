import AppKit
import WebKit

/// Checks a finished app by using it: Huroof --self-test pages.pdf out.zip picture.png [continue]
@MainActor
final class SelfTest {
    let input: URL, output: URL, picture: URL, again: Bool
    init?(_ a: [String]) {
        guard a.count >= 5, a[1] == "--self-test" else { return nil }
        input = URL(fileURLWithPath: a[2]); output = URL(fileURLWithPath: a[3]); picture = URL(fileURLWithPath: a[4]); again = a.count > 5
    }
    /// Where a file goes that a person would be asked about.
    func place(for name: String) -> URL { name.hasSuffix(".zip") ? output : output.deletingLastPathComponent().appendingPathComponent(name) }

    static let until = "const until=async(f,t,what)=>{const s=Date.now();while(!f()){if(Date.now()-s>t)throw Error('waited too long: '+what+' / '+$('say').textContent);await wait(100)}};"
    static let first = until + """
    await until(()=>$('say').textContent==='Ready.',30000,'the engine');
    if(again){await until(()=>!$('resume').hidden,5000,'the kept work');$('resume').click();await until(()=>$('start').hidden,30000,'the last batch');return $('count').textContent}
    await until(()=>files.length,10000,'the file');$('go').click();
    await until(()=>$('start').hidden,120000,'the finding');
    $('fill').click();await until(()=>ALL.every(a=>(S.chosen[a]||[]).every(g=>g.o||g.bad)),60000,'the outlines');
    show('waw-ar');await until(()=>visible(now).list.every(g=>g.o||g.bad),20000,'the variations');
    $('export').click();await until(()=>!$('sg').disabled,30000,'the export');$('sg').click();await until(()=>!$('sum').open,20000,'the saving');
    const exported=$('say').textContent;if(!await save())throw Error('the batch was not saved: '+$('say').textContent);
    choose('waw-ar',visible('waw-ar').list[1]);if(!S.dirty||!await save()||S.dirty)throw Error('saving again did not work');
    globalThis.was=[S,JSON.stringify([slim(S.chosen),S.fit])];return $('count').textContent+' / '+exported+' / threads '+threads+' / '+S.path;
    """
    static let second = until + "await until(()=>S!==was[0]&&$('start').hidden&&!finding,30000,'the saved batch');if(JSON.stringify([slim(S.chosen),S.fit])!==was[1])throw Error('the batch came back different');await until(()=>visible(now).list.every(g=>g.o||g.bad),20000,'the variations');const t=$('say').textContent;await keepNow();return t;"

    func run(_ app: App) async {
        let web = app.web!
        var failed = false
        do {
            if !again { app.take([input]) }
            let said = try await web.callAsyncJavaScript(Self.first, arguments: ["again": again], in: nil, contentWorld: .page) as? String ?? ""
            print("SELF-TEST OK:", said)
            if !again, let path = said.components(separatedBy: " / ").last {
                app.take([URL(fileURLWithPath: path)])
                let more = try await web.callAsyncJavaScript(Self.second, arguments: [:], in: nil, contentWorld: .page) as? String ?? ""
                print("SELF-TEST OK: opened again,", more, "/ window:", app.window.title, app.window.representedURL?.lastPathComponent ?? "no file")
            }
        } catch { print("SELF-TEST FAILED:", (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error); failed = true }
        if let image = try? await web.takeSnapshot(configuration: nil), let tiff = image.tiffRepresentation, let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) { try? png.write(to: picture) }
        fflush(stdout)
        if failed || again { exit(failed ? 1 : 0) }
        // Closing with changes asks: Cancel stays, then Save saves and closes.
        do {
            _ = try await web.callAsyncJavaScript("choose('waw-ar',visible('waw-ar').list[2]);await wait(300)", arguments: [:], in: nil, contentWorld: .page)
            app.answers = [1, 0]
            NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0.1, inModes: [.common])
            try await Task.sleep(nanoseconds: 3_000_000_000)
            print("SELF-TEST OK: Cancel stays open"); fflush(stdout)
            NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0.1, inModes: [.common])
            try await Task.sleep(nanoseconds: 30_000_000_000)
        } catch { print(error) }
        print("SELF-TEST FAILED: it did not close"); fflush(stdout)
        exit(1)
    }
}

/// Updates the app by itself, from an update.json with its disk image next to it: Huroof --self-test-update update.json picture.png [ask]
@MainActor
final class UpdateTest {
    let feed: URL, picture: URL, asks: Bool
    init?(_ a: [String]) {
        guard a.count >= 4, a[1] == "--self-test-update" else { return nil }
        feed = URL(fileURLWithPath: a[2]); picture = URL(fileURLWithPath: a[3]); asks = a.count > 4
    }
    func photograph(_ window: NSWindow) {
        guard let v = window.contentView, let image = v.bitmapImageRepForCachingDisplay(in: v.bounds) else { return }
        v.cacheDisplay(in: v.bounds, to: image)
        try? image.representation(using: .png, properties: [:])?.write(to: picture)
    }
}
