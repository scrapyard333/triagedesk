import { MAX_COLUMNS, MAX_FILE_BYTES, MAX_ROWS } from "@/lib/import-schema";

export type ParsedFile = {
  headers: string[];
  // `row` is the row number as shown in a spreadsheet (the header is row 1).
  rows: { row: number; cells: string[] }[];
};

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportFileError";
  }
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  return String(value);
}

function isBlank(cells: string[]) {
  return cells.every((cell) => cell.trim() === "");
}

async function readMatrix(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".csv")) {
    const Papa = (await import("papaparse")).default;
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const result = Papa.parse<string[]>(text, { skipEmptyLines: false });
    const broken = result.errors.find((item) => item.type === "Quotes");
    if (broken) {
      const where = typeof broken.row === "number" ? ` near row ${broken.row + 1}` : "";
      throw new ImportFileError(
        `The CSV file has a quoting problem${where}. Check for a missing closing quote.`,
      );
    }
    return result.data.map((cells) => cells.map(cellToString));
  }

  if (name.endsWith(".xlsx")) {
    try {
      const { readSheet } = await import("read-excel-file/universal");
      const data = await readSheet(await file.arrayBuffer());
      return data.map((cells) => cells.map(cellToString));
    } catch {
      throw new ImportFileError(
        "This Excel file could not be read. Please make sure it is a normal .xlsx file and try again.",
      );
    }
  }

  if (name.endsWith(".xls")) {
    throw new ImportFileError(
      "Old .xls files are not supported. Please save the file as .xlsx or .csv and try again.",
    );
  }

  throw new ImportFileError("Please choose a .csv or .xlsx file.");
}

export async function parseFile(file: File): Promise<ParsedFile> {
  if (file.size === 0) {
    throw new ImportFileError("The file is empty.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new ImportFileError(
      `The file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`,
    );
  }

  const matrix = await readMatrix(file);
  const first = matrix[0];
  if (!first || isBlank(first)) {
    throw new ImportFileError("The first row must contain the column names.");
  }
  if (first.length > MAX_COLUMNS) {
    throw new ImportFileError(
      `The file has ${first.length} columns. The limit is ${MAX_COLUMNS}.`,
    );
  }

  const seen = new Map<string, number>();
  const headers = first.map((raw, index) => {
    const base = raw.trim() || `Column ${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });

  const rows: ParsedFile["rows"] = [];
  for (let index = 1; index < matrix.length; index += 1) {
    const cells = matrix[index];
    if (isBlank(cells)) {
      continue;
    }
    rows.push({ row: index + 1, cells });
  }

  if (rows.length === 0) {
    throw new ImportFileError("The file has column names but no data rows.");
  }
  if (rows.length > MAX_ROWS) {
    throw new ImportFileError(
      `This file has ${rows.length} rows. The limit is ${MAX_ROWS} rows. Please split it into smaller files.`,
    );
  }

  return { headers, rows };
}
