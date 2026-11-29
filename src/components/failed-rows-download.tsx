"use client";

import { Download } from "lucide-react";
import { downloadCsv, toCsv } from "@/lib/csv";

type FailedRow = {
  row_number: number;
  reason: string;
  raw: Record<string, unknown> | null;
};

export function FailedRowsDownload({ rows }: { rows: FailedRow[] }) {
  function onClick() {
    downloadCsv(
      "failed-rows.csv",
      toCsv(
        ["Row", "Reason", "Subject", "Message", "Customer email", "Customer name"],
        rows.map((item) => [
          String(item.row_number),
          item.reason,
          String(item.raw?.subject ?? ""),
          String(item.raw?.body ?? ""),
          String(item.raw?.customer_email ?? ""),
          String(item.raw?.customer_name ?? ""),
        ]),
      ),
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-10 items-center gap-2 rounded-xl border bg-surface px-4 text-sm font-medium transition hover:bg-surface-2"
    >
      <Download className="size-4" aria-hidden="true" />
      Download failed rows (CSV)
    </button>
  );
}
