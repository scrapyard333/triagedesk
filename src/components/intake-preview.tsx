import { readableTextColor, type IntakeFields } from "@/lib/intake";

function PreviewField({
  label,
  kind = "input",
}: {
  label: string;
  kind?: "input" | "select" | "textarea";
}) {
  return (
    <div className="space-y-1" aria-hidden="true">
      <p className="text-xs font-medium">{label}</p>
      <div
        className={`rounded-lg border bg-background px-3 text-xs text-muted ${
          kind === "textarea" ? "h-16 py-2" : "flex h-9 items-center justify-between"
        }`}
      >
        {kind === "select" && (
          <>
            <span>Choose one</span>
            <span>v</span>
          </>
        )}
      </div>
    </div>
  );
}

export function IntakePreview({
  title,
  description,
  color,
  fields,
}: {
  title: string;
  description: string;
  color: string;
  fields: IntakeFields;
}) {
  return (
    <div
      role="img"
      aria-label="Preview of the public form"
      className="overflow-hidden rounded-card border bg-surface shadow-card"
    >
      <div className="h-2" style={{ background: color }} />
      <div className="space-y-4 p-5">
        <div>
          <p className="text-lg font-semibold">{title || "Form title"}</p>
          {description && (
            <p className="mt-1 text-sm text-muted">{description}</p>
          )}
        </div>

        {fields.name && <PreviewField label="Your name" />}
        <PreviewField label="Your email" />
        {fields.category && <PreviewField label="Category" kind="select" />}
        {fields.priority && <PreviewField label="Priority" kind="select" />}
        <PreviewField label="Subject" />
        <PreviewField label="How can we help?" kind="textarea" />

        <div
          className="flex h-10 items-center justify-center rounded-lg text-sm font-medium"
          style={{ background: color, color: readableTextColor(color) }}
        >
          Send message
        </div>
      </div>
    </div>
  );
}
