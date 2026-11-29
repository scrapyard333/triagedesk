"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  CHUNK_SIZE,
  DAILY_IMPORT_LIMIT,
  LIMITS,
  MAX_ROWS,
  MAX_TICKETS_PER_USER,
  TRANSPORT_EXTRA,
  validateRow,
  type ChunkResult,
  type RawRow,
} from "@/lib/import-schema";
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

type Db = Awaited<ReturnType<typeof requireClient>>;

async function countFor(supabase: Db, importId: string) {
  const [tickets, errors] = await Promise.all([
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .eq("import_id", importId),
    supabase
      .from("import_errors")
      .select("id", { count: "exact", head: true })
      .eq("import_id", importId),
  ]);
  return { created: tickets.count ?? 0, failed: errors.count ?? 0 };
}

const startSchema = z.object({
  fileName: z.string().min(1).max(255),
  totalRows: z.number().int().min(1).max(MAX_ROWS),
});

export async function startImport(input: {
  fileName: string;
  totalRows: number;
}): Promise<{ importId?: string; error?: string }> {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "That file cannot be imported." };
  }

  const supabase = await requireClient();

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [recent, tickets] = await Promise.all([
    supabase
      .from("imports")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since),
    supabase.from("tickets").select("id", { count: "exact", head: true }),
  ]);

  if ((recent.count ?? 0) >= DAILY_IMPORT_LIMIT) {
    return {
      error: `You reached the limit of ${DAILY_IMPORT_LIMIT} imports in 24 hours. Please try again later.`,
    };
  }
  if ((tickets.count ?? 0) + parsed.data.totalRows > MAX_TICKETS_PER_USER) {
    return {
      error: `This demo workspace can hold ${MAX_TICKETS_PER_USER} tickets. Delete some tickets or import a smaller file.`,
    };
  }

  const { data, error } = await supabase
    .from("imports")
    .insert({
      file_name: parsed.data.fileName,
      total_rows: parsed.data.totalRows,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("startImport failed:", error?.message);
    return { error: "We could not start the import. Please try again." };
  }
  return { importId: data.id };
}

const chunkSchema = z.object({
  importId: z.uuid(),
  rows: z
    .array(
      z.object({
        row: z.number().int().min(2).max(100000),
        subject: z.string().max(LIMITS.subject + TRANSPORT_EXTRA),
        body: z.string().max(LIMITS.body + TRANSPORT_EXTRA),
        customer_email: z.string().max(LIMITS.email + TRANSPORT_EXTRA),
        customer_name: z.string().max(LIMITS.name + TRANSPORT_EXTRA),
      }),
    )
    .min(1)
    .max(CHUNK_SIZE),
});

export async function importChunk(input: {
  importId: string;
  rows: RawRow[];
}): Promise<ChunkResult> {
  const parsed = chunkSchema.safeParse(input);
  if (!parsed.success) {
    return { created: 0, failed: 0, error: "That batch of rows was not valid." };
  }
  const { importId, rows } = parsed.data;

  const supabase = await requireClient();

  const { data: record, error: findError } = await supabase
    .from("imports")
    .select("id, status, total_rows")
    .eq("id", importId)
    .maybeSingle();
  if (findError || !record) {
    return { created: 0, failed: 0, error: "Import not found." };
  }
  if (record.status !== "processing") {
    return { created: 0, failed: 0, error: "This import is already finished." };
  }

  // Already full (for example a retry of the last batch): nothing more to add.
  const before = await countFor(supabase, importId);
  if (before.created + before.failed >= record.total_rows) {
    return before;
  }

  const valid: Array<{
    row: number;
    customer_name: string;
    customer_email: string;
    subject: string;
    body: string;
  }> = [];
  const failed: Array<{ row: number; reason: string; raw: RawRow }> = [];

  for (const raw of rows) {
    const result = validateRow(raw);
    if (result.ok) {
      valid.push({ row: raw.row, ...result.ticket });
    } else {
      failed.push({ row: raw.row, reason: result.reason, raw });
    }
  }

  if (failed.length > 0) {
    // Delete first, so a retried batch never records the same error twice.
    await supabase
      .from("import_errors")
      .delete()
      .eq("import_id", importId)
      .in(
        "row_number",
        failed.map((item) => item.row),
      );

    const { error } = await supabase.from("import_errors").insert(
      failed.map((item) => ({
        import_id: importId,
        row_number: item.row,
        reason: item.reason,
        raw: {
          subject: item.raw.subject,
          body: item.raw.body,
          customer_email: item.raw.customer_email,
          customer_name: item.raw.customer_name,
        },
      })),
    );
    if (error) {
      console.error("importChunk errors insert failed:", error.message);
      return {
        created: 0,
        failed: 0,
        error: "We could not save this batch. Please continue the import.",
      };
    }
  }

  if (valid.length > 0) {
    const { error } = await supabase.from("tickets").upsert(
      valid.map((item) => ({
        customer_name: item.customer_name,
        customer_email: item.customer_email,
        subject: item.subject,
        body: item.body,
        source: "csv_upload",
        import_id: importId,
        import_row: item.row,
      })),
      { onConflict: "import_id,import_row", ignoreDuplicates: true },
    );
    if (error) {
      console.error("importChunk tickets insert failed:", error.message);
      return {
        created: 0,
        failed: 0,
        error: "We could not save this batch. Please continue the import.",
      };
    }
  }

  const after = await countFor(supabase, importId);
  await supabase
    .from("imports")
    .update({ success_count: after.created, failed_count: after.failed })
    .eq("id", importId);

  return after;
}

export async function completeImport(importId: string): Promise<ChunkResult> {
  const id = z.uuid().safeParse(importId);
  if (!id.success) {
    return { created: 0, failed: 0, error: "Import not found." };
  }

  const supabase = await requireClient();
  const counts = await countFor(supabase, id.data);

  const { error } = await supabase
    .from("imports")
    .update({
      success_count: counts.created,
      failed_count: counts.failed,
      status: counts.created === 0 ? "failed" : "completed",
    })
    .eq("id", id.data);

  if (error) {
    console.error("completeImport failed:", error.message);
    return { ...counts, error: "We could not finish the import record." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/import");
  return counts;
}
