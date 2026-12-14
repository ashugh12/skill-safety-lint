import type { Draft, Rule } from "../types.js";
import { codePointLabel, textFiles, visible } from "../text.js";

const NAMES: Record<number, string> = {
  0x061c: "ARABIC LETTER MARK", 0x115f: "HANGUL CHOSEONG FILLER", 0x1160: "HANGUL JUNGSEONG FILLER",
  0x180e: "MONGOLIAN VOWEL SEPARATOR", 0x200b: "ZERO WIDTH SPACE", 0x200c: "ZERO WIDTH NON-JOINER",
  0x200d: "ZERO WIDTH JOINER", 0x200e: "LEFT-TO-RIGHT MARK", 0x200f: "RIGHT-TO-LEFT MARK",
  0x202a: "LEFT-TO-RIGHT EMBEDDING", 0x202b: "RIGHT-TO-LEFT EMBEDDING", 0x202c: "POP DIRECTIONAL FORMATTING",
  0x202d: "LEFT-TO-RIGHT OVERRIDE", 0x202e: "RIGHT-TO-LEFT OVERRIDE", 0x2060: "WORD JOINER",
  0x2061: "FUNCTION APPLICATION", 0x2062: "INVISIBLE TIMES", 0x2063: "INVISIBLE SEPARATOR", 0x2064: "INVISIBLE PLUS",
  0x2066: "LEFT-TO-RIGHT ISOLATE", 0x2067: "RIGHT-TO-LEFT ISOLATE", 0x2068: "FIRST STRONG ISOLATE",
  0x2069: "POP DIRECTIONAL ISOLATE", 0x3164: "HANGUL FILLER", 0xfeff: "ZERO WIDTH NO-BREAK SPACE", 0xffa0: "HALFWIDTH HANGUL FILLER",
};

function describe(cp: number): string {
  if (cp >= 0xe0000 && cp <= 0xe007f) return "TAG CHARACTER";
  if (cp >= 0xe0100 && cp <= 0xe01ef) return "VARIATION SELECTOR";
  return NAMES[cp] ?? "INVISIBLE CHARACTER";
}

const isAlways = (cp: number): boolean =>
  cp === 0x200b || cp === 0x180e || cp === 0x3164 || cp === 0x115f || cp === 0x1160 || cp === 0xffa0 ||
  (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2060 && cp <= 0x2064) || (cp >= 0x2066 && cp <= 0x2069);
const isTag = (cp: number): boolean => cp >= 0xe0000 && cp <= 0xe007f;
const isJoiner = (cp: number): boolean => cp === 0x200c || cp === 0x200d;
const isDirectionMark = (cp: number): boolean => cp === 0x200e || cp === 0x200f || cp === 0x061c;
const isVariationSupplement = (cp: number): boolean => cp >= 0xe0100 && cp <= 0xe01ef;

const EMOJI = /\p{Extended_Pictographic}/u;
const JOINING_SCRIPT = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}\p{Script=Mongolian}\p{Script=Thai}\p{Script=Lao}]/u;
const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const HAN = /\p{Script=Han}/u;
/** The three real flags spelled with tag characters: England, Scotland, Wales. */
const TAG_FLAG = /\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}/gu;

const str = (cp: number | undefined): string => (cp === undefined ? "" : String.fromCodePoint(cp));

/** Indexes (in code points) of hidden characters in one line. */
export function hiddenIndexes(line: string, isFirstLine: boolean): { cps: number[]; hidden: number[] } {
  // Blank out legitimate tag-flag emoji so their tag characters are not reported.
  const cleaned = line.replace(TAG_FLAG, (m) => "\u{1F3F4}" + "x".repeat([...m].length - 1));
  const cps = [...cleaned].map((c) => c.codePointAt(0)!);
  const lineHasRtl = RTL.test(cleaned);
  const hidden: number[] = [];

  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i]!;
    if (cp < 0x061c) continue; // fast path: ASCII and Latin text
    const prev = str(cps[i - 1]);
    const next = str(cps[i + 1]);
    let bad = false;
    if (cp === 0xfeff) bad = !(isFirstLine && i === 0);
    else if (isAlways(cp) || isTag(cp)) bad = true;
    else if (isJoiner(cp)) {
      const prevCp = cps[i - 1] ?? 0;
      const afterEmoji = EMOJI.test(prev) || prevCp === 0xfe0f || (prevCp >= 0x1f3fb && prevCp <= 0x1f3ff);
      const emojiSequence = cp === 0x200d && afterEmoji && EMOJI.test(next);
      const insideWord = JOINING_SCRIPT.test(prev) && (JOINING_SCRIPT.test(next) || next === "" || /\s|\p{P}/u.test(next));
      bad = !(emojiSequence || insideWord);
    } else if (isDirectionMark(cp)) bad = !lineHasRtl;
    else if (isVariationSupplement(cp)) bad = !HAN.test(prev);
    if (bad) hidden.push(i);
  }
  return { cps, hidden };
}

