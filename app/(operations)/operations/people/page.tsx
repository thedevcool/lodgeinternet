"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CircleHelp, Users } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import Sheet from "@/components/ui/Sheet";
import SearchField from "@/components/ui/SearchField";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/ui/States";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/Toast";
import ConfirmSheet from "@/components/operations/ConfirmSheet";
import HostelSwitcher, { hostelsWith, shownHostelId } from "@/components/operations/HostelSwitcher";
import { opsPost, type BlockedPerson, type Person } from "@/lib/operations/api";
import { bytesWords, dayWords, durationWords, macTail } from "@/lib/operations/format";
import { useHostelData } from "@/lib/operations/useHostelData";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/people: the phones and laptops online at the hostel now, and
 * the ones blocked there (GET .../people and .../people/blocked), shown where
 * the `clients` switch is on for the hostel's controller.
 *
 * The search box narrows the list on this phone, by the device's name or the
 * last characters of its address (what the customer can read off their
 * phone's Wi-Fi settings). Tapping someone opens their sheet: which access
 * point they're on, signal, how long and how much, then Reconnect and Block.
 * Both go through the confirm sheet. A blocked device is unblocked from the
 * Blocked list; that lets someone back on, so it needs no confirm.
 *
 * Only the end of an address is ever shown (`macTail`): enough to tell two
 * "Galaxy A15"s apart, and no more.
 */
type Online = { people: Person[] };
type Blocked = { blocked: BlockedPerson[] };

const SIGNAL_WORDS = { strong: "Strong", fair: "Fair", weak: "Weak" } as const;

function matches(name: string, mac: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const compactMac = mac.replace(/[-:]/g, "").toLowerCase();
  return name.toLowerCase().includes(q) || compactMac.endsWith(q.replace(/[-:·\s]/g, ""));
}

export default function PeoplePage() {
  const operator = useOperatorStore((s) => s.operator);
  const hostelId = useOperatorStore((s) => s.hostelId);
  const hostels = hostelsWith(operator?.hostels ?? [], "clients");
  const shownId = shownHostelId(hostelId, hostels, false);
  const hostel = hostels.find((h) => h.id === shownId);
  const base = hostel ? `/api/operations/hostels/${encodeURIComponent(hostel.id)}/people` : null;
  const online = useHostelData<Online>(base);
  const blocked = useHostelData<Blocked>(base ? `${base}/blocked` : null);
  const [view, setView] = useState<"online" | "blocked">("online");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Person | null>(null);
  const [unblocking, setUnblocking] = useState<BlockedPerson | null>(null);

  if (!operator) return null;

  const people = (online.data?.people ?? []).filter((p) => matches(p.name, p.mac, query));
  const blockedRows = (blocked.data?.blocked ?? []).filter((p) => matches(p.name, p.mac, query));
  const current = view === "online" ? online : blocked;
  const reloadBoth = () => {
    void online.reload();
    void blocked.reload();
  };

  return (
    <Container className="space-y-4 pb-8">
      <PageHeader
        title="People"
        className="pb-0"
        aside={
          <Link
            href="/operations/guide/one-person"
            aria-label="Help with people"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink-2 shadow-card"
          >
            <CircleHelp className="h-5 w-5" />
          </Link>
        }
      />
      <HostelSwitcher allowAll={false} needs="clients" />

      {!hostel ? (
        <EmptyState icon={<Users />} title="Nothing to show" message="None of your hostels has people you can see here." />
      ) : (
        <>
          <SearchField value={query} onChange={setQuery} placeholder="Phone name, or the end of its address" />
          <SegmentedControl
            ariaLabel="Show"
            value={view}
            onSelect={(value) => setView(value as "online" | "blocked")}
            segments={[
              { value: "online", label: online.data ? `Online now · ${online.data.people.length}` : "Online now" },
              { value: "blocked", label: blocked.data ? `Blocked · ${blocked.data.blocked.length}` : "Blocked" },
            ]}
          />

          {current.loading && !current.data ? (
            <ListSkeleton rows={6} />
          ) : current.error && !current.data ? (
            <ErrorState title="Couldn't load this list" message={current.error} onRetry={() => void current.reload()} />
          ) : view === "online" ? (
            people.length === 0 ? (
              <EmptyState
                icon={<Users />}
                title={query ? "No one matches that" : "No one is online"}
                message={query ? "Check the name with them, or try the last characters of the address." : `Nobody is on the Wi-Fi at ${hostel.name} right now.`}
              />
            ) : (
              <GroupedList>
                {people.map((person) => (
                  <ListRow
                    key={person.mac}
                    onClick={() => setOpen(person)}
                    title={person.name}
                    subtitle={[person.accessPoint, person.onForSeconds !== null && `on for ${durationWords(person.onForSeconds)}`]
                      .filter(Boolean)
                      .join(" · ")}
                    trailing={bytesWords(person.usedBytes)}
                  />
                ))}
              </GroupedList>
            )
          ) : blockedRows.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title={query ? "No one matches that" : "Nobody is blocked"}
              message={query ? undefined : `No device is blocked at ${hostel.name}.`}
            />
          ) : (
            <GroupedList footer="Unblocking lets the device join this hostel's Wi-Fi again.">
              {blockedRows.map((person) => (
                <ListRow
                  key={person.mac}
                  onClick={() => setUnblocking(person)}
                  title={person.name}
                  subtitle={[macTail(person.mac), person.lastSeen && `last seen ${dayWords(person.lastSeen)}`].filter(Boolean).join(" · ")}
                  trailing="Unblock"
                  chevron={false}
                />
              ))}
            </GroupedList>
          )}

          <PersonSheet person={open} hostelName={hostel.name} base={base ?? ""} onClose={() => setOpen(null)} onDone={reloadBoth} />
          <ConfirmSheet
            open={unblocking !== null}
            title={`Unblock ${unblocking?.name ?? ""}?`}
            confirmLabel="Unblock"
            onClose={() => setUnblocking(null)}
            onConfirm={async () => {
              if (!unblocking) return;
              await opsPost(`${base}/${encodeURIComponent(unblocking.mac)}/unblock`);
              setUnblocking(null);
              reloadBoth();
            }}
          >
            <p>It can join {hostel.name}&apos;s Wi-Fi again straight away.</p>
          </ConfirmSheet>
        </>
      )}
    </Container>
  );
}

