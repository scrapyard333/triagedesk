"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  RotateCcw,
  UploadCloud,
} from "lucide-react";
import {
  completeImport,
  importChunk,
  startImport,
} from "@/app/dashboard/import/actions";
import { downloadCsv, toCsv } from "@/lib/csv";
import {
  autoMap,
  cellAt,
  EMPTY_MAPPING,
  type Mapping,
} from "@/lib/import-mapping";
import {
  ImportFileError,
  parseFile,
  type ParsedFile,
} from "@/lib/import-parse";
import {
  CHUNK_SIZE,
  FIELDS,
  MAX_ROWS,
  forTransport,
  validateRow,
  type RawRow,
} from "@/lib/import-schema";
import { inputClass, primaryButtonClass } from "@/lib/ui";

type Stage = "upload" | "mapping" | "importing" | "done";
type Failure = { importId: string; nextIndex: number; message: string };
type Summary = { importId: string; created: number; failed: number };

const cardClass = "rounded-card border bg-surface p-6 shadow-card";
const secondaryButtonClass =
  "inline-flex h-10 items-center gap-2 rounded-xl border bg-surface px-4 text-sm font-medium transition hover:bg-surface-2";

function downloadSample() {
  downloadCsv(
    "triagedesk-sample.csv",
    toCsv(
      ["Subject", "Message", "Customer Email", "Customer Name"],
      [
        [
          "I was charged twice this month",
          "Hi, I just noticed two payments on my card for the same plan.",
          "sara@demo.example.com",
          "Sara Ahmed",
        ],
        [
          "Cannot reset my password",
          "The reset email never arrives, even after three tries.",
          "omar@demo.example.com",
          "Omar Farooq",
        ],
      ],
    ),
  );
}

