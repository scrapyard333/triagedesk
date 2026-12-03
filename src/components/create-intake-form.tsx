"use client";

import { useActionState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Plus } from "lucide-react";
import { createIntakeLink } from "@/app/dashboard/settings/intake/actions";
import { MAX_INTAKE_LINKS, type IntakeFormState } from "@/lib/intake";
import { inputClass, primaryButtonClass } from "@/lib/ui";

export function CreateIntakeForm({ disabled }: { disabled: boolean }) {
  const [state, formAction, pending] = useActionState(
    createIntakeLink,
    {} as IntakeFormState,
  );

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-card border bg-surface p-6 shadow-card"
      noValidate
    >
      <div>
        <h2 className="font-semibold">Create a form</h2>
        <p className="mt-1 text-sm text-muted">
          Each form gets its own link that you can share with customers.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="new-title" className="text-sm font-medium">
            Form title
          </label>
          <input
            id="new-title"
            name="title"
            maxLength={80}
            required
            disabled={disabled}
            placeholder="Contact support"
            aria-invalid={Boolean(state.fieldErrors?.title)}
            className={`${inputClass} h-11`}
          />
          {state.fieldErrors?.title && (
            <p className="text-xs text-danger">{state.fieldErrors.title}</p>
          )}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="new-description" className="text-sm font-medium">
            Description (optional)
          </label>
          <input
            id="new-description"
            name="description"
            maxLength={500}
            disabled={disabled}
            placeholder="Tell us what you need help with"
            className={`${inputClass} h-11`}
          />
          {state.fieldErrors?.description && (
            <p className="text-xs text-danger">{state.fieldErrors.description}</p>
          )}
        </div>
      </div>

      {disabled && (
        <p className="text-sm text-muted">
          You have reached the limit of {MAX_INTAKE_LINKS} forms. Delete one to
          create another.
        </p>
      )}

      {state.error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-sm text-danger"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {state.error}
        </p>
      )}
      {state.saved && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl bg-success/10 px-3 py-2.5 text-sm text-success"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Form created. You can customize it below.
        </p>
      )}

      <button
        type="submit"
        disabled={pending || disabled}
        className={primaryButtonClass}
      >
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Plus className="size-4" aria-hidden="true" />
        )}
        Create form
      </button>
    </form>
  );
}
