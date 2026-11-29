import type { Metadata } from "next";
import Link from "next/link";
import { ImportWizard } from "@/components/import-wizard";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import tickets" };

type ImportRow = {
  id: string;
  file_name: string;
  total_rows: number;
  success_count: number;
  failed_count: number;
  status: "processing" | "completed" | "failed";
  created_at: string;
};

const statusTone = {
  processing: "bg-warning/10 text-warning",
  completed: "bg-success/10 text-success",
  failed: "bg-danger/10 text-danger",
} as const;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default async function ImportPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("imports")
    .select(
      "id, file_name, total_rows, success_count, failed_count, status, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(10);

  const imports = (data ?? []) as ImportRow[];

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import tickets</h1>
        <p className="mt-1 text-sm text-muted">
          Create many tickets at once from a CSV or Excel file.
        </p>
      </div>

      <ImportWizard />

      <section aria-labelledby="recent-imports">
        <h2 id="recent-imports" className="font-semibold">
          Recent imports
        </h2>
        {imports.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No imports yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {imports.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/dashboard/import/${item.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card border bg-surface p-4 transition hover:bg-surface-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.file_name}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {dateFormat.format(new Date(item.created_at))} ·{" "}
                      {item.success_count} created, {item.failed_count} failed of{" "}
                      {item.total_rows} rows
                    </p>
                  </div>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusTone[item.status]}`}
                  >
                    {item.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
