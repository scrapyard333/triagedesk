import type { FieldKey } from "@/lib/import-schema";

export type Mapping = Record<FieldKey, number>;

export const EMPTY_MAPPING: Mapping = {
  subject: -1,
  body: -1,
  customer_email: -1,
  customer_name: -1,
};

const SYNONYMS: Record<FieldKey, string[]> = {
  subject: ["subject", "title", "ticket title", "issue", "summary", "topic"],
  body: [
    "message",
    "description",
    "body",
    "details",
    "content",
    "text",
    "comment",
    "issue description",
  ],
  customer_email: [
    "customer email",
    "email",
    "e mail",
    "email address",
    "requester email",
  ],
  customer_name: [
    "customer name",
    "name",
    "full name",
    "customer",
    "requester",
    "requester name",
  ],
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Guesses which column belongs to which ticket field from the header names.
export function autoMap(headers: string[]): Mapping {
  const normalized = headers.map(normalize);
  const used = new Set<number>();
  const mapping: Mapping = { ...EMPTY_MAPPING };
  const order: FieldKey[] = [
    "customer_email",
    "subject",
    "body",
    "customer_name",
  ];

  for (const pass of ["exact", "contains"] as const) {
    for (const key of order) {
      if (mapping[key] !== -1) {
        continue;
      }
      const index = normalized.findIndex(
        (header, position) =>
          !used.has(position) &&
          SYNONYMS[key].some((word) =>
            pass === "exact"
              ? header === word
              : word.length >= 5 && header.includes(word),
          ),
      );
      if (index !== -1) {
        mapping[key] = index;
        used.add(index);
      }
    }
  }

  return mapping;
}

export function cellAt(cells: string[], index: number) {
  return index >= 0 ? (cells[index] ?? "") : "";
}