export function ImportWizard() {
  const [stage, setStage] = useState<Stage>("upload");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [mapping, setMapping] = useState<Mapping>(EMPTY_MAPPING);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const alive = useRef(true);
  const running = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const rawRows = useMemo<RawRow[]>(() => {
    if (!parsed) {
      return [];
    }
    return parsed.rows.map(({ row, cells }) => ({
      row,
      subject: cellAt(cells, mapping.subject),
      body: cellAt(cells, mapping.body),
      customer_email: cellAt(cells, mapping.customer_email),
      customer_name: cellAt(cells, mapping.customer_name),
    }));
  }, [parsed, mapping]);

  const stats = useMemo(() => {
    const failed: { raw: RawRow; reason: string }[] = [];
    let valid = 0;
    for (const raw of rawRows) {
      const result = validateRow(raw);
      if (result.ok) {
        valid += 1;
      } else {
        failed.push({ raw, reason: result.reason });
      }
    }
    return { valid, failed };
  }, [rawRows]);

  const missingRequired = FIELDS.filter(
    (field) => field.required && mapping[field.key] === -1,
  );

  async function handleFile(file: File) {
    setReadError(null);
    setReading(true);
    try {
      const result = await parseFile(file);
      if (!alive.current) {
        return;
      }
      setParsed(result);
      setFileName(file.name);
      setMapping(autoMap(result.headers));
      setStartError(null);
      setStage("mapping");
    } catch (error) {
      if (!alive.current) {
        return;
      }
      setReadError(
        error instanceof ImportFileError
          ? error.message
          : "We could not read this file. Please check it and try again.",
      );
    } finally {
      if (alive.current) {
        setReading(false);
      }
    }
  }

  async function processFrom(importId: string, startAt: number) {
    for (let index = startAt; index < rawRows.length; index += CHUNK_SIZE) {
      const chunk = rawRows.slice(index, index + CHUNK_SIZE).map(forTransport);
      let message: string | null = null;
      try {
        const result = await importChunk({ importId, rows: chunk });
        if (result.error) {
          message = result.error;
        }
      } catch {
        message =
          "The connection was lost. Your progress is saved, so you can continue.";
      }
      if (!alive.current) {
        return;
      }
      if (message) {
        setFailure({ importId, nextIndex: index, message });
        return;
      }
      setProgress(Math.min(index + CHUNK_SIZE, rawRows.length));
    }

    try {
      const outcome = await completeImport(importId);
      if (!alive.current) {
        return;
      }
      if (outcome.error) {
        setFailure({
          importId,
          nextIndex: rawRows.length,
          message: outcome.error,
        });
        return;
      }
      setSummary({
        importId,
        created: outcome.created,
        failed: outcome.failed,
      });
      setStage("done");
    } catch {
      if (alive.current) {
        setFailure({
          importId,
          nextIndex: rawRows.length,
          message: "The connection was lost at the last step. You can continue.",
        });
      }
    }
  }

  async function beginImport() {
    if (!parsed || running.current) {
      return;
    }
    running.current = true;
    setStartError(null);
    setFailure(null);
    setProgress(0);
    setStage("importing");
    try {
      const started = await startImport({
        fileName,
        totalRows: rawRows.length,
      });
      if (!alive.current) {
        return;
      }
      if (!started.importId) {
        setStartError(started.error ?? "We could not start the import.");
        setStage("mapping");
        return;
      }
      await processFrom(started.importId, 0);
    } catch {
      if (alive.current) {
        setStartError(
          "The connection was lost before the import started. Please try again.",
        );
        setStage("mapping");
      }
    } finally {
      running.current = false;
    }
  }

  async function continueImport() {
    if (!failure || running.current) {
      return;
    }
    running.current = true;
    const { importId, nextIndex } = failure;
    setFailure(null);
    try {
      await processFrom(importId, nextIndex);
    } finally {
      running.current = false;
    }
  }

  function reset() {
    setStage("upload");
    setFileName("");
    setParsed(null);
    setMapping(EMPTY_MAPPING);
    setReadError(null);
    setStartError(null);
    setProgress(0);
    setFailure(null);
    setSummary(null);
  }

  function downloadFailed() {
    downloadCsv(
      "failed-rows.csv",
      toCsv(
        ["Row", "Reason", "Subject", "Message", "Customer email", "Customer name"],
        stats.failed.map(({ raw, reason }) => [
          String(raw.row),
          reason,
          raw.subject,
          raw.body,
          raw.customer_email,
          raw.customer_name,
        ]),
      ),
    );
  }

  if (stage === "upload") {
    return (
      <div className={cardClass}>
        <h2 className="font-semibold">Upload a file</h2>
        <p className="mt-1 text-sm text-muted">
          CSV or Excel (.xlsx), up to 5 MB and {MAX_ROWS} rows. The first row
          must contain the column names.
        </p>

        <label
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) {
              void handleFile(file);
            }
          }}
          className={`mt-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-6 py-12 text-center transition focus-within:ring-4 focus-within:ring-ring ${
            dragging ? "border-primary bg-primary/5" : "bg-background hover:bg-surface-2"
          }`}
        >
          <input
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            disabled={reading}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) {
                void handleFile(file);
              }
            }}
          />
          {reading ? (
            <LoaderCircle
              className="size-8 animate-spin text-primary"
              aria-hidden="true"
            />
          ) : (
            <UploadCloud className="size-8 text-primary" aria-hidden="true" />
          )}
          <span className="text-sm font-medium">
            {reading ? "Reading your file..." : "Drop a file here or click to choose"}
          </span>
          <span className="text-xs text-muted">.csv or .xlsx</span>
        </label>

        {readError && (
          <p
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-sm text-danger"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {readError}
          </p>
        )}

        <button
          type="button"
          onClick={downloadSample}
          className="mt-5 inline-flex items-center gap-2 text-sm text-primary hover:underline"
        >
          <Download className="size-4" aria-hidden="true" />
          Download a sample CSV
        </button>
      </div>
    );
  }

  if (stage === "mapping" && parsed) {
    const previewRows = parsed.rows.slice(0, 5);
    const canImport = missingRequired.length === 0 && stats.valid > 0;

    return (
      <div className="space-y-6">
        <div className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
                <FileSpreadsheet className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold">{fileName}</p>
                <p className="text-sm text-muted">
                  {parsed.rows.length} rows, {parsed.headers.length} columns
                </p>
              </div>
            </div>
            <button type="button" onClick={reset} className={secondaryButtonClass}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Choose another file
            </button>
          </div>

          <div className="mt-5 overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-2 text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Row</th>
                  {parsed.headers.map((header, index) => (
                    <th key={index} className="px-3 py-2 font-medium">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map(({ row, cells }) => (
                  <tr key={row} className="border-t">
                    <td className="px-3 py-2 tabular-nums text-muted">{row}</td>
                    {parsed.headers.map((_, index) => (
                      <td key={index} className="max-w-56 truncate px-3 py-2">
                        {cells[index] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className={cardClass}>
          <h2 className="font-semibold">Match your columns</h2>
          <p className="mt-1 text-sm text-muted">
            Choose which column in your file fills each ticket field.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {FIELDS.map((field) => (
              <div key={field.key} className="space-y-1.5">
                <label htmlFor={`map-${field.key}`} className="text-sm font-medium">
                  {field.label}
                  {field.required && <span className="text-danger"> *</span>}
                </label>
                <select
                  id={`map-${field.key}`}
                  value={mapping[field.key]}
                  onChange={(event) =>
                    setMapping((current) => ({
                      ...current,
                      [field.key]: Number(event.target.value),
                    }))
                  }
                  className={`${inputClass} h-11`}
                >
                  <option value={-1}>Not mapped</option>
                  {parsed.headers.map((header, index) => (
                    <option key={index} value={index}>
                      {header}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted">{field.hint}</p>
              </div>
            ))}
          </div>

          {missingRequired.length > 0 && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl bg-warning/10 px-3 py-2.5 text-sm text-warning"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Please map: {missingRequired.map((field) => field.label).join(", ")}.
            </p>
          )}
        </div>

        <div className={cardClass}>
          <h2 className="font-semibold">Check before importing</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-surface-2 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Rows in file
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {rawRows.length}
              </p>
            </div>
            <div className="rounded-xl bg-success/10 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-success">
                Ready to import
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-success">
                {stats.valid}
              </p>
            </div>
            <div className="rounded-xl bg-danger/10 p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-danger">
                Will be skipped
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-danger">
                {stats.failed.length}
              </p>
            </div>
          </div>

          {stats.failed.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-medium">Errors</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {stats.failed.slice(0, 10).map(({ raw, reason }) => (
                  <li key={raw.row} className="flex gap-2">
                    <span className="w-16 shrink-0 font-medium tabular-nums">
                      Row {raw.row}
                    </span>
                    <span className="text-muted">{reason}</span>
                  </li>
                ))}
              </ul>
              {stats.failed.length > 10 && (
                <p className="mt-2 text-xs text-muted">
                  and {stats.failed.length - 10} more rows. They will all be
                  listed after the import.
                </p>
              )}
              <button
                type="button"
                onClick={downloadFailed}
                className="mt-3 inline-flex items-center gap-2 text-sm text-primary hover:underline"
              >
                <Download className="size-4" aria-hidden="true" />
                Download failed rows (CSV)
              </button>
            </div>
          )}

          {startError && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-sm text-danger"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {startError}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void beginImport()}
              disabled={!canImport}
              className={primaryButtonClass}
            >
              Import {stats.valid} {stats.valid === 1 ? "ticket" : "tickets"}
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            {stats.failed.length > 0 && (
              <p className="text-sm text-muted">
                {stats.failed.length} rows will be skipped and listed afterwards.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (stage === "importing") {
    const total = rawRows.length;
    const percent = total > 0 ? Math.round((progress / total) * 100) : 0;

    return (
      <div className={cardClass}>
        <h2 className="font-semibold">
          {failure ? "Import paused" : "Importing your tickets"}
        </h2>
        <div
          role="progressbar"
          aria-label="Import progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={progress}
          className="mt-5 h-3 overflow-hidden rounded-full bg-surface-2"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {failure
            ? `Stopped at ${progress} of ${total} rows.`
            : `Importing ${progress} of ${total} rows... Please keep this page open.`}
        </p>

        {failure && (
          <div className="mt-4 space-y-3">
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-sm text-danger"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {failure.message}
            </p>
            <button
              type="button"
              onClick={() => void continueImport()}
              className={primaryButtonClass}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Continue import
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={cardClass}>
      <span className="grid size-12 place-items-center rounded-xl bg-success/10 text-success">
        <CircleCheck className="size-6" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-xl font-semibold">Import finished</h2>
      <p className="mt-2 text-sm text-muted">
        {summary?.created ?? 0} tickets created, {summary?.failed ?? 0} failed.
        Imported tickets are waiting for AI triage.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {summary && summary.failed > 0 && (
          <Link
            href={`/dashboard/import/${summary.importId}`}
            className={primaryButtonClass}
          >
            View failed rows
          </Link>
        )}
        {summary && summary.failed === 0 && (
          <Link
            href={`/dashboard/import/${summary.importId}`}
            className={secondaryButtonClass}
          >
            View import details
          </Link>
        )}
        <Link href="/dashboard" className={secondaryButtonClass}>
          Go to tickets
        </Link>
        <button type="button" onClick={reset} className={secondaryButtonClass}>
          Import another file
        </button>
      </div>
    </div>
  );
}
