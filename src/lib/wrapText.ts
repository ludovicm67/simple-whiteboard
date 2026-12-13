/** Scripts written without spaces, which may break between any characters. */
const CJK = "\u2e80-\u2fff\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef";

/** What a line is made of: one CJK character, a run of spaces, or a word. */
const TOKENS = new RegExp(`[${CJK}]| +|[^ ${CJK}]+`, "gu");

/**
 * Split text into lines that fit within `maxWidth`, honoring explicit line
 * breaks, as a `textarea` wraps it: between words, between CJK characters,
 * and inside a word wider than a line. Spaces at the start of a paragraph are
 * kept; those where a line wraps are dropped. Each distinct word is measured
 * once (measuring every growing line would take quadratic time on a long
 * paragraph), and wrapping stops after `maxLines` lines: the rest would not
 * show anyway.
 */
export const wrapText = (
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] => {
  const widths = new Map<string, number>();
  const widthOf = (word: string): number => {
    let width = widths.get(word);
    if (width === undefined) {
      width = measure(word);
      widths.set(word, width);
    }
    return width;
  };
  const lines: string[] = [];
  let line = "";
  let lineWidth = 0;
  /** Start a new line; false once there are enough. */
  const wrap = (): boolean => {
    lines.push(line.trimEnd());
    line = "";
    lineWidth = 0;
    return lines.length < maxLines;
  };
  for (const paragraph of text.split("\n")) {
    if (lines.length >= maxLines) {
      break;
    }
    line = "";
    lineWidth = 0;
    for (const token of paragraph.match(TOKENS) ?? []) {
      const width = widthOf(token);
      // Spaces always fit: they hang past the end of the line.
      const space = token[0] === " ";
      if (!space && lineWidth + width > maxWidth && line.trim() && !wrap()) {
        return lines;
      }
      if (space || lineWidth + width <= maxWidth) {
        line += token;
        lineWidth += width;
        continue;
      }
      // Wider than a line: broken between its characters.
      for (const char of token) {
        const charWidth = widthOf(char);
        if (lineWidth + charWidth > maxWidth && line.trim() && !wrap()) {
          return lines;
        }
        line += char;
        lineWidth += charWidth;
      }
    }
    lines.push(line);
  }
  return lines.slice(0, maxLines);
};
