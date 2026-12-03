import type { Metadata } from "next";
import { CreateIntakeForm } from "@/components/create-intake-form";
import { IntakeLinkCard } from "@/components/intake-link-card";
import { MAX_INTAKE_LINKS, type IntakeLink } from "@/lib/intake";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Intake forms" };

export default async function IntakeSettingsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("intake_links")
    .select(
      "id, slug, title, description, is_active, allowed_fields, brand_color, created_at",
    )
    .order("created_at", { ascending: false });

  const links = (data ?? []) as IntakeLink[];

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Intake forms</h1>
        <p className="mt-1 text-sm text-muted">
          Share a link so customers can send you tickets without an account.
          Every submission lands in your dashboard.
        </p>
      </div>

      <CreateIntakeForm disabled={links.length >= MAX_INTAKE_LINKS} />

      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          We could not load your forms. Please refresh the page.
        </p>
      ) : links.length === 0 ? (
        <p className="text-sm text-muted">
          You have no forms yet. Create your first one above.
        </p>
      ) : (
        <div className="space-y-6">
          {links.map((link) => (
            <IntakeLinkCard key={link.id} link={link} />
          ))}
        </div>
      )}
    </div>
  );
}
