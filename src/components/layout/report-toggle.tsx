import Link from "next/link";
import { cn } from "@/lib/utils";

/** Which ISM report a page is showing. */
export type Report = "manufacturing" | "services";

export interface ReportToggleProps {
  /** The report on screen. */
  active: Report;
  /** The Manufacturing route. Services is the `/services` path under it. */
  basePath: string;
  /** Second line of each tab: what that page covers. */
  subs: Record<Report, string>;
}

/** Manufacturing / Services switch. Each tab links to its own static page. */
export function ReportToggle({ active, basePath, subs }: ReportToggleProps) {
  const tabs: { report: Report; href: string; label: string }[] = [
    { report: "manufacturing", href: basePath, label: "Manufacturing" },
    { report: "services", href: `${basePath}/services`, label: "Services" },
  ];
  return (
    <div className="mb-6 inline-flex border border-paper-edge bg-paper">
      {tabs.map((t) => {
        const isActive = active === t.report;
        return (
          <Link
            key={t.report}
            href={t.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex flex-col px-5 py-2.5 font-sans text-[11px] uppercase tracking-[0.08em] transition-colors",
              isActive
                ? "bg-oxblood text-paper"
                : "text-ink-400 hover:bg-paper-2 hover:text-ink-700",
            )}
          >
            <span className="font-semibold">{t.label}</span>
            <span
              className={cn(
                "mt-0.5 text-[10px] tracking-normal",
                isActive ? "text-paper/70" : "text-ink-400",
              )}
            >
              {subs[t.report]}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
