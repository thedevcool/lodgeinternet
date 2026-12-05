"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { cx } from "@/components/ui/cx";
import { ListSkeleton } from "@/components/ui/States";
import ConfirmSheet from "@/components/operations/ConfirmSheet";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import { useToast } from "@/components/Toast";
import HostelSwitcher, { shownHostelId } from "@/components/operations/HostelSwitcher";
import { OpsError, opsJson, opsPost, type InternetLine, type NetworkAnswer, type WifiNetwork } from "@/lib/operations/api";
import { useHostelData } from "@/lib/operations/useHostelData";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/wifi: a hostel's Wi-Fi password, VIEW ONLY
 * (GET /api/operations/hostels/{id}/wifi-password).
 *
 * The owner's rule (2026-12-05): operators can see it, never change it. There
 * is no route anywhere that lets them change it, and nothing on this page
 * pretends there is. The password is fetched only when "Show" is tapped, and
 * each reveal is written to the log the owner reads, so it's hidden again
 * when the page or the hostel changes.
 *
 * Below the password, where the hostel's controller has the switch on: its
 * Wi-Fi networks, each with an on/off switch (`ssid`), and the internet line
 * (`wan`), from GET /api/operations/hostels/{id}/network. Turning a network
 * off goes through the confirm sheet, since everyone on it loses Wi-Fi;
 * turning one back on doesn't need it. The page is called "Wi-Fi and
 * internet" when either is there, and "Wi-Fi password" when only that is.
 */
type Reveal = { kind: "hidden" } | { kind: "loading" } | { kind: "shown"; password: string } | { kind: "error"; message: string };

export default function WifiPage() {
  const operator = useOperatorStore((s) => s.operator);
  const hostelId = useOperatorStore((s) => s.hostelId);
  const { addToast } = useToast();
  const [reveal, setReveal] = useState<Reveal>({ kind: "hidden" });

  const hostels = operator?.hostels ?? [];
  const shownId = shownHostelId(hostelId, hostels, false);
  const hostel = hostels.find((h) => h.id === shownId);
  const hasNetwork = Boolean(hostel && (hostel.actions.includes("ssid") || hostel.actions.includes("wan")));

  // Another hostel picked: its password stays hidden until asked for.
  useEffect(() => setReveal({ kind: "hidden" }), [shownId]);

  const show = async () => {
    if (!hostel) return;
    setReveal({ kind: "loading" });
    try {
      const answer = await opsJson<{ password: string }>(`/api/operations/hostels/${encodeURIComponent(hostel.id)}/wifi-password`);
      setReveal({ kind: "shown", password: answer.password });
    } catch (err) {
      if (err instanceof OpsError && err.status === 401) return;
      setReveal({ kind: "error", message: err instanceof OpsError ? err.message : "Something went wrong. Try again." });
    }
  };

  const copy = async (password: string) => {
    try {
      await navigator.clipboard.writeText(password);
      addToast({ type: "success", title: "Password copied" });
    } catch {
      addToast({ type: "error", title: "Couldn't copy it. Press on the password to select it instead." });
    }
  };

  if (!hostel) return null;

  return (
    <Container className="space-y-5 pb-8">
      <PageHeader
        title={hasNetwork ? "Wi-Fi and internet" : "Wi-Fi password"}
        back={{ href: "/operations/more", label: "More" }}
        className="pb-0"
      />
      <HostelSwitcher allowAll={false} />

      <section aria-labelledby="password-heading" className="space-y-3 rounded-card bg-surface p-5 shadow-card">
        <h2 id="password-heading" className="ui-footnote font-medium uppercase tracking-[0.04em] text-ink-2">
          {hostel.name}
        </h2>
        {/* The password has the whole line, and the buttons sit under it: beside
            them at 360 px it broke mid-word ("unity-wifi-202 / 6"), which is
            easy to read out wrong to a customer. */}
        <p className="text-[22px] font-semibold text-ink [overflow-wrap:anywhere]" aria-live="polite">
          {reveal.kind === "shown" ? reveal.password || "No password is set" : "••••••••••"}
        </p>
        <div className="flex items-center gap-2.5">
          {reveal.kind === "shown" ? (
            <>
              {reveal.password && (
                <Button variant="gray" size="sm" aria-label="Copy the Wi-Fi password" onClick={() => void copy(reveal.password)}>
                  <Copy className="h-4 w-4" />
                  Copy
                </Button>
              )}
              <Button variant="gray" size="sm" onClick={() => setReveal({ kind: "hidden" })}>
                Hide
              </Button>
            </>
          ) : (
            <Button variant="tinted" size="sm" loading={reveal.kind === "loading"} onClick={() => void show()}>
              Show
            </Button>
          )}
        </div>
        <p className="ui-footnote text-ink-2">
          This is the password customers are given. Only the owner can change it. Each time you show it, it&apos;s noted in the log.
        </p>
      </section>

      {reveal.kind === "error" && <InlineAlert>{reveal.message}</InlineAlert>}

      {hasNetwork && <NetworkSections hostelId={hostel.id} hostelName={hostel.name} />}
    </Container>
  );
}

// ── Networks and the internet line ───────────────────────────────────────────

