import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { FailedRowsDownload } from "@/components/failed-rows-download";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Import details" };

type ImportRecord = {
  id: string;
  file_name: string;
  total_rows: number;
  success_count: number;
  failed_count: number;
  status: "processing" | "completed" | "failed";
  created_at: string;
};

type ErrorRecord = {
  row_number: number;
  reason: string;
  raw: Record<string, unknown> | null;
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

const SHOWN_ERRORS = 200;

export default async function ImportDetailPage({
  params,
}: PageProps<"/dashboard/import/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) {
    notFound();
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("imports")
    .select(
      "id, file_name, total_rows, success_count, failed_count, status, created_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("Loading import failed:", error.message);
    return (
      <p
        role="alert"
        className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger"
      >
        We could not load this import. Please refresh the page.
      </p>
    );
  }
  if (!data) {
    notFound();
  }

  const record = data as ImportRecord;

  const [errorsResult, pendingResult] = await Promise.all([
    supabase
      .from("import_errors")
      .select("row_number, reason, raw")
      .eq("import_id", id)
      .order("row_number", { ascending: true })
      .limit(SHOWN_ERRORS),
    supabase
      .from("tickets")
      .select("id", { count: "exact", head: true })
      .eq("import_id", id)
      .is("triaged_at", null),
  ]);

  const errors = (errorsResult.data ?? []) as ErrorRecord[];
  const pending = pendingResult.count ?? 0;

  const stats = [
    { label: "Rows in file", value: record.total_rows },
    { label: "Tickets created", value: record.success_count },
    { label: "Failed rows", value: record.failed_count },
    { label: "Waiting for AI", value: pending },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/dashboard/import"
        className="inline-flex items-center gap-2 text-sm text-muted transition hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to import
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {record.file_name}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {dateFormat.format(new Date(record.created_at))}
          </p>
        </div>
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusTone[record.status]}`}
        >
          {record.status}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-card border bg-surface p-4 shadow-card"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              {stat.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {record.status === "processing" && (
        <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm text-warning">
          This import has not finished. If you closed the page while it was
          running, upload the same file again to import the rest.
        </p>
      )}

      <section className="rounded-card border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Failed rows</h2>
          {errors.length > 0 && <FailedRowsDownload rows={errors} />}
        </div>

        {errors.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            No rows failed. Every row became a ticket.
          </p>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto rounded-xl border">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Row</th>
                    <th className="px-3 py-2 font-medium">Reason</th>
                    <th className="px-3 py-2 font-medium">Subject</th>
                    <th className="px-3 py-2 font-medium">Email</th>
                  </tr>
                </thead>
                <tbody>
                  {errors.map((item) => (
                    <tr key={item.row_number} className="border-t align-top">
                      <td className="px-3 py-2 tabular-nums">{item.row_number}</td>
                      <td className="px-3 py-2 text-danger">{item.reason}</td>
                      <td className="max-w-48 truncate px-3 py-2 text-muted">
                        {String(item.raw?.subject ?? "")}
                      </td>
                      <td className="max-w-48 truncate px-3 py-2 text-muted">
                        {String(item.raw?.customer_email ?? "")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {record.failed_count > errors.length && (
              <p className="mt-2 text-xs text-muted">
                Showing the first {errors.length} of {record.failed_count}{" "}
                failed rows.
              </p>
            )}
          </>
        )}
      </section>

      <p className="text-sm text-muted">
        {pending > 0
          ? "Imported tickets are waiting for AI triage. Open a ticket and use Run AI triage for now. Batch triage with a progress bar comes next."
          : "All imported tickets have been triaged."}
      </p>
    </div>
  );
}
