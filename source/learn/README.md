# Teaching the finder a hand

`hand.json` holds what was learned from handwriting, as plain numbers: the usual shapes of each glyph, and a small recogniser. No picture or text of the pages is in it. These scripts made it. Set `WORK` to a private folder outside the repository and run them from `$WORK/lab`; scans and their text do not belong here.

1. Put the PDFs in `$WORK/in`. `dump.py` reads them (needs PyMuPDF), and `pages.js` finds the pieces and cuts on every page.
2. Write `text.json`: the letters of every line without harakat, `{"page": ["line", …]}`. Page names are in `$WORK/raw/index.json`.
3. `fonts.js` draws first, rough shapes from open Arabic fonts (@fontsource packages). `train.js` lines the text up with the ink.
4. `marks.js` groups the marks and draws the groups in `m.png`. The group numbers in `markmodel.js` are given their names by eye.
5. `feats.js` turns every way to cut a word into numbers: the right ones, and the wrong ones as "no glyph". `net.py none 256 40 2` teaches the recogniser (needs NumPy), and `usual.js usual_all.json` picks the usual shapes.
6. `pack.py` writes `hand.json`. Then run `python3 source/assemble.py`.

To see how good it is on pages it does not know: run `net.py` and `usual.js` once for each PDF with the first four letters of its name, which leaves that PDF out, then `test.js`. `seedcheck.js` cuts every finding out again and compares the ink.

With five PDFs of one hand (31 pages, 7,900 letters), each read without having been taught, 97.4% of the variations shown were right, and 98.4% of those not marked Unsure. Before version 1.2 it was 88.8%.
