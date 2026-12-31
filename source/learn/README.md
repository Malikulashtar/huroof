# Teaching the finder a hand

`hand.json` holds shapes learned from handwriting as plain numbers. No picture or text of the pages is in it. These scripts made it. Set `WORK` to a private folder outside the repository and run them from there; scans and their text do not belong here.

1. Put the PDFs in `$WORK/in`. `dump.py` reads them (needs PyMuPDF).
2. Write `text.json`: for some pages, the letters of every line without harakat, `{"page": ["line", …]}`. Page names are in `$WORK/raw/index.json`.
3. `fonts.js` draws first, rough shapes from open Arabic fonts (@fontsource packages). `train.js` lines the text up with the ink and learns the real shapes. `model.js full.json` picks the ones to keep.
4. `marks.js` groups the marks and draws the groups in `m.png`. The group numbers in `markmodel.js` are given their names by eye.
5. `pack.py` writes `hand.json`. Then run `python3 source/assemble.py`.

`model.js test.json page1,page2` leaves pages out, and `eval.js test.json page1,page2` reads those pages without their text and reports how much is right. `seedcheck.js` cuts every finding out again and compares the ink.
