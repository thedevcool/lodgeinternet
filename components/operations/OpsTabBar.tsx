"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, House, Router, Ticket, Users, type LucideIcon } from "lucide-react";
import { cx } from "@/components/ui/cx";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * The console's floating tab bar, in the customer pages' Liquid Glass style
 * (components/client/TabBar.tsx). One place per kind of job, so nothing is
 * piled onto one page.
 *
 * Devices and People take their places between Home and Codes when their
 * switch (`devices`, `clients`) is on at one of the operator's hostels. Until
 * then they are not shown at all, never as "coming soon" (P7).
 */
export type OpsTab = { key: string; href: string; label: string; icon: LucideIcon; needs?: string };

const ALL_TABS: OpsTab[] = [
  { key: "home", href: "/operations", label: "Home", icon: House },
  { key: "devices", href: "/operations/devices", label: "Devices", icon: Router, needs: "devices" },
  { key: "people", href: "/operations/people", label: "People", icon: Users, needs: "clients" },
  { key: "codes", href: "/operations/codes", label: "Codes", icon: Ticket },
  { key: "more", href: "/operations/more", label: "More", icon: Ellipsis },
];

/** The tabs for the switches that are on. */
export function opsTabs(actions: readonly string[]): OpsTab[] {
  return ALL_TABS.filter((tab) => !tab.needs || actions.includes(tab.needs));
}

/** Which tab a console URL belongs to. Wi-Fi, reports and the guide live under More. */
export function activeOpsTab(pathname: string): string {
  if (pathname.startsWith("/operations/codes")) return "codes";
  if (pathname.startsWith("/operations/devices")) return "devices";
  if (pathname.startsWith("/operations/people")) return "people";
  if (/^\/operations\/(more|wifi|reports|guide)/.test(pathname)) return "more";
  return "home";
}

export default function OpsTabBar() {
  const pathname = usePathname() ?? "/operations";
  const tabs = opsTabs(useOperatorStore((s) => s.actions));
  const current = activeOpsTab(pathname);
  const currentIndex = Math.max(0, tabs.findIndex((tab) => tab.key === current));

  return (
    <nav
      aria-label="Tabs"
      className="ui-glass fixed bottom-[calc(env(safe-area-inset-bottom)+10px)] left-1/2 z-40 flex w-[min(420px,calc(100%-24px))] -translate-x-1/2 rounded-full p-1.5"
    >
      {/* The selection pill glides between tabs. */}
      <span
        aria-hidden
        className="absolute bottom-1.5 left-1.5 top-1.5 rounded-full bg-ink/[0.08] transition-transform duration-500 ease-spring"
        style={{ width: `calc((100% - 12px) / ${tabs.length})`, transform: `translateX(${currentIndex * 100}%)` }}
      />
      {tabs.map(({ key, href, label, icon: Icon }) => {
        const active = key === current;
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "relative flex h-[52px] flex-1 flex-col items-center justify-center rounded-full transition-transform duration-300 ease-ios active:scale-90",
              active ? "text-accent-ink" : "text-ink-2",
            )}
          >
            <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.9} />
            <span className="mt-1 text-[10px] font-semibold leading-3 tracking-[0.01em]">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