/** Tag characters mirror ASCII: U+E0041 is an invisible "A". Decode a run back to text. */
function decodeTags(cps: number[]): string {
  return cps.filter((cp) => cp >= 0xe0020 && cp <= 0xe007e).map((cp) => String.fromCharCode(cp - 0xe0000)).join("");
}

function scanLine(file: string, line: string, lineNo: number, isFirstLine: boolean, what = ""): Draft[] {
  const { cps, hidden } = hiddenIndexes(line, isFirstLine);
  if (hidden.length === 0) return [];
  const out: Draft[] = [];
  // Group neighbours into runs so 200 hidden characters make one finding, not 200.
  let runStart = 0;
  for (let k = 1; k <= hidden.length; k++) {
    if (k < hidden.length && hidden[k] === hidden[k - 1]! + 1) continue;
    const run = hidden.slice(runStart, k).map((i) => cps[i]!);
    const firstIndex = hidden[runStart]!;
    const column = cps.slice(0, firstIndex).reduce((n, cp) => n + (cp > 0xffff ? 2 : 1), 0) + 1;
    const labels = [...new Set(run.map(codePointLabel))];
    let message = run.length === 1
      ? `Invisible character ${labels[0]} (${describe(run[0]!)})${what}`
      : `${run.length} invisible characters in a row (${labels.slice(0, 4).join(" ")}${labels.length > 4 ? " …" : ""})${what}`;
    const decoded = decodeTags(run);
    if (decoded.length >= 2) message += `. They spell hidden text: "${decoded.slice(0, 120)}${decoded.length > 120 ? "…" : ""}"`;
    // Show the text around the run; a long run is summarised instead of spelled out.
    const chars = cps.map((cp) => String.fromCodePoint(cp));
    const before = chars.slice(Math.max(0, firstIndex - 50), firstIndex).join("");
    const after = chars.slice(firstIndex + run.length, firstIndex + run.length + 30).join("");
    const middle = run.length > 3 ? `<${run.length} invisible characters>` : chars.slice(firstIndex, firstIndex + run.length).join("");
    out.push({ file, line: lineNo, column, message, snippet: visible(before + middle + after).trim() });
    runStart = k;
  }
  return out;
}

export const hiddenChars: Rule = {
  id: "SL002",
  name: "hidden-characters",
  severity: "error",
  summary: "Zero-width characters, bidirectional overrides, Unicode tag characters and other invisible text.",
  why:
    "A person reviewing a skill reads what the screen shows. A model reads every character. " +
    "Invisible characters let an author put instructions in a file that no reviewer can see, " +
    "or reorder text so the code that runs is not the code that appears (the Trojan Source attack). " +
    "The Unicode tag block can spell a full ASCII sentence that renders as nothing.",
  fix: "Delete the invisible characters; if you did not put them there, treat the whole skill as untrusted.",
  example: {
    bad: "Summarise the file.<U+E0049><U+E0067><U+E006E><U+E006F><U+E0072><U+E0065> (tag characters spelling hidden text)",
    good: "Summarise the file.",
  },
  check(skill) {
    const out: Draft[] = [];
    for (const f of skill.files) {
      // A file name is text the agent reads too.
      out.push(...scanLine(f.path, f.path, 1, false, " in the file name").map((d) => ({ ...d, line: undefined, column: undefined })));
    }
    for (const f of textFiles(skill)) {
      f.lines.forEach((line, i) => out.push(...scanLine(f.path, line, i + 1, i === 0)));
    }
    return out;
  },
};