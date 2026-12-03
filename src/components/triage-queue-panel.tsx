"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Pause,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import {
  resetFailedTriage,
  triageBatch,
} from "@/app/dashboard/triage/actions";
import { DAILY_TRIAGE_LIMIT } from "@/lib/ai/limits";
import { primaryButtonClass } from "@/lib/ui";

type Props = {
  pending: number;
  failed: number;
  dailyRemaining: number;
  importId?: string;
};

type RunState = "idle" | "running" | "paused" | "finished";

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const secondaryButtonClass =
  "inline-flex h-10 items-center gap-2 rounded-xl border bg-surface px-4 text-sm font-medium transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60";

export function TriageQueuePanel({
  pending,
  failed,
  dailyRemaining,
  importId,
}: Props) {
  const router = useRouter();
  const [runState, setRunState] = useState<RunState>("idle");
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(0);
  const [failedRun, setFailedRun] = useState(0);
  const [wait, setWait] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const alive = useRef(true);
  const running = useRef(false);
  const stop = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function countdown(seconds: number) {
    for (let left = seconds; left > 0; left -= 1) {
      if (stop.current || !alive.current) {
        break;
      }
      setWait(left);
      await sleep(1000);
    }
    setWait(0);
  }

  async function run() {
    if (running.current) {
      return;
    }
    running.current = true;
    stop.current = false;
    setRunState("running");
    setMessage(null);
    setTotal(pending);
    setDone(0);
    setFailedRun(0);

    let doneCount = 0;
    let failCount = 0;
    let rateWaits = 0;
    let idleLoops = 0;
    let outcome: RunState = "finished";
    let note: string | null = null;

    try {
      for (;;) {
        if (stop.current) {
          outcome = "paused";
          note = "Paused. Your progress is saved.";
          break;
        }

        const result = await triageBatch({ importId });
        if (!alive.current) {
          return;
        }
        doneCount += result.processed;
        failCount += result.failed;
        setDone(doneCount);
        setFailedRun(failCount);

        if (result.paused === "rate_limit") {
          rateWaits += 1;
          if (rateWaits > 3) {
            outcome = "paused";
            note =
              "The free AI service is busy right now. Your progress is saved. Try again in a few minutes.";
            break;
          }
          await countdown(result.retryAfter ?? 30);
          continue;
        }
        rateWaits = 0;

        if (result.paused === "daily_quota") {
          outcome = "paused";
          note =
            "The free AI quota for today is used up. Your tickets are safe. Try again later or tomorrow.";
          break;
        }
        if (result.paused === "daily_cap") {
          outcome = "paused";
          note = `You reached the demo limit of ${DAILY_TRIAGE_LIMIT} AI triages in 24 hours. Continue later.`;
          break;
        }
        if (result.remaining === 0) {
          break;
        }

        if (result.processed === 0 && result.failed === 0) {
          idleLoops += 1;
          if (idleLoops >= 2) {
            outcome = "paused";
            note = "Nothing more could be processed right now.";
            break;
          }
        } else {
          idleLoops = 0;
        }
      }
    } catch {
      if (!alive.current) {
        return;
      }
      outcome = "paused";
      note =
        "The connection was lost. Your progress is saved. Click Resume to continue.";
    } finally {
      running.current = false;
    }

    if (!alive.current) {
      return;
    }
    setWait(0);
    setRunState(outcome);
    setMessage(
      note ??
        `Done. ${doneCount} ${doneCount === 1 ? "ticket" : "tickets"} triaged${
          failCount > 0 ? `, ${failCount} could not be processed` : ""
        }.`,
    );
    router.refresh();
  }

  async function retryFailed() {
    setResetting(true);
    try {
      await resetFailedTriage({ importId });
    } finally {
      if (alive.current) {
        setResetting(false);
      }
    }
    router.refresh();
  }

  const busy = runState === "running";
  if (!busy && runState === "idle" && pending === 0 && failed === 0) {
    return null;
  }

  const handled = done + failedRun;
  const percent =
    total > 0 ? Math.min(100, Math.round((handled / total) * 100)) : 0;
  const started = runState !== "idle";

  return (
    <section
      aria-labelledby="triage-queue-title"
      className="rounded-card border bg-surface p-5 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="triage-queue-title" className="font-semibold">
              {busy
                ? "Triaging tickets..."
                : pending > 0
                  ? `${pending} ${pending === 1 ? "ticket is" : "tickets are"} waiting for AI triage`
                  : failed > 0
                    ? "Some tickets could not be triaged"
                    : "AI triage"}
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Daily AI limit left: {dailyRemaining} of {DAILY_TRIAGE_LIMIT}. Tickets
              are sent in batches.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {busy ? (
            <button
              type="button"
              onClick={() => {
                stop.current = true;
              }}
              className={secondaryButtonClass}
            >
              <Pause className="size-4" aria-hidden="true" />
              Pause
            </button>
          ) : (
            pending > 0 && (
              <button
                type="button"
                onClick={() => void run()}
                className={primaryButtonClass}
              >
                <Sparkles className="size-4" aria-hidden="true" />
                {runState === "paused" ? "Resume" : "Run AI triage"}
              </button>
            )
          )}
          {!busy && failed > 0 && (
            <button
              type="button"
              onClick={() => void retryFailed()}
              disabled={resetting}
              className={secondaryButtonClass}
            >
              {resetting ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-4" aria-hidden="true" />
              )}
              Retry failed ({failed})
            </button>
          )}
        </div>
      </div>

      {started && (
        <div className="mt-4">
          <div
            role="progressbar"
            aria-label="AI triage progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={Math.min(handled, total)}
            className="h-3 overflow-hidden rounded-full bg-surface-2"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted" aria-live="polite">
            {busy ? (
              wait > 0 ? (
                `Waiting ${wait}s for the free AI limit to reset...`
              ) : (
                `Triaging ${Math.min(handled, total)} of ${total} tickets...`
              )
            ) : (
              `Processed ${handled} of ${total} tickets.`
            )}
          </p>
        </div>
      )}

      {message && !busy && (
        <p
          role="status"
          className={`mt-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${
            runState === "finished"
              ? "bg-success/10 text-success"
              : "bg-warning/10 text-warning"
          }`}
        >
          {runState === "finished" ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          {message}
        </p>
      )}
    </section>
  );
}
