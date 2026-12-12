/**
 * Split text into lines that fit within `maxWidth`, honoring explicit line
 * breaks; a word wider than a line gets a line of its own. Each distinct word
 * is measured once (measuring every growing line would take quadratic time
 * on a long paragraph), and wrapping stops after `maxLines` lines: the rest
 * would not show anyway.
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
  const space = widthOf(" ");
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    if (lines.length >= maxLines) {
      break;
    }
    if (paragraph === "") {
      lines.push("");
      continue;
    }
    let line = "";
    let lineWidth = 0;
    for (const word of paragraph.split(" ")) {
      const width = widthOf(word);
      const candidate = line ? lineWidth + space + width : width;
      if (candidate <= maxWidth || !line) {
        line = line ? `${line} ${word}` : word;
        lineWidth = candidate;
      } else {
        lines.push(line);
        if (lines.length >= maxLines) {
          return lines;
        }
        line = word;
        lineWidth = width;
      }
    }
    lines.push(line);
  }
  return lines.slice(0, maxLines);
};
