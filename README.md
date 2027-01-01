# Huroof (حروف)

Takes the letters, marks and dots out of scanned Arabic handwriting and gives one clean SVG for each, for making a font. Everything runs on your computer.

## Download the Mac app

**[Download Huroof](https://github.com/Malikulashtar/huroof/releases/latest)**: choose the file that ends in `.dmg` (Apple silicon and Intel Macs, macOS 14 or later)

1. Open the DMG and drag Huroof to Applications.
2. Open Huroof. The first time, your Mac will say it cannot check the app, because it is not registered with Apple. Close that message.
3. Open System Settings, choose Privacy & Security, scroll down to Security, and click **Open Anyway** next to the line about Huroof.

You only need to do this once. After that, Huroof updates itself. On any other computer, open **Huroof.html** in Chrome: it is the same app.

## How to use it

1. Add your PDFs, and say how many variations of each glyph you want.
2. Huroof finds the glyphs on the built-in lists, cuts them at the joins and redraws them as smooth curves.
3. Choose the best of each: click, or keys 1 to 9. → goes to the next glyph, Shift keeps several. **Edit** moves a cut, **Similar** finds more like one, **✕** takes a wrong one away, **Add from a page** cuts out one it missed.
4. **Export SVG** (⌘E) saves a ZIP. Every file is 1000 × 1000 px and named as on the list, such as `hah-ar.init.svg`. All share one scale and one baseline, and later exports keep the same size.

Huroof was taught one hand (see `source/learn`), so other hands work less well. Punctuation and numerals are not searched for until you have added one by hand.

## Batches

**Save** (⌘S) puts the whole batch in one `.huroof` file: the scans, what was found, your choices, your cuts and the settings. Double-click it, or choose **Open** (⌘O), to carry on where you stopped. It needs nothing else, so you can move it to another computer.

- **Batch › Add pages** reads more pages into the same batch. What you chose stays.
- **Batch › New batch** starts over, and **Save as** (⇧⌘S) keeps a second copy. If the open batch has changes that are not saved, Huroof asks first.
- Closing Huroof with changes that are not saved asks first too.
- **Batch › Find the glyphs again** reads the pages once more, for example after you corrected some by hand. What you chose stays.
- The batch you had open also comes back by itself: choose **Continue** on the start screen.

## Updates

From version 1.1, the Mac app updates itself. It looks at the releases of this repository when it opens and once an hour while it is open. When there is a newer version it asks: **Update** or **Later**. Update downloads it, checks that it arrived complete, puts it in place of the old one and restarts Huroof with your batch as you left it. If anything goes wrong, the version you have stays as it is.

Huroof has to be in an Applications folder for this. **Huroof › Check for Updates…** looks right away, and **Look for Updates Automatically** in the same menu turns it off. It only reads a small file, `update.json`. Nothing about you or your pages is sent. This works only while this repository is public.

## Following Tarteesh

Huroof draws with the engine of [Tarteesh](https://github.com/Malikulashtar/tarteesh) and the settings a new document starts with there. `source/vendor/tarteesh.json` says which version that is.

Every three hours GitHub looks whether a new Tarteesh has been published (`update.json` there). If it draws differently, the workflow **Follow Tarteesh** compiles its engine, reads its settings, and draws the same glyphs with the old and the new one. If all is well, Huroof gets a new version number and is released like any other update. If a glyph is lost or comes out very different, nothing changes and an issue is opened here. To look right away: **Actions › Follow Tarteesh › Run workflow**.

New tools and windows in Tarteesh are not copied, and the settings for reading a scan stay Huroof's own. Glyphs that were already drawn in a batch keep their outline.

## Changing it

The glyph lists are the text files in `source/lists`. After a change, run `python3 source/assemble.py` to rebuild `Huroof.html`.

To publish an update, raise both version numbers in `Packaging/Info.plist` and write what changed in `Packaging/What is new.txt`, one line each. Once that is on GitHub, one of its Macs builds the DMG, tries the app and a real update, and puts it under **Releases** if all of it works. Everyone who has Huroof is asked from then on. A version that is out is never replaced.

To make a DMG yourself, double-click **Make DMG.command** on a Mac.

| Folder | Contents |
|---|---|
| `source` | The app: finding, cutting, the page, the lists |
| `source/vendor` | Tarteesh's engine, compiled, and PDF.js |
| `Tarteesh` | The scripts that follow Tarteesh |
| `Mac` | The Mac window around the page, its menus and the updater |
| `Packaging` | Icon and app information |
| `Test` | A typed page and a script that try each new version |
