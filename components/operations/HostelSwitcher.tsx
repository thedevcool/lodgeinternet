"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import Sheet from "@/components/ui/Sheet";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import { ALL_HOSTELS, useOperatorStore } from "@/store/operatorStore";

/**
 * The chip under a page title that says which hostel the console is showing:
 * "All my hostels" or one hostel's name. Tapping it opens a sheet to pick.
 * The pick is remembered on this phone (store/operatorStore.ts).
 *
 * `allowAll={false}` is for pages that are about one hostel at a time (the
 * Wi-Fi password): "All my hostels" isn't offered there, and the first
 * hostel stands in until one is picked.
 *
 * `needs` is for pages about one network switch (Devices needs `devices`):
 * only the hostels where it is on are offered (`hostelsWith`).
 *
 * Hidden when there is only one hostel to show: there is nothing to switch.
 */
export default function HostelSwitcher({ allowAll = true, needs }: { allowAll?: boolean; needs?: string }) {
  const operator = useOperatorStore((s) => s.operator);
  const hostelId = useOperatorStore((s) => s.hostelId);
  const setHostel = useOperatorStore((s) => s.setHostel);
  const [open, setOpen] = useState(false);

  const offered = operator ? hostelsWith(operator.hostels, needs) : [];
  if (offered.length <= 1) return null;

  const current = shownHostelId(hostelId, offered, allowAll);
  const label = current === ALL_HOSTELS ? "All my hostels" : offered.find((h) => h.id === current)?.name;
  const choices = [
    ...(allowAll ? [{ id: ALL_HOSTELS, name: "All my hostels" }] : []),
    ...offered.map((hostel) => ({ id: hostel.id, name: hostel.name })),
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Showing ${label}. Change hostel`}
        className="inline-flex h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-[15px] font-semibold text-ink shadow-card ring-1 ring-hairline"
      >
        {label}
        <ChevronDown className="h-4 w-4 text-ink-2" strokeWidth={2.4} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Show" history>
        <GroupedList>
          {choices.map((choice) => (
            <ListRow
              key={choice.id}
              title={choice.name}
              chevron={false}
              trailing={choice.id === current ? <Check className="h-5 w-5 text-accent-ink" strokeWidth={2.6} aria-label="Selected" /> : undefined}
              onClick={() => {
                setHostel(choice.id);
                setOpen(false);
              }}
            />
          ))}
        </GroupedList>
      </Sheet>
    </>
  );
}

/**
 * The hostel a page shows: the pick, or the first one offered where "all"
 * isn't offered or the pick isn't one of them (a hostel without the page's
 * switch, on a page that needs it).
 */
export function shownHostelId(hostelId: string, hostels: { id: string }[], allowAll: boolean): string {
  if (hostelId === ALL_HOSTELS && allowAll) return hostelId;
  if (hostels.some((hostel) => hostel.id === hostelId)) return hostelId;
  return hostels[0]?.id ?? ALL_HOSTELS;
}

/** The hostels where this switch is on; all of them when no switch is named. */
export function hostelsWith<T extends { actions?: string[] }>(hostels: T[], needs?: string): T[] {
  return needs ? hostels.filter((hostel) => (hostel.actions ?? []).includes(needs)) : hostels;
}
