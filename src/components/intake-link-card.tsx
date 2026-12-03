"use client";

import { useActionState, useState } from "react";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  ExternalLink,
  LoaderCircle,
  Save,
  Trash2,
} from "lucide-react";
import {
  deleteIntakeLink,
  updateIntakeLink,
} from "@/app/dashboard/settings/intake/actions";
import { IntakePreview } from "@/components/intake-preview";
import { SubmitButton } from "@/components/submit-button";
import {
  parseFields,
  type IntakeFormState,
  type IntakeLink,
} from "@/lib/intake";
import { inputClass } from "@/lib/ui";

export function IntakeLinkCard({ link }: { link: IntakeLink }) {
  const initial = parseFields(link.allowed_fields);
  const [state, formAction, pending] = useActionState(
    updateIntakeLink,
    {} as IntakeFormState,
  );
  const [title, setTitle] = useState(link.title);
  const [description, setDescription] = useState(link.description ?? "");
  const [color, setColor] = useState(link.brand_color);
  const [active, setActive] = useState(link.is_active);
  const [showName, setShowName] = useState(initial.name);
  const [showCategory, setShowCategory] = useState(initial.category);
  const [showPriority, setShowPriority] = useState(initial.priority);
  const [copied, setCopied] = useState(false);
  const [editedSince, setEditedSince] = useState<IntakeFormState | null>(null);

  const path = `/intake/${link.slug}`;
  const showSaved = state.saved === true && editedSince !== state;
  const touch = () => setEditedSince(state);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className="rounded-card border bg-surface p-6 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{link.title}</h2>
          <p className="mt-1 truncate font-mono text-xs text-muted">{path}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
              active ? "bg-success/10 text-success" : "bg-surface-2 text-muted"
            }`}
          >
            {active ? "Accepting submissions" : "Closed"}
          </span>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border bg-surface px-3 text-sm font-medium transition hover:bg-surface-2"
          >
            {copied ? (
              <Check className="size-4 text-success" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            {copied ? "Copied" : "Copy link"}
          </button>
          <a
            href={path}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-lg border bg-surface px-3 text-sm font-medium transition hover:bg-surface-2"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            Open
          </a>
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <form action={formAction} className="space-y-4" noValidate>
          <input type="hidden" name="id" value={link.id} />

          <div className="space-y-1.5">
            <label htmlFor={`title-${link.id}`} className="text-sm font-medium">
              Form title
            </label>
            <input
              id={`title-${link.id}`}
              name="title"
              value={title}
              maxLength={80}
              onChange={(event) => {
                setTitle(event.target.value);
                touch();
              }}
              aria-invalid={Boolean(state.fieldErrors?.title)}
              className={`${inputClass} h-11`}
            />
            {state.fieldErrors?.title && (
              <p className="text-xs text-danger">{state.fieldErrors.title}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`desc-${link.id}`} className="text-sm font-medium">
              Description
            </label>
            <textarea
              id={`desc-${link.id}`}
              name="description"
              value={description}
              maxLength={500}
              rows={3}
              onChange={(event) => {
                setDescription(event.target.value);
                touch();
              }}
              className={`${inputClass} resize-y py-2.5`}
            />
            {state.fieldErrors?.description && (
              <p className="text-xs text-danger">
                {state.fieldErrors.description}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`color-${link.id}`} className="text-sm font-medium">
              Brand color
            </label>
            <div className="flex items-center gap-3">
              <input
                id={`color-${link.id}`}
                name="brand_color"
                type="color"
                value={color}
                onChange={(event) => {
                  setColor(event.target.value);
                  touch();
                }}
                className="h-11 w-14 cursor-pointer rounded-lg border bg-surface p-1"
              />
              <span className="font-mono text-xs text-muted">{color}</span>
            </div>
            {state.fieldErrors?.brand_color && (
              <p className="text-xs text-danger">
                {state.fieldErrors.brand_color}
              </p>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Fields to show</legend>
            <label className="flex items-center gap-2.5 text-sm text-muted">
              <input type="checkbox" checked disabled className="size-4" />
              Email (always required)
            </label>
            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                name="field_name"
                checked={showName}
                onChange={(event) => {
                  setShowName(event.target.checked);
                  touch();
                }}
                className="size-4 accent-primary"
              />
              Name
            </label>
            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                name="field_category"
                checked={showCategory}
                onChange={(event) => {
                  setShowCategory(event.target.checked);
                  touch();
                }}
                className="size-4 accent-primary"
              />
              Category (the customer&rsquo;s suggestion)
            </label>
            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                name="field_priority"
                checked={showPriority}
                onChange={(event) => {
                  setShowPriority(event.target.checked);
                  touch();
                }}
                className="size-4 accent-primary"
              />
              Priority (the customer&rsquo;s suggestion)
            </label>
          </fieldset>

          <label className="flex items-center gap-2.5 text-sm font-medium">
            <input
              type="checkbox"
              name="is_active"
              checked={active}
              onChange={(event) => {
                setActive(event.target.checked);
                touch();
              }}
              className="size-4 accent-primary"
            />
            Accepting submissions
          </label>

          {state.error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-sm text-danger"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {state.error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground shadow-card transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              Save changes
            </button>
            {showSaved && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 text-sm text-success"
              >
                <CircleCheck className="size-4" aria-hidden="true" />
                Saved
              </span>
            )}
          </div>
        </form>

        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">
            Live preview
          </p>
          <IntakePreview
            title={title}
            description={description}
            color={color}
            fields={{
              name: showName,
              email: true,
              category: showCategory,
              priority: showPriority,
            }}
          />
        </div>
      </div>

      <details className="mt-6 rounded-xl border border-danger/30 p-4">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-danger">
          <Trash2 className="size-4" aria-hidden="true" />
          Delete this form
        </summary>
        <p className="mt-3 text-sm text-muted">
          The link will stop working right away. Tickets already created from it
          stay in your dashboard.
        </p>
        <form action={deleteIntakeLink} className="mt-3">
          <input type="hidden" name="id" value={link.id} />
          <SubmitButton
            pendingLabel="Deleting..."
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-danger px-4 text-sm font-medium text-white transition hover:opacity-90"
          >
            Yes, delete form
          </SubmitButton>
        </form>
      </details>
    </article>
  );
}
