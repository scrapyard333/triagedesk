"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileUp, Inbox, Link2 } from "lucide-react";

const items = [
  {
    href: "/dashboard",
    label: "Tickets",
    icon: Inbox,
    isActive: (path: string) =>
      path === "/dashboard" || path.startsWith("/dashboard/tickets"),
  },
  {
    href: "/dashboard/import",
    label: "Import",
    icon: FileUp,
    isActive: (path: string) => path.startsWith("/dashboard/import"),
  },
  {
    href: "/dashboard/settings/intake",
    label: "Intake forms",
    icon: Link2,
    isActive: (path: string) => path.startsWith("/dashboard/settings"),
  },
];

export function DashboardNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard" className="flex items-center gap-1">
      {items.map(({ href, label, icon: Icon, isActive }) => {
        const active = isActive(pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-label={label}
            aria-current={active ? "page" : undefined}
            className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition ${
              active
                ? "bg-primary/10 text-primary"
                : "text-muted hover:text-foreground"
            }`}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
