import { TriageQueuePanel } from "@/components/triage-queue-panel";
import { createClient } from "@/lib/supabase/server";
import { queueStatus } from "@/lib/triage-status";

// Shown on the dashboard only while tickets are waiting for AI triage.
export async function TriageBanner() {
  const supabase = await createClient();
  const status = await queueStatus(supabase, null);

  if (status.pending === 0 && status.failed === 0) {
    return null;
  }
  return <TriageQueuePanel {...status} />;
}
