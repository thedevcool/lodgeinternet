"use client";

import { useState } from "react";
import { CircleHelp, KeyRound, MessageSquareText, RotateCcw } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import ThemeToggle from "@/components/client/ThemeToggle";
import { TOUR_EVENT } from "@/components/operations/GuideTour";
import Tile from "@/components/operations/Tile";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/more: the quieter things. The Wi-Fi password (view only), the
 * operator's reports to the owner, the guide, the welcome tour again,
 * appearance, and signing out.
 *
 * Signing out here ends every session the operator has, on every phone
 * (POST /api/operations/logout), as the admins' sign-out does.
 */
export default function MorePage() {
  const operator = useOperatorStore((s) => s.operator);
  const logout = useOperatorStore((s) => s.logout);
  const actions = useOperatorStore((s) => s.actions);
  const [leaving, setLeaving] = useState(false);
  if (!operator) return null;

  const initials = (operator.name || operator.username)
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <Container className="space-y-6 pb-8">
      <PageHeader title="More" className="pb-0" />

      <div className="flex items-center gap-3.5 rounded-card bg-surface p-4 shadow-card">
        <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[17px] font-bold text-accent-ink">
          {initials}
        </span>
        <div className="min-w-0">
          <p className="ui-headline truncate text-ink">{operator.name || operator.username}</p>
          <p className="ui-subhead truncate text-ink-2">
            {operator.username} · {operator.hostels.map((hostel) => hostel.name).join(", ")}
          </p>
        </div>
      </div>

      <GroupedList>
        <ListRow href="/operations/wifi" leading={<Tile className="bg-accent"><KeyRound /></Tile>} title={actions.includes("ssid") || actions.includes("wan") ? "Wi-Fi and internet" : "Wi-Fi password"} />
        <ListRow href="/operations/reports" leading={<Tile className="bg-emerald-600"><MessageSquareText /></Tile>} title="My reports" />
      </GroupedList>

      <GroupedList>
        <ListRow href="/operations/guide" leading={<Tile className="bg-amber-600"><CircleHelp /></Tile>} title="Guide" />
        <ListRow
          onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))}
          leading={<Tile className="bg-slate-500"><RotateCcw /></Tile>}
          title="Show the welcome tour again"
        />
      </GroupedList>

      <section className="space-y-2">
        <h2 className="ui-footnote px-4 font-medium uppercase tracking-[0.04em] text-ink-2">Appearance</h2>
        <ThemeToggle withLabels className="w-full" />
      </section>

      <div className="space-y-2">
        <Button
          variant="gray"
          full
          loading={leaving}
          className="text-danger-ink"
          onClick={async () => {
            setLeaving(true);
            await logout();
          }}
        >
          Sign out
        </Button>
        <p className="ui-footnote px-4 text-ink-2">Signing out here signs you out on every phone you&apos;ve used.</p>
      </div>
    </Container>
  );
}