function NetworkSections({ hostelId, hostelName }: { hostelId: string; hostelName: string }) {
  const base = `/api/operations/hostels/${encodeURIComponent(hostelId)}`;
  const { data, error, loading, reload } = useHostelData<NetworkAnswer>(`${base}/network`);
  const [turningOff, setTurningOff] = useState<WifiNetwork | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  if (loading && !data) return <ListSkeleton rows={3} />;
  if (error && !data) {
    return (
      <InlineAlert title="Couldn't load the networks">
        {error}{" "}
        <button type="button" onClick={() => void reload()} className="inline-flex min-h-[44px] items-center font-semibold underline">
          Try again
        </button>
      </InlineAlert>
    );
  }
  if (!data) return null;

  const turnOn = async (network: WifiNetwork) => {
    setSwitching(network.id);
    setSwitchError(null);
    try {
      await opsPost(`${base}/networks/${encodeURIComponent(network.id)}`, { enabled: true });
      await reload();
    } catch (err) {
      if (!(err instanceof OpsError && err.status === 401)) {
        setSwitchError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
      }
    } finally {
      setSwitching(null);
    }
  };

  return (
    <>
      {data.networks && (
        <section aria-labelledby="networks-heading" className="space-y-2">
          <h2 id="networks-heading" className="ui-footnote px-4 font-medium uppercase tracking-[0.04em] text-ink-2">
            Networks
          </h2>
          {data.networks.length === 0 ? (
            <p className="ui-subhead rounded-card bg-surface p-4 text-ink-2 shadow-card">The controller doesn&apos;t list any Wi-Fi networks here.</p>
          ) : (
            <ul className="overflow-hidden rounded-card bg-surface shadow-card">
              {data.networks.map((network, index) => (
                <li key={network.id} className={cx("flex min-h-[64px] items-center gap-3 px-4 py-2", index > 0 && "border-t border-hairline")}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[16px] font-semibold text-ink">{network.name}</p>
                    <p className="ui-footnote text-ink-2">{network.enabled ? "On" : "Off"}{network.guest ? " · guest network" : ""}</p>
                  </div>
                  <Toggle
                    on={network.enabled}
                    busy={switching === network.id}
                    label={`${network.name} is ${network.enabled ? "on" : "off"}`}
                    onChange={() => (network.enabled ? setTurningOff(network) : void turnOn(network))}
                  />
                </li>
              ))}
            </ul>
          )}
          {switchError && <InlineAlert>{switchError}</InlineAlert>}
        </section>
      )}

      {data.internet !== undefined && <InternetSection internet={data.internet} />}

      <ConfirmSheet
        open={turningOff !== null}
        title={`Turn off ${turningOff?.name ?? ""}?`}
        confirmLabel={`Turn off ${turningOff?.name ?? ""}`}
        destructive
        onClose={() => setTurningOff(null)}
        onConfirm={async () => {
          if (!turningOff) return;
          await opsPost(`${base}/networks/${encodeURIComponent(turningOff.id)}`, { enabled: false, confirm: true });
          setTurningOff(null);
          await reload();
        }}
      >
        <p>Everyone on {turningOff?.name} at {hostelName} loses Wi-Fi until it&apos;s turned back on. Their codes and data are not affected.</p>
      </ConfirmSheet>
    </>
  );
}

/** An iOS-style switch, 44 px tall to tap (F5). */
function Toggle({ on, busy, label, onChange }: { on: boolean; busy: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={onChange}
      className="flex h-11 w-[60px] shrink-0 items-center justify-center disabled:opacity-50"
    >
      <span className={cx("relative h-[31px] w-[51px] rounded-full transition-colors duration-200", on ? "bg-success" : "bg-ink/[0.16]")}>
        <span
          className={cx(
            "absolute top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_4px_rgb(0_0_0/0.2)] transition-transform duration-200",
            on ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

function speedWords(line: InternetLine): string {
  if (line.downMbps === null || line.upMbps === null) return "";
  return `${line.downMbps} Mbps down · ${line.upMbps} up`;
}

function InternetSection({ internet }: { internet: NetworkAnswer["internet"] }) {
  return (
    <section aria-labelledby="internet-heading" className="space-y-2">
      <h2 id="internet-heading" className="ui-footnote px-4 font-medium uppercase tracking-[0.04em] text-ink-2">
        Internet line
      </h2>
      {!internet ? (
        <p className="ui-subhead rounded-card bg-surface p-4 text-ink-2 shadow-card">This hostel&apos;s router isn&apos;t managed by the controller, so its line can&apos;t be seen here.</p>
      ) : !internet.routerOnline ? (
        <InlineAlert tone="warning">The router is offline, so the line can&apos;t be checked. Check the router has power.</InlineAlert>
      ) : (
        internet.lines.map((line) => (
          <dl key={line.name} className="overflow-hidden rounded-card bg-surface shadow-card">
            {[
              { label: internet.lines.length > 1 ? line.name : "Status", value: line.connected ? "Connected" : "Disconnected", tone: line.connected ? "text-success-ink" : "text-danger-ink" },
              ...(line.connected && speedWords(line) ? [{ label: "Right now", value: speedWords(line), tone: "text-ink" }] : []),
              ...(line.latencyMs !== null && line.connected ? [{ label: "Delay", value: `${line.latencyMs} ms`, tone: "text-ink" }] : []),
              ...(line.provider ? [{ label: "Provider", value: line.provider, tone: "text-ink" }] : []),
            ].map((fact, index) => (
              <div key={fact.label} className={cx("flex justify-between gap-4 px-4 py-3 text-[15px]", index > 0 && "border-t border-hairline")}>
                <dt className="text-ink-2">{fact.label}</dt>
                <dd className={cx("text-right font-semibold", fact.tone)}>{fact.value}</dd>
              </div>
            ))}
          </dl>
        ))
      )}
    </section>
  );
}
