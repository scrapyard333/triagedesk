import { z } from "zod";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 1000;
export const MAX_COLUMNS = 100;
export const CHUNK_SIZE = 50;
export const MAX_TICKETS_PER_USER = 5000;
export const DAILY_IMPORT_LIMIT = 20;

export const LIMITS = { subject: 200, body: 8000, email: 254, name: 120 } as const;
// Cells longer than a limit are cut a little above it before they are sent to
// the server. They are still too long, so they still fail with the same reason,
// but the request can never get huge.
export const TRANSPORT_EXTRA = 50;

export const FIELDS = [
  {
    key: "subject",
    label: "Subject",
    hint: "The ticket title",
    required: true,
  },
  {
    key: "body",
    label: "Message",
    hint: "What the customer wrote",
    required: true,
  },
  {
    key: "customer_email",
    label: "Customer email",
    hint: "Where replies go",
    required: true,
  },
  {
    key: "customer_name",
    label: "Customer name",
    hint: "Optional. Taken from the email when empty",
    required: false,
  },
] as const;

export type FieldKey = (typeof FIELDS)[number]["key"];
export type RawRow = { row: number } & Record<FieldKey, string>;

export type TicketInput = {
  customer_name: string;
  customer_email: string;
  subject: string;
  body: string;
};

export type RowResult =
  | { ok: true; ticket: TicketInput }
  | { ok: false; reason: string };

export type ChunkResult = { created: number; failed: number; error?: string };

const emailCheck = z.email();

function clean(value: string) {
  // Postgres cannot store the NUL character, so it is removed.
  return value.split("\u0000").join("").trim();
}

export function validateRow(raw: RawRow): RowResult {
  const subject = clean(raw.subject);
  const body = clean(raw.body);
  const email = clean(raw.customer_email).toLowerCase();
  const reasons: string[] = [];

  if (!subject) {
    reasons.push("missing subject");
  } else if (subject.length > LIMITS.subject) {
    reasons.push(`subject is longer than ${LIMITS.subject} characters`);
  }

  if (!body) {
    reasons.push("missing message");
  } else if (body.length > LIMITS.body) {
    reasons.push(`message is longer than ${LIMITS.body} characters`);
  }

  if (!email) {
    reasons.push("missing email");
  } else if (email.length > LIMITS.email || !emailCheck.safeParse(email).success) {
    reasons.push("invalid email");
  }

  if (reasons.length > 0) {
    return { ok: false, reason: reasons.join(", ") };
  }

  const name = clean(raw.customer_name) || email.split("@")[0];
  return {
    ok: true,
    ticket: {
      customer_name: name.slice(0, LIMITS.name),
      customer_email: email,
      subject,
      body,
    },
  };
}

export function forTransport(raw: RawRow): RawRow {
  return {
    row: raw.row,
    subject: raw.subject.slice(0, LIMITS.subject + TRANSPORT_EXTRA),
    body: raw.body.slice(0, LIMITS.body + TRANSPORT_EXTRA),
    customer_email: raw.customer_email.slice(0, LIMITS.email + TRANSPORT_EXTRA),
    customer_name: raw.customer_name.slice(0, LIMITS.name + TRANSPORT_EXTRA),
  };
}
