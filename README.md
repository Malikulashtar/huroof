# Huroof (حروف)

Takes the letters, marks and dots out of scanned Arabic handwriting and gives one clean SVG for each, for making a font. Everything runs on your computer.

## Download the Mac app

**[Download Huroof v1.0.dmg](https://github.com/Malikulashtar/huroof/raw/main/Huroof%20v1.0.dmg)** (Apple silicon and Intel Macs, macOS 14 or later)

1. Open the DMG and drag Huroof to Applications.
2. Open Huroof. The first time, your Mac will say it cannot check the app, because it is not registered with Apple. Close that message.
3. Open System Settings, choose Privacy & Security, scroll down to Security, and click **Open Anyway** next to the line about Huroof.

You only need to do this once. On any other computer, open **Huroof.html** in Chrome: it is the same app.

## How to use it

1. Add your PDFs, and say how many variations of each glyph you want.
2. Huroof finds the glyphs on the built-in lists, cuts them at the joins and redraws them as smooth curves.
3. Choose the best of each: click, or keys 1 to 9. → goes to the next glyph, Shift keeps several. **Edit** moves a cut, **Similar** finds more like one, **✕** takes a wrong one away, **Add from a page** cuts out one it missed.
4. **Export SVG** saves a ZIP. Every file is 1000 × 1000 px and named as on the list, such as `hah-ar.init.svg`. All share one scale and one baseline, and later exports keep the same size.

Your work is kept between visits. Huroof was taught one hand (see `source/learn`), so other hands work less well. Punctuation and numerals are not searched for until you have added one by hand.

## Changing it

The glyph lists are the text files in `source/lists`. After a change, run `python3 source/assemble.py` to rebuild `Huroof.html`.

To make a new DMG, raise the version in `Packaging/Info.plist`, then double-click **Make DMG.command** on a Mac. GitHub also builds one and tries it out each time the version changes: open **Actions**, choose the newest DMG run and download **Huroof** at the bottom.

| Folder | Contents |
|---|---|
| `source` | The app: finding, cutting, the page, the lists |
| `source/vendor` | Tarteesh's engine, compiled, and PDF.js |
| `Mac` | The Mac window around the page |
| `Packaging` | Icon and app information |
| `Test` | A typed page used to try each new DMG |
