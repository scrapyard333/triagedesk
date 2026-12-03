"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  MAX_INTAKE_LINKS,
  makeSlug,
  settingsSchema,
  type IntakeFormState,
} from "@/lib/intake";
import { createClient } from "@/lib/supabase/server";

async function requireClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }
  return supabase;
}

function readSettings(formData: FormData) {
  return {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    brand_color: String(formData.get("brand_color") ?? "")
      .trim()
      .toLowerCase(),
  };
}

function toFieldErrors(error: z.ZodError) {
  const result: NonNullable<IntakeFormState["fieldErrors"]> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (
      (key === "title" || key === "description" || key === "brand_color") &&
      !result[key]
    ) {
      result[key] = issue.message;
    }
  }
  return result;
}

export async function createIntakeLink(
  _prev: IntakeFormState,
  formData: FormData,
): Promise<IntakeFormState> {
  const values = readSettings(formData);
  const parsed = settingsSchema.safeParse({
    ...values,
    brand_color: values.brand_color || "#4f46e5",
  });
  if (!parsed.success) {
    return { fieldErrors: toFieldErrors(parsed.error) };
  }

  const supabase = await requireClient();
  const { count } = await supabase
    .from("intake_links")
    .select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_INTAKE_LINKS) {
    return { error: `You can have up to ${MAX_INTAKE_LINKS} intake forms.` };
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { error } = await supabase.from("intake_links").insert({
      slug: makeSlug(parsed.data.title),
      title: parsed.data.title,
      description: parsed.data.description || null,
      brand_color: parsed.data.brand_color,
    });

    if (!error) {
      revalidatePath("/dashboard/settings/intake");
      return { saved: true };
    }
    // 23505 means the random link already exists. Try a new one.
    if (error.code !== "23505") {
      console.error("createIntakeLink failed:", error.message);
      return { error: "We could not create the form. Please try again." };
    }
  }

  return { error: "We could not create a unique link. Please try again." };
}

export async function updateIntakeLink(
  _prev: IntakeFormState,
  formData: FormData,
): Promise<IntakeFormState> {
  const id = z.uuid().safeParse(String(formData.get("id") ?? ""));
  if (!id.success) {
    return { error: "Form not found." };
  }

  const parsed = settingsSchema.safeParse(readSettings(formData));
  if (!parsed.success) {
    return { fieldErrors: toFieldErrors(parsed.error) };
  }

  const supabase = await requireClient();
  const { error } = await supabase
    .from("intake_links")
    .update({
      title: parsed.data.title,
      description: parsed.data.description || null,
      brand_color: parsed.data.brand_color,
      is_active: formData.get("is_active") === "on",
      allowed_fields: {
        name: formData.get("field_name") === "on",
        email: true,
        category: formData.get("field_category") === "on",
        priority: formData.get("field_priority") === "on",
      },
    })
    .eq("id", id.data);

  if (error) {
    console.error("updateIntakeLink failed:", error.message);
    return { error: "We could not save your changes. Please try again." };
  }

  revalidatePath("/dashboard/settings/intake");
  return { saved: true };
}

export async function deleteIntakeLink(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(String(formData.get("id") ?? ""));
  if (!id.success) {
    return;
  }

  const supabase = await requireClient();
  const { error } = await supabase
    .from("intake_links")
    .delete()
    .eq("id", id.data);
  if (error) {
    console.error("deleteIntakeLink failed:", error.message);
    return;
  }

  revalidatePath("/dashboard/settings/intake");
}
