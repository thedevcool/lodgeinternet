"use client";

/**
 * Home's overview: one card per controller the operator covers, with the
 * `devices` switch on (GET /api/operations/overview). Approved design: the
 * "Home overview" row of the Operations designs canvas (2026-12-06).
 *
 * - The big ring has a segment per device: access points, a gap, then the
 *   router and switches in grey. An offline one is orange and thicker, and
 *   gets its own line under the ring that opens its sheet on Devices: up to
 *   three, then one "more offline" line that opens Devices.
 * - Beside it: access points on, router and switches on, people on Wi-Fi.
 * - Underneath, a small ring per access point, up to eight (offline first,
 *   then busiest): the number is the people on it, and the ring fills with
 *   how busy it is next to the busiest one. "All N devices" opens the rest.
 *   One controller can have 51 devices: a line or tile for each buried the
 *   card (owner's call, 2026-12-06).
 *
 * Two or more controllers sit side by side and are swiped. A controller that
 * is down shows a dashed grey ring and no figures: never old numbers as if
 * they were live. The arithmetic is in lib/operations/overview.ts.
 *
 * The router and switches are grey, not the design's pale blue: pale blue on
 * the dark card was too faint to see (under 3:1). The ring is 128 px on
 * phones under 380 px wide, so the figures beside it don't wrap three times.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/States";
import { cx } from "@/components/ui/cx";
import type { NetworkDevice, OverviewController } from "@/lib/operations/api";
import { sinceStamp, sinceWords } from "@/lib/operations/format";
import { homeTiles, offlineLines, overviewCounts, overviewTitle, ringSegments } from "@/lib/operations/overview";
import { useOperatorStore } from "@/store/operatorStore";

const SIZE = 148;
const RADIUS = 60;
const STROKE = 16;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const KIND_WORDS: Record<NetworkDevice["kind"], string> = {
  access_point: "access point",
  router: "router",
  switch: "switch",
  other: "device",
};

// ── The section ──────────────────────────────────────────────────────────────

export function OverviewCards({
  entries,
  onRetry,
}: {
  entries: OverviewController[];
  onRetry: () => void;
}) {
  const [shown, setShown] = useState(0);
  if (entries.length === 1) return <OverviewCard entry={entries[0]} onRetry={onRetry} />;

  return (
    <div className="space-y-2.5">
      <div
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(event) => {
          const box = event.currentTarget;
          setShown(Math.round(box.scrollLeft / (box.clientWidth + 12)));
        }}
      >
        {entries.map((entry) => (
          <div key={entry.id} className="w-full shrink-0 snap-center">
            <OverviewCard entry={entry} onRetry={onRetry} />
          </div>
        ))}
      </div>
      <div aria-hidden className="flex justify-center gap-1.5">
        {entries.map((entry, index) => (
          <span key={entry.id} className={index === shown ? "h-[7px] w-[18px] rounded-full bg-ink" : "h-[7px] w-[7px] rounded-full bg-ink/15"} />
        ))}
      </div>
    </div>
  );
}

export function OverviewSkeleton() {
  return (
    <div role="status" aria-busy aria-label="Loading the overview" className="space-y-3.5 rounded-card bg-surface p-4 shadow-card">
      <Skeleton className="h-5 w-28" />
      <div className="flex items-center gap-4">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-32 w-32 min-[380px]:h-[148px] min-[380px]:w-[148px] shrink-0" aria-hidden>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-ink/10" />
        </svg>
        <div className="flex-1 space-y-3.5">
          <Skeleton className="h-3.5 w-[90%]" />
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3.5 w-3/5" />
        </div>
      </div>
    </div>
  );
}

// ── One controller ───────────────────────────────────────────────────────────

function OverviewCard({ entry, onRetry }: { entry: OverviewController; onRetry: () => void }) {
  const router = useRouter();
  const setHostel = useOperatorStore((s) => s.setHostel);
  const setPendingDevice = useOperatorStore((s) => s.setPendingDevice);
  const title = overviewTitle(entry);

  // The Devices tab shows one hostel at a time: any hostel on this controller
  // shows the same devices.
  const openDevices = (mac: string | null) => {
    setHostel(entry.hostels[0].id);
    setPendingDevice(mac);
    router.push("/operations/devices");
  };

  return (
    <article
      aria-label={title}
      className={cx("space-y-3.5 rounded-card bg-surface p-4 shadow-card", entry.state === "down" && "ring-2 ring-danger/40")}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="ui-headline min-w-0 text-ink">{title}</h3>
        <StatePill entry={entry} />
      </div>

      {entry.state === "down" ? (
        <Unreachable
          big="Can't reach"
          small="the controller"
          message="Its devices can't be seen while it's down. The owner has been told. This fills in again by itself when it's back."
          action={
            <Link
              href="/operations/guide/no-wifi-anywhere"
              className="ui-subhead inline-flex min-h-[44px] items-center gap-1 font-semibold text-accent-ink"
            >
              What to check, step by step <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
            </Link>
          }
        />
      ) : !entry.devices ? (
        <Unreachable
          big="No answer"
          small="just now"
          message="The controller didn't send its devices this time. It usually answers on the next try."
          action={
            <button
              type="button"
              onClick={onRetry}
              className="ui-subhead inline-flex min-h-[44px] items-center font-semibold text-accent-ink"
            >
              Try again
            </button>
          }
        />
      ) : entry.devices.length === 0 ? (
        <p className="ui-subhead text-ink-2">The controller doesn&apos;t list any devices here yet.</p>
      ) : (
        <Devices devices={entry.devices} title={title} onOpen={openDevices} />
      )}
    </article>
  );
}

function StatePill({ entry }: { entry: OverviewController }) {
  const words =
    entry.state === "down"
      ? `Down for ${sinceWords(entry.since) || "a moment"}`
      : entry.state === "up"
        ? entry.since
          ? `Online since ${sinceStamp(entry.since)}`
          : "Online"
        : "Not checked yet";
  const tone =
    entry.state === "down"
      ? "bg-danger/10 text-danger-ink"
      : entry.state === "up"
        ? "bg-success/10 text-success-ink"
        : "bg-ink/5 text-ink-2";
  return <span className={cx("ui-footnote shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 font-semibold", tone)}>{words}</span>;
}

function Devices({
  devices,
  title,
  onOpen,
}: {
  devices: NetworkDevice[];
  title: string;
  onOpen: (mac: string | null) => void;
}) {
  const counts = overviewCounts(devices);
  const offline = offlineLines(devices);
  const offlineCount = offline.shown.length + offline.more;
  const { tiles, more: tilesLeft } = homeTiles(devices);

  return (
    <>
      <div className="flex items-center gap-4">
        {/* The words seen in the middle are part of the button's name (a screen
            reader's label must contain what's on screen), with the rest hidden. */}
        <button type="button" onClick={() => onOpen(null)} className="relative h-32 w-32 min-[380px]:h-[148px] min-[380px]:w-[148px] shrink-0 rounded-full">
          <Ring devices={devices} />
          <span className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="sr-only">Devices online at {title}: </span>
            <span className="text-[22px] font-bold leading-[26px] tracking-[-0.4px] text-ink min-[380px]:text-[26px] min-[380px]:leading-[30px]">
              {counts.online} of {counts.total}
            </span>{" "}
            <span className={cx("ui-caption font-semibold", offlineCount ? "text-warning-ink" : "text-ink-2")}>
              {offlineCount ? `${offlineCount} offline` : "devices on"}
            </span>
            <span className="sr-only">. Open Devices.</span>
          </span>
        </button>
        <dl className="min-w-0 flex-1 space-y-3">
          {counts.aps.total > 0 && (
            <Figure swatch="bg-accent" label="Access points" value={`${counts.aps.online} of ${counts.aps.total}`} warn={counts.aps.online < counts.aps.total} />
          )}
          {counts.core.total > 0 && (
            <Figure swatch="bg-ink-3" label="Router and switches" value={`${counts.core.online} of ${counts.core.total}`} warn={counts.core.online < counts.core.total} />
          )}
          <Figure swatch="bg-transparent" label="People on Wi-Fi" value={String(counts.onWifi)} />
        </dl>
      </div>

      {offline.shown.map((device) => (
        <button
          key={device.mac}
          type="button"
          onClick={() => onOpen(device.mac)}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-[14px] bg-warning/10 px-3 py-2.5 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold text-ink">
              {device.name} {KIND_WORDS[device.kind]}
            </span>
            <span className="ui-footnote block text-warning-ink">
              {device.offlineSince ? `Offline for ${sinceWords(device.offlineSince)}` : "Offline"}
            </span>
          </span>
          <span className="ui-subhead flex items-center gap-0.5 font-semibold text-accent-ink">
            Open <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </button>
      ))}
      {offline.more > 0 && (
        <button
          type="button"
          onClick={() => onOpen(null)}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-[14px] bg-warning/10 px-3 py-2.5 text-left"
        >
          <span className="min-w-0 flex-1 text-[15px] font-semibold text-ink">{offline.more} more offline</span>
          <span className="ui-subhead flex items-center gap-0.5 font-semibold text-accent-ink">
            See all <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
          </span>
        </button>
      )}

      {tiles.length > 0 && (
        <div className="space-y-1.5 border-t border-hairline pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="ui-footnote font-semibold text-ink-2">
              {tilesLeft ? `${tiles.length} of ${counts.aps.total} access points` : "Access points"} · people on each
            </h4>
            <button type="button" onClick={() => onOpen(null)} className="ui-footnote min-h-[44px] shrink-0 font-semibold text-accent-ink">
              All {counts.total} devices
            </button>
          </div>
          <ul className="grid grid-cols-4 gap-x-1.5 gap-y-1">
            {tiles.map((tile) => (
              <li key={tile.device.mac}>
                <button
                  type="button"
                  onClick={() => onOpen(tile.device.mac)}
                  className="flex min-h-[76px] w-full flex-col items-center justify-center gap-1 rounded-[14px]"
                >
                  <MiniRing online={tile.device.online} share={tile.share} label={tile.device.online ? String(tile.people) : "Off"} />
                  <span className="sr-only">
                    {tile.device.online ? `${tile.people === 1 ? "1 person" : `${tile.people} people`} on ` : "Offline: "}
                  </span>
                  <span className="ui-caption block max-w-full truncate text-ink-2">{tile.device.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Figure({ swatch, label, value, warn = false }: { swatch: string; label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden className={cx("h-2.5 w-2.5 shrink-0 rounded-[3px]", swatch)} />
      <dt className="ui-footnote min-w-0 flex-1 text-ink-2">{label}</dt>
      <dd className={cx("text-[15px] font-bold", warn ? "text-warning-ink" : "text-ink")}>{value}</dd>
    </div>
  );
}

function Unreachable({ big, small, message, action }: { big: string; small: string; message: string; action: ReactNode }) {
  return (
    <>
      <div className="flex items-center gap-4">
        <span className="relative block h-32 w-32 min-[380px]:h-[148px] min-[380px]:w-[148px] shrink-0">
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full" aria-hidden>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} strokeDasharray="6 5" className="stroke-ink/15" />
          </svg>
          <span className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[15px] font-bold text-danger-ink">{big}</span>
            <span className="ui-caption text-ink-2">{small}</span>
          </span>
        </span>
        <p className="ui-subhead min-w-0 flex-1 text-ink-2">{message}</p>
      </div>
      {action}
    </>
  );
}

// ── The rings ────────────────────────────────────────────────────────────────

function Ring({ devices }: { devices: NetworkDevice[] }) {
  const middle = SIZE / 2;
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full -rotate-90" aria-hidden>
      {ringSegments(devices, CIRCUMFERENCE).map(({ device, start, length }) => (
        <circle
          key={device.mac}
          cx={middle}
          cy={middle}
          r={RADIUS}
          fill="none"
          // Offline is thicker as well as orange, so it doesn't rest on colour alone.
          strokeWidth={device.online ? STROKE : STROKE + 6}
          strokeDasharray={`${length} ${CIRCUMFERENCE}`}
          strokeDashoffset={-start}
          className={!device.online ? "stroke-warning" : device.kind === "access_point" ? "stroke-accent" : "stroke-ink-3"}
        />
      ))}
    </svg>
  );
}

function MiniRing({ online, share, label }: { online: boolean; share: number; label: string }) {
  const size = 44;
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative block h-11 w-11">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" aria-hidden>
        {online ? (
          <>
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={4.5} className="stroke-ink/10" />
            {share > 0 && (
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeDasharray={`${circumference * share} ${circumference}`}
                className="stroke-accent"
              />
            )}
          </>
        ) : (
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={4.5} strokeDasharray="4 3.2" className="stroke-warning" />
        )}
      </svg>
      <span aria-hidden className={cx("absolute inset-0 flex items-center justify-center text-[13px] font-bold", online ? "text-ink" : "text-warning-ink")}>
        {label}
      </span>
    </span>
  );
}