function PersonSheet({
  person,
  hostelName,
  base,
  onClose,
  onDone,
}: {
  person: Person | null;
  hostelName: string;
  base: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { addToast } = useToast();
  const [confirm, setConfirm] = useState<"reconnect" | "block" | null>(null);
  // Kept while the sheet animates closed, so its words don't vanish mid-slide.
  const [shown, setShown] = useState<Person | null>(person);
  useEffect(() => {
    if (person) setShown(person);
  }, [person]);

  if (!shown) return null;
  const path = `${base}/${encodeURIComponent(shown.mac)}`;
  const facts = [
    ...(shown.accessPoint ? [{ label: "Connected to", value: shown.accessPoint }] : []),
    ...(shown.signal ? [{ label: "Signal", value: SIGNAL_WORDS[shown.signal] }] : []),
    ...(shown.onForSeconds !== null ? [{ label: "On for", value: durationWords(shown.onForSeconds) }] : []),
    { label: "Used since joining", value: bytesWords(shown.usedBytes) },
    { label: "Address ends", value: macTail(shown.mac) },
  ];

  return (
    <>
      <Sheet open={person !== null} onClose={onClose} title={shown.name} history>
        <p className="ui-subhead -mt-1 text-ink-2">{hostelName} · online now</p>
        <dl className="mt-4 overflow-hidden rounded-card bg-surface shadow-card">
          {facts.map((fact, index) => (
            <div key={fact.label} className={cx("flex justify-between gap-4 px-4 py-3 text-[15px]", index > 0 && "border-t border-hairline")}>
              <dt className="text-ink-2">{fact.label}</dt>
              <dd className="text-right font-semibold text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {shown.signal === "weak" && (
          <p className="ui-subhead mt-3 text-ink-2">
            Weak signal usually means they are far from the access point. Ask them to move closer before you reconnect.
          </p>
        )}
        <div className="mt-5 space-y-2.5">
          {shown.wireless && (
            <Button full variant="tinted" onClick={() => setConfirm("reconnect")}>
              Reconnect this device
            </Button>
          )}
          <Button full variant="gray" className="text-danger-ink" onClick={() => setConfirm("block")}>
            Block this device…
          </Button>
        </div>
        <p className="ui-footnote mt-3 px-1 text-ink-2">
          Reconnect drops the device for a few seconds and lets it join again. Block keeps it off this hostel&apos;s Wi-Fi until
          someone unblocks it under People › Blocked.
        </p>
      </Sheet>

      <ConfirmSheet
        open={confirm === "reconnect"}
        title={`Reconnect ${shown.name}?`}
        confirmLabel="Reconnect"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          await opsPost(`${path}/reconnect`, { confirm: true });
          setConfirm(null);
          onClose();
          addToast({ type: "success", title: "Reconnecting. It should be back in a few seconds." });
          onDone();
        }}
      >
        <p>It drops off the Wi-Fi for a few seconds and joins again by itself. Their code and data are not affected.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirm === "block"}
        title={`Block ${shown.name}?`}
        confirmLabel={`Block ${shown.name}`}
        destructive
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          await opsPost(`${path}/block`, { confirm: true });
          setConfirm(null);
          onClose();
          addToast({ type: "success", title: `${shown.name} is blocked.` });
          onDone();
        }}
      >
        <p>It goes off {hostelName}&apos;s Wi-Fi now and can&apos;t join again until someone unblocks it.</p>
      </ConfirmSheet>
    </>
  );
}
