"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CircleHelp, Router } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import Sheet from "@/components/ui/Sheet";
import InlineAlert from "@/components/ui/InlineAlert";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/ui/States";
import { cx } from "@/components/ui/cx";
import { useToast } from "@/components/Toast";
import ConfirmSheet from "@/components/operations/ConfirmSheet";
import HostelSwitcher, { hostelsWith, shownHostelId } from "@/components/operations/HostelSwitcher";
import { OpsError, opsPost, type NetworkDevice } from "@/lib/operations/api";
import { sinceWords } from "@/lib/operations/format";
import { useHostelData } from "@/lib/operations/useHostelData";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/devices: the hostel's access points, router and switches
 * (GET /api/operations/hostels/{id}/devices), shown where the `devices`
 * switch is on for the hostel's controller.
 *
 * Offline devices come first, in their own group, because they are the ones
 * to act on. Tapping a device opens its sheet: what it is, how many people
 * are on it, "Find it" (blinks its light so someone on site can spot it) and
 * Restart. Restart goes through the confirm sheet, which says everyone on it
 * drops for about two minutes. An offline device can't be restarted from
 * here (the controller can't reach it), so the sheet says to check its power
 * instead of offering a button that would fail.
 *
 * A device tapped on Home's overview arrives as the store's `pendingDevice`
 * (never in the URL): its sheet opens once the list has loaded.
 */
type Devices = { devices: NetworkDevice[] };

const KIND_WORDS: Record<NetworkDevice["kind"], string> = {
  access_point: "Access point",
  router: "Router",
  switch: "Switch",
  other: "Device",
};

function peopleWords(count: number | null): string {
  if (count === null) return "";
  return count === 1 ? "1 person" : `${count} people`;
}

export default function DevicesPage() {
  const operator = useOperatorStore((s) => s.operator);
  const hostelId = useOperatorStore((s) => s.hostelId);
  const hostels = hostelsWith(operator?.hostels ?? [], "devices");
  const shownId = shownHostelId(hostelId, hostels, false);
  const hostel = hostels.find((h) => h.id === shownId);
  const { data, error, loading, reload } = useHostelData<Devices>(
    hostel ? `/api/operations/hostels/${encodeURIComponent(hostel.id)}/devices` : null,
  );
  const [open, setOpen] = useState<NetworkDevice | null>(null);
  const pendingDevice = useOperatorStore((s) => s.pendingDevice);
  const setPendingDevice = useOperatorStore((s) => s.setPendingDevice);

  useEffect(() => {
    if (!pendingDevice || !data) return;
    setPendingDevice(null);
    const found = data.devices.find((device) => device.mac === pendingDevice);
    if (found) setOpen(found);
  }, [pendingDevice, data, setPendingDevice]);

  if (!operator) return null;

  const devices = data?.devices ?? [];
  const offline = devices.filter((d) => !d.online);
  const accessPoints = devices.filter((d) => d.online && d.kind === "access_point");
  const others = devices.filter((d) => d.online && d.kind !== "access_point");

  return (
    <Container className="space-y-5 pb-8">
      <PageHeader
        title="Devices"
        className="pb-0"
        aside={
          <Link
            href="/operations/guide/access-point-offline"
            aria-label="Help with devices"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-ink-2 shadow-card"
          >
            <CircleHelp className="h-5 w-5" />
          </Link>
        }
      />
      <HostelSwitcher allowAll={false} needs="devices" />

      {!hostel ? (
        <EmptyState icon={<Router />} title="Nothing to show" message="None of your hostels has devices you can see here." />
      ) : loading && !data ? (
        <ListSkeleton rows={5} />
      ) : error && !data ? (
        <ErrorState title="Couldn't load the devices" message={error} onRetry={() => void reload()} />
      ) : devices.length === 0 ? (
        <EmptyState icon={<Router />} title="No devices yet" message={`The controller doesn't list any devices at ${hostel.name}.`} />
      ) : (
        <>
          {offline.length > 0 && (
            <GroupedList header="Offline">
              {offline.map((device) => (
                <ListRow
                  key={device.mac}
                  onClick={() => setOpen(device)}
                  leading={<Dot online={false} />}
                  title={device.name}
                  subtitle={device.offlineSince ? `Offline for ${sinceWords(device.offlineSince)}` : "Offline"}
                />
              ))}
            </GroupedList>
          )}
          {accessPoints.length > 0 && (
            <GroupedList header={`Access points · ${accessPoints.length} online`}>
              {accessPoints.map((device) => (
                <ListRow
                  key={device.mac}
                  onClick={() => setOpen(device)}
                  leading={<Dot online />}
                  title={device.name}
                  trailing={peopleWords(device.people)}
                />
              ))}
            </GroupedList>
          )}
          {others.length > 0 && (
            <GroupedList header="Router and switches">
              {others.map((device) => (
                <ListRow
                  key={device.mac}
                  onClick={() => setOpen(device)}
                  leading={<Dot online />}
                  title={device.name}
                  trailing={KIND_WORDS[device.kind]}
                />
              ))}
            </GroupedList>
          )}
        </>
      )}

      {hostel && (
        <DeviceSheet
          device={open}
          hostelId={hostel.id}
          hostelName={hostel.name}
          onClose={() => setOpen(null)}
          onRestarted={() => {
            setOpen(null);
            void reload();
          }}
        />
      )}
    </Container>
  );
}

function Dot({ online }: { online: boolean }) {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center" aria-label={online ? "Online" : "Offline"} role="img">
      <span className={cx("h-2.5 w-2.5 rounded-full", online ? "bg-success" : "bg-warning")} />
    </span>
  );
}

