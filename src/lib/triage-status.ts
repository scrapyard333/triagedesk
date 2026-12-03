import { DAILY_TRIAGE_LIMIT, MAX_TRIAGE_ATTEMPTS } from "@/lib/ai/limits";
import type { createClient } from "@/lib/supabase/server";
import type { QueueStatus } from "@/lib/triage-types";

type Db = Awaited<ReturnType<typeof createClient>>;

function pendingQuery(supabase: Db, importId: string | null) {
  const query = supabase
    .from("tickets")
    .select("id", { count: "exact", head: true })
    .is("triaged_at", null);
  return importId ? query.eq("import_id", importId) : query;
}

// Counts the tickets waiting for AI triage, the ones that failed too many
// times, and how many triages are left in today's demo limit.
export async function queueStatus(
  supabase: Db,
  importId: string | null,
): Promise<QueueStatus> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [pending, failed, used] = await Promise.all([
    pendingQuery(supabase, importId).lt("triage_attempts", MAX_TRIAGE_ATTEMPTS),
    pendingQuery(supabase, importId).gte("triage_attempts", MAX_TRIAGE_ATTEMPTS),
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .gte("triaged_at", since),
  ]);

  return {
    pending: pending.count ?? 0,
    failed: failed.count ?? 0,
    dailyRemaining: Math.max(0, DAILY_TRIAGE_LIMIT - (used.count ?? 0)),
  };
}
