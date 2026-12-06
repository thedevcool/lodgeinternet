"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, Panel } from "@/components/admin/ui";
import { adminOps } from "@/lib/operations/admin";

/**
 * /admin/operators/actions: which network actions operators may take, one
 * controller at a time. Superadmin only (backend/app/routers/admin_operators.py,
 * `network-actions`).
 *
 * Every switch starts off. The owner's call of 2026-12-05: turn one on for a
 * single controller, try it from the operator console on a phone, and turn it
 * on for the others once it works there. A switch that is off shows nothing
 * in the operators' console: no tab, no button, no guide step.
 *
 * Only controllers we can reach are listed: on-site (self-hosted) ones, and
 * online (Omada Cloud) ones with an entry in the backend's OMADA_CONTROLLERS.
 * An online controller offers Devices and People only (owner's call,
 * 2026-12-06). Each change is saved at once and written to the activity log.
 */
type Switch = "devices" | "clients" | "wan" | "ssid";

type ControllerSwitches = { id: string; name: string; hostels: string[]; supported: Switch[]; on: Switch[] };

type Answer = { success: true; controllers: ControllerSwitches[]; notAvailable: number };

/** What each switch lets an operator do, in the owner's words. */
const SWITCHES: { key: Switch; title: string; what: string }[] = [
  { key: "devices", title: "Devices", what: "See the access points, router and switches. Restart one, or blink its light to find it." },
  { key: "clients", title: "People", what: "See the phones and laptops online. Reconnect one, block it, or unblock it." },
  { key: "wan", title: "Internet line", what: "See whether the internet line is connected and how fast it is right now." },
  { key: "ssid", title: "Wi-Fi networks", what: "Turn the hostel's Wi-Fi networks on or off. The password can't be changed here." },
];

export default function NetworkActionsPage() {
  return (
    <ProtectedRoute requireSuperAdmin>
      <NetworkActions />
    </ProtectedRoute>
  );
}

function NetworkActions() {
  const [data, setData] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await adminOps<Answer>("/api/admin/operators/network-actions"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const replace = (controller: ControllerSwitches) =>
    setData((current) => current && { ...current, controllers: current.controllers.map((c) => (c.id === controller.id ? controller : c)) });

  return (
    <AdminPage
      eyebrow="OPERATORS"
      title="Network actions"
      subtitle="What operators can do on each controller"
      actions={
        <Link href="/admin/operators" className="glass-button">
          <ChevronLeft size={16} /> Operators
        </Link>
      }
    >
      <Panel>
        <p className="text-sm text-slate-600">
          Every switch starts off. Turn one on for one controller, try it yourself from the operator console on your phone, and
          turn it on for the others once it works. When a switch is off, operators don&apos;t see that part at all.
        </p>
      </Panel>

      {error && !data ? (
        <Panel>
          <EmptyState title="Couldn't load the controllers">
            <p>{error}</p>
            <button type="button" className="glass-button mt-3" onClick={() => void load()}>
              Try again
            </button>
          </EmptyState>
        </Panel>
      ) : !data ? (
        <div role="status" aria-busy aria-label="Loading" className="space-y-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="ui-skeleton h-64 rounded-[22px]" />
          ))}
        </div>
      ) : data.controllers.length === 0 ? (
        <Panel>
          <EmptyState title="No controller can take network actions yet">
            <p>None of the controllers has a working connection here yet. Check each one&apos;s connection on the Controllers page.</p>
          </EmptyState>
        </Panel>
      ) : (
        <>
          {data.controllers.map((controller) => (
            <ControllerPanel key={controller.id} controller={controller} onSaved={replace} />
          ))}
          {data.notAvailable > 0 && (
            <p className="px-1 text-sm text-slate-500">
              {data.notAvailable} controller{data.notAvailable === 1 ? " has" : "s have"} no working connection here, so{" "}
              {data.notAvailable === 1 ? "it isn't" : "they aren't"} listed.
            </p>
          )}
        </>
      )}
    </AdminPage>
  );
}

function ControllerPanel({ controller, onSaved }: { controller: ControllerSwitches; onSaved: (c: ControllerSwitches) => void }) {
  const [saving, setSaving] = useState<Switch | null>(null);
  const [error, setError] = useState<string | null>(null);
  // An online controller offers Devices and People only (backend omada_ops.SUPPORTED).
  const missing = SWITCHES.filter((s) => !controller.supported.includes(s.key));

  const flip = async (key: Switch) => {
    const on = controller.on.includes(key) ? controller.on.filter((k) => k !== key) : [...controller.on, key];
    setSaving(key);
    setError(null);
    try {
      const answer = await adminOps<{ controller: ControllerSwitches }>(
        `/api/admin/operators/network-actions/${encodeURIComponent(controller.id)}`,
        { method: "PATCH", body: JSON.stringify({ actions: on }) },
      );
      onSaved(answer.controller);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <Panel flush title={controller.name} eyebrow={controller.hostels.join(" · ") || "No hostels"}>
      <ul className="divide-y divide-slate-200/70">
        {SWITCHES.filter((s) => controller.supported.includes(s.key)).map((item) => {
          const on = controller.on.includes(item.key);
          return (
            <li key={item.key} className="flex items-center gap-4 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">{item.title}</p>
                <p className="text-sm text-slate-500">{item.what}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`${item.title} for ${controller.name}`}
                disabled={saving !== null}
                onClick={() => void flip(item.key)}
                className="flex h-11 w-[60px] shrink-0 items-center justify-center disabled:opacity-50"
              >
                <span className={on ? "relative h-[31px] w-[51px] rounded-full bg-emerald-600 transition-colors" : "relative h-[31px] w-[51px] rounded-full bg-slate-300 transition-colors"}>
                  <span
                    className={
                      on
                        ? "absolute top-0.5 h-[27px] w-[27px] translate-x-[22px] rounded-full bg-white shadow transition-transform"
                        : "absolute top-0.5 h-[27px] w-[27px] translate-x-0.5 rounded-full bg-white shadow transition-transform"
                    }
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <p className="px-5 pb-4 text-sm text-slate-500">
          Not available on online controllers yet: {missing.map((s) => s.title).join(" and ")}.
        </p>
      )}
      {error && (
        <p role="alert" className="px-5 pb-4 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </Panel>
  );
}
