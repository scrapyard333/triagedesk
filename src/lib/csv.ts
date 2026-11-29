const RISKY_START = ["=", "+", "-", "@", "\t", "\r"];

// Cells that start with these characters can run as formulas when a CSV is
// opened in Excel, so they get a harmless leading apostrophe.
export function safeCell(value: string): string {
  const text = RISKY_START.some((char) => value.startsWith(char))
    ? `'${value}`
    : value;
  return `"${text.split('"').join('""')}"`;
}

export function toCsv(header: string[], lines: string[][]): string {
  return [header, ...lines]
    .map((line) => line.map(safeCell).join(","))
    .join("\r\n");
}

export function downloadCsv(fileName: string, content: string) {
  const blob = new Blob(["\uFEFF" + content], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
