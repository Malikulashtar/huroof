"use strict";
/* The glyph lists: names as the Glyphs app writes them, and the text that shows each one. */
const LETTER={behDotless:"ٮ",hah:"ح",seen:"س",sad:"ص",tah:"ط",ain:"ع",fehDotless:"ڡ",qafDotless:"ٯ",kaf:"ك",lam:"ل",meem:"م",heh:"ه",alef:"ا",dal:"د",reh:"ر",waw:"و",alefMaksura:"ى",noonghunna:"ں",hamza:"ء",kashida:"ـ"};
const SIGN={"fatha-ar":"◌َ","damma-ar":"◌ُ","kasra-ar":"◌ِ","fathatan-ar":"◌ً","dammatan-ar":"◌ٌ","kasratan-ar":"◌ٍ","sukun-ar":"◌ْ","shadda-ar":"◌ّ","maddaabove-ar":"◌ٓ","hamzaabove-ar":"◌ٔ","hamzabelow-ar":"◌ٕ","alefabove-ar":"◌ٰ","tahabove-ar":"◌ؕ",
  "dotabove-ar":"ٮ۬","dotbelow-ar":"ب","dotcenter-ar":"ج","twodotshorizontalabove-ar":"ت","twodotshorizontalbelow-ar":"ي","threedotsupabove-ar":"ث","threedotsdownbelow-ar":"پ","twodotsverticalabove-ar":"ٺ","twodotsverticalbelow-ar":"ٻ","threedotsdownabove-ar":"ٽ","threedotsupbelow-ar":"ڽ","fourdotsabove-ar":"ٿ","fourdotsbelow-ar":"ڀ",
  "comma-ar":"،","semicolon-ar":"؛","question-ar":"؟","fullstop-ar":"۔","percent-ar":"٪","decimalseparator-ar":"٫","thousandsseparator-ar":"٬","asterisk-ar":"٭","ornateleftparenthesis-ar":"﴾","ornaterightparenthesis-ar":"﴿","endofayah-ar":"۝",
  period:".",comma:",",colon:":",semicolon:";",ellipsis:"…",exclam:"!",question:"?",exclamdown:"¡",questiondown:"¿",quotesingle:"'",quotedbl:"\"",quoteleft:"‘",quoteright:"’",quotedblleft:"“",quotedblright:"”",quotesinglbase:"‚",quotedblbase:"„",guillemetleft:"«",guillemetright:"»",guilsinglleft:"‹",guilsinglright:"›",
  hyphen:"-",endash:"–",emdash:"—",parenleft:"(",parenright:")",bracketleft:"[",bracketright:"]",braceleft:"{",braceright:"}",slash:"/",backslash:"\\",bar:"|",brokenbar:"¦",ampersand:"&",at:"@",numbersign:"#",percent:"%",asterisk:"*",underscore:"_",bullet:"•",periodcentered:"·",degree:"°",section:"§",paragraph:"¶",dagger:"†",daggerdbl:"‡"};
"zero one two three four five six seven eight nine".split(" ").forEach((n,i)=>{SIGN[n]=String(i);SIGN[n+"-ar"]=String.fromCharCode(0x660+i);SIGN[n+"-persian"]=String.fromCharCode(0x6f0+i)});
/** The parts of a letter name: which letters, and which form. Null for marks, digits and punctuation. */
function lettersOf(name){const m=/^([A-Za-z_]+)-ar(?:\.(init|medi|fina))?$/.exec(name);if(!m)return null;const l=m[1].split("_");return l.every(x=>LETTER[x])?{letters:l,form:m[2]||"isol"}:null}
/** Text that draws the glyph in an ordinary Arabic font, joined on the right sides. */
function textOf(name){const q=lettersOf(name);if(!q)return SIGN[name]||"";const j="\u200d";return(q.form==="medi"||q.form==="fina"?j:"")+q.letters.map(l=>LETTER[l]).join("")+(q.form==="medi"||q.form==="init"?j:"")}
/** Reads a list: one name per line, # starts a note. Headings are the `# --- … ---` notes. */
function readList(text){const out=[];let head="";for(const raw of text.split(/\r?\n/)){const h=/^#\s*---\s*(.+?)\s*-*\s*$/.exec(raw);if(h){head=h[1];continue}const n=raw.split("#")[0].trim();if(n)out.push({name:n,head})}return out}
if(typeof module!=="undefined")module.exports={LETTER,SIGN,lettersOf,textOf,readList};