function DeviceSheet({
  device,
  hostelId,
  hostelName,
  onClose,
  onRestarted,
}: {
  device: NetworkDevice | null;
  hostelId: string;
  hostelName: string;
  onClose: () => void;
  onRestarted: () => void;
}) {
  const { addToast } = useToast();
  // People is only mentioned where it exists (P7).
  const canReconnect = useOperatorStore((s) => s.operator?.hostels.find((h) => h.id === hostelId)?.actions.includes("clients") ?? false);
  const [confirming, setConfirming] = useState(false);
  const [blinking, setBlinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Kept while the sheet animates closed, so its words don't vanish mid-slide.
  const [shown, setShown] = useState<NetworkDevice | null>(device);
  useEffect(() => {
    if (!device) return;
    setShown(device);
    setBlinking(false);
    setError(null);
  }, [device]);
  const base = shown ? `/api/operations/hostels/${encodeURIComponent(hostelId)}/devices/${encodeURIComponent(shown.mac)}` : "";

  const locate = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await opsPost(`${base}/locate`, { on });
      setBlinking(on);
    } catch (err) {
      if (!(err instanceof OpsError && err.status === 401)) {
        setError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    // Leaving the light blinking would confuse the next person on site.
    if (blinking) void locate(false);
    onClose();
  };

  if (!shown) return null;
  const facts = [
    { label: "Status", value: shown.online ? "Online" : shown.offlineSince ? `Offline for ${sinceWords(shown.offlineSince)}` : "Offline" },
    ...(shown.people !== null ? [{ label: "People on it", value: String(shown.people) }] : []),
    { label: "Type", value: KIND_WORDS[shown.kind] },
    ...(shown.model ? [{ label: "Model", value: shown.model }] : []),
  ];

  return (
    <>
      <Sheet open={device !== null} onClose={close} title={shown.name} history>
        <p className="ui-subhead -mt-1 text-ink-2">{hostelName}</p>
        <dl className="mt-4 overflow-hidden rounded-card bg-surface shadow-card">
          {facts.map((fact, index) => (
            <div key={fact.label} className={cx("flex justify-between gap-4 px-4 py-3 text-[15px]", index > 0 && "border-t border-hairline")}>
              <dt className="text-ink-2">{fact.label}</dt>
              <dd className="text-right font-semibold text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {error && <InlineAlert className="mt-4">{error}</InlineAlert>}

        {shown.online ? (
          <div className="mt-5 space-y-2.5">
            <Button full variant="tinted" loading={busy} onClick={() => void locate(!blinking)}>
              {blinking ? "Stop the light" : "Find it (blink its light)"}
            </Button>
            {blinking && <p className="ui-footnote px-1 text-ink-2">Its light is blinking. Tap Stop when you&apos;ve found it.</p>}
            <Button full variant="gray" className="text-danger-ink" onClick={() => setConfirming(true)}>
              Restart {shown.name}…
            </Button>
          </div>
        ) : (
          <p className="ui-subhead mt-5 text-ink-2">
            The controller can&apos;t reach it, so it can&apos;t be restarted from here. Check its power and its cable first. If
            it has power and stays offline for five minutes, write a report.
          </p>
        )}
      </Sheet>

      <ConfirmSheet
        open={confirming}
        title={`Restart ${shown.name}?`}
        confirmLabel={`Restart ${shown.name}`}
        onClose={() => setConfirming(false)}
        onConfirm={async () => {
          await opsPost(`${base}/restart`, { confirm: true });
          setConfirming(false);
          addToast({ type: "success", title: `Restarting ${shown.name}. Give it two minutes.` });
          onRestarted();
        }}
      >
        <p>
          {shown.people
            ? `The ${shown.people === 1 ? "person" : `${shown.people} people`} on it will lose Wi-Fi for about 2 minutes while it starts up again.`
            : "Anyone on it will lose Wi-Fi for about 2 minutes while it starts up again."}{" "}
          Their codes and data are not affected.
        </p>
        {canReconnect && <p>If only one person is having trouble, try reconnecting just their device from People instead.</p>}
      </ConfirmSheet>
    </>
  );
}
