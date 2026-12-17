"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, Kpi, Panel } from "@/components/admin/ui";
import { sinceWords } from "@/lib/operations/format";
import { readPayments, type FeatureRow, type Processor, type Slot } from "@/lib/paymentProcessor";

/**
 * /admin/payment-processor — which gateway handles which kind of payment
 * (backend: app/routers/admin_payments.py, GET /api/admin/payments/processor).
 * Superadmin only (P6).
 *
 * The approved design (the "Lodge payment processor — designs" canvas, Main)
 * with one difference: no "Via fallback" figure yet, because nothing falls
 * back until routing goes live (step 4 of docs/payment-processor-plan.md).
 * Read-only for now: the feature cards don't open an editor yet.
 */

// ── Badges ───────────────────────────────────────────────────────────────────

const ROLE_BADGE: Record<Slot["role"], string> = {
  main: "bg-blue-600 text-white",
  sub: "bg-blue-600/10 text-blue-700",
  fallback: "bg-amber-500/15 text-amber-800",
};

function StatusChip({ status }: { status: "on" | "off" }) {
  return status === "on" ? <span className="status-chip text-xs">On</span> : <span className="slate-chip text-xs">Off</span>;
}

// ── The page ─────────────────────────────────────────────────────────────────

export default function PaymentProcessorPage() {
  const [data, setData] = useState<Processor | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setData(await readPayments<Processor>("/api/admin/payments/processor"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ProtectedRoute requireSuperAdmin>
      <AdminPage eyebrow="MONEY" title="Payment processor" subtitle="Which gateway handles which kind of payment" width="narrow">
        {error && !data ? (
          <Panel>
            <EmptyState title="Couldn't load the payment setup">
              <p>{error}</p>
              <button type="button" className="glass-button mt-3" onClick={() => void load()}>
                Try again
              </button>
            </EmptyState>
          </Panel>
        ) : !data ? (
          <div role="status" aria-busy aria-label="Loading" className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="ui-skeleton h-28 rounded-[22px]" />
              ))}
            </div>
            {[0, 1, 2].map((i) => (
              <div key={i} className="ui-skeleton h-36 rounded-[22px]" />
            ))}
          </div>
        ) : (
          <Loaded data={data} />
        )}
      </AdminPage>
    </ProtectedRoute>
  );
}

function Loaded({ data }: { data: Processor }) {
  const { figures } = data;
  const listed = data.features.filter((feature) => feature.status !== null);
  const notOffered = data.features.filter((feature) => feature.status === null);
  const gatewayNames = Array.from(new Set(listed.flatMap((feature) => feature.slots.map((slot) => slot.gatewayLabel))));
  const lastWebhook = sinceWords(figures.lastEventAt);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi
          label="Paid today"
          value={figures.paidToday.toLocaleString()}
          note={figures.paidTodayByGateway.map((g) => `${g.label} ${g.count.toLocaleString()}`).join(" · ")}
          tone="blue"
        />
        <Kpi
          label="To check"
          value={figures.toCheck.toLocaleString()}
          note={figures.toCheck === 0 ? "Nothing waiting" : "In Reconciliation"}
          tone={figures.toCheck === 0 ? "green" : "orange"}
        />
        {/* Full width on a phone, so the third figure isn't left alone under the other two. */}
        <div className="col-span-2 lg:col-span-1">
          <Kpi
            label="Last webhook"
            value={lastWebhook ? `${lastWebhook} ago` : "None yet"}
            note={lastWebhook ? "From any gateway" : "No gateway has called in"}
            tone="violet"
            small
          />
        </div>
      </div>

      <nav aria-label="Payment processor pages" className="glass-panel !p-0 overflow-hidden">
        <PageLink href="/admin/payment-processor/gateways" label="Gateways" detail={gatewayNames.join(", ")} />
        <PageLink
          href="/admin/payment-processor/reconciliation"
          label="Reconciliation"
          detail={figures.toCheck > 0 ? <span className="warning-chip text-xs">{figures.toCheck} to check</span> : "Nothing to check"}
        />
        <PageLink href="/admin/payment-processor/history" label="Change history" detail="Who, when and why" last />
      </nav>

      <p className="eyebrow px-1">Features</p>
      <div className="space-y-3">
        {listed.map((feature) => (
          <FeatureCard key={feature.key} feature={feature} />
        ))}
      </div>
      {notOffered.length > 0 && (
        <p className="px-1 text-sm text-slate-500">
          Not listed: {notOffered.map((feature) => feature.label).join(", ")}. No connected gateway offers it yet.
        </p>
      )}
    </>
  );
}

function PageLink({ href, label, detail, last = false }: { href: string; label: string; detail: React.ReactNode; last?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex min-h-[52px] items-center gap-3 px-4 text-slate-900 hover:bg-white/60 ${last ? "" : "border-b border-slate-900/5"}`}
    >
      <span className="flex-1 whitespace-nowrap font-semibold">{label}</span>
      <span className="min-w-0 truncate text-sm text-slate-500">{detail}</span>
      <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden />
    </Link>
  );
}

function FeatureCard({ feature }: { feature: FeatureRow }) {
  return (
    <section className="glass-panel space-y-3" aria-label={feature.label}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-slate-900">{feature.label}</h2>
          <p className="text-sm text-slate-500">{feature.description}</p>
        </div>
        {feature.status && <StatusChip status={feature.status} />}
      </div>
      <ul className="space-y-2">
        {feature.slots.map((slot) => (
          <li key={slot.role} className="flex min-h-[28px] items-center gap-3">
            <span className={`flex h-6 w-[74px] shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${ROLE_BADGE[slot.role]}`}>
              {slot.roleLabel}
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="font-semibold text-slate-900">{slot.gatewayLabel}</span>
              {slot.methods.length > 0 && <span className="text-slate-500"> · {slot.methods.map((m) => m.label).join(", ")}</span>}
            </span>
            <span className={`text-xs font-semibold ${slot.status === "on" ? "text-emerald-700" : "text-slate-500"}`}>
              {slot.status === "on" ? "On" : "Off"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
