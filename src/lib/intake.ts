import { z } from "zod";

export const MAX_INTAKE_LINKS = 5;

export type IntakeFields = {
  name: boolean;
  email: boolean;
  category: boolean;
  priority: boolean;
};

export type IntakeLink = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  is_active: boolean;
  allowed_fields: unknown;
  brand_color: string;
  created_at: string;
};

export type IntakeFormState = {
  error?: string;
  saved?: boolean;
  fieldErrors?: Partial<Record<"title" | "description" | "brand_color", string>>;
};

// Email is always required because replies need an address.
export function parseFields(value: unknown): IntakeFields {
  const source =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  return {
    name: source.name !== false,
    email: true,
    category: source.category === true,
    priority: source.priority === true,
  };
}

export const settingsSchema = z.object({
  title: z
    .string()
    .min(1, "Enter a title.")
    .max(80, "Keep the title under 80 characters."),
  description: z.string().max(500, "Keep the description under 500 characters."),
  brand_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a valid color."),
});

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

// A readable start from the title plus 10 random characters, so a link cannot be guessed.
export function makeSlug(title: string) {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20)
    .replace(/-+$/g, "");
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const random = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
  return base ? `${base}-${random}` : random;
}

// Picks black or white text so it stays readable on the brand color.
export function readableTextColor(hex: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return "#ffffff";
  }
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance > 0.6 ? "#0f1222" : "#ffffff";
}
