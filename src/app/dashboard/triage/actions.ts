"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { BATCH_SIZE, MAX_TRIAGE_ATTEMPTS } from "@/lib/ai/limits";
import {
  TriageRateLimitError,
  triageTickets,
  type TriageResult,
} from "@/lib/ai/triage";
import { createClient } from "@/lib/supabase/server";
import { queueStatus } from "@/lib/triage-status";
import type { BatchResult } from "@/lib/triage-types";

const inputSchema = z.object({ importId: z.uuid().optional() });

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

type PendingRow = {
  id: string;
  customer_name: string;
  subject: string;
  body: string;
  triage_attempts: number;
};

// Triages the next batch of waiting tickets. The browser calls this again
// and again until nothing is left, which gives a resumable queue that needs
// no background server.
export async function triageBatch(input: {
  importId?: string;
}): Promise<BatchResult> {
  const parsed = inputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return {
      processed: 0,
      failed: 0,
      remaining: 0,
      dailyRemaining: 0,
      error: "That request was not valid.",
    };
  }
  const importId = parsed.data.importId ?? null;
  const supabase = await requireClient();

  const before = await queueStatus(supabase, importId);
  if (before.pending === 0) {
    return {
      processed: 0,
      failed: 0,
      remaining: 0,
      dailyRemaining: before.dailyRemaining,
    };
  }
  if (before.dailyRemaining <= 0) {
    return {
      processed: 0,
      failed: 0,
      remaining: before.pending,
      dailyRemaining: 0,
      paused: "daily_cap",
    };
  }

  let pendingQuery = supabase
    .from("tickets")
    .select("id, customer_name, subject, body, triage_attempts")
    .is("triaged_at", null)
    .lt("triage_attempts", MAX_TRIAGE_ATTEMPTS)
    .order("created_at", { ascending: true })
    .limit(Math.min(BATCH_SIZE, before.dailyRemaining));
  if (importId) {
    pendingQuery = pendingQuery.eq("import_id", importId);
  }

  const { data, error } = await pendingQuery;
  if (error || !data) {
    console.error("triageBatch load failed:", error?.message);
    return {
      processed: 0,
      failed: 0,
      remaining: before.pending,
      dailyRemaining: before.dailyRemaining,
      error: "We could not load the next tickets.",
    };
  }

  const rows = data as PendingRow[];
  if (rows.length === 0) {
    return {
      processed: 0,
      failed: 0,
      remaining: before.pending,
      dailyRemaining: before.dailyRemaining,
    };
  }

  let results: Array<TriageResult | null>;
  try {
    results = await triageTickets(
      rows.map(({ customer_name, subject, body }) => ({
        customer_name,
        subject,
        body,
      })),
    );
  } catch (caught) {
    if (caught instanceof TriageRateLimitError) {
      return {
        processed: 0,
        failed: 0,
        remaining: before.pending,
        dailyRemaining: before.dailyRemaining,
        paused: caught.daily ? "daily_quota" : "rate_limit",
        retryAfter: caught.retryAfterSeconds,
      };
    }

    console.error(
      "triageBatch AI call failed:",
      caught instanceof Error ? caught.message : "unknown error",
    );
    await Promise.all(
      rows.map((row) =>
        supabase
          .from("tickets")
          .update({ triage_attempts: row.triage_attempts + 1 })
          .eq("id", row.id)
          .is("triaged_at", null),
      ),
    );
    const after = await queueStatus(supabase, importId);
    return {
      processed: 0,
      failed: rows.length,
      remaining: after.pending,
      dailyRemaining: after.dailyRemaining,
      error: "The AI could not process this batch. It will be retried.",
    };
  }

  const now = new Date().toISOString();
  const outcomes = await Promise.all(
    rows.map(async (row, index) => {
      const result = results[index];
      if (!result) {
        await supabase
          .from("tickets")
          .update({ triage_attempts: row.triage_attempts + 1 })
          .eq("id", row.id)
          .is("triaged_at", null);
        return false;
      }

      const { error: updateError } = await supabase
        .from("tickets")
        .update({
          category: result.category,
          urgency: result.urgency,
          sentiment: result.sentiment,
          summary: result.summary,
          suggested_reply: result.suggested_reply,
          ai_confidence: result.confidence,
          triaged_at: now,
        })
        .eq("id", row.id)
        .is("triaged_at", null);

      if (updateError) {
        console.error("triageBatch save failed:", updateError.message);
        return false;
      }
      return true;
    }),
  );

  const processed = outcomes.filter(Boolean).length;
  const after = await queueStatus(supabase, importId);
  return {
    processed,
    failed: outcomes.length - processed,
    remaining: after.pending,
    dailyRemaining: after.dailyRemaining,
  };
}

// Gives tickets that failed too many times another chance.
export async function resetFailedTriage(input: {
  importId?: string;
}): Promise<void> {
  const parsed = inputSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return;
  }

  const supabase = await requireClient();
  let query = supabase
    .from("tickets")
    .update({ triage_attempts: 0 })
    .is("triaged_at", null)
    .gte("triage_attempts", MAX_TRIAGE_ATTEMPTS);
  if (parsed.data.importId) {
    query = query.eq("import_id", parsed.data.importId);
  }

  const { error } = await query;
  if (error) {
    console.error("resetFailedTriage failed:", error.message);
  }
}
