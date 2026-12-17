"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, Panel } from "@/components/admin/ui";
import { whenWords } from "@/lib/operations/format";
import { nairaFromKobo, readPayments, type Flag } from "@/lib/paymentProcessor";

/**
 * /admin/payment-processor/reconciliation — payments a gateway and Lodge
 * disagree about, still to check (backend:
 * GET /api/admin/payments/reconciliation). Superadmin only (P6).
 *
 * Read-only for now. The check that writes these flags comes with a second
 * gateway, and the buttons that resolve them with routing (steps 3 and 4 of
 * docs/payment-processor-plan.md), so the list is empty until then.
 */

export default function ReconciliationPage() {
  const [flags, setFlags] = useState<Flag[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await readPayments<{ flags: Flag[] }>("/api/admin/payments/reconciliation");
      setFlags(data.flags);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ProtectedRoute requireSuperAdmin>
      <AdminPage
        eyebrow="PAYMENT PROCESSOR"
        title="Reconciliation"
        subtitle="Payments a gateway and Lodge disagree about"
        width="narrow"
        actions={
          <Link href="/admin/payment-processor" className="glass-button">
            <ChevronLeft size={16} aria-hidden /> Payment processor
          </Link>
        }
      >
        {error && !flags ? (
          <Panel>
            <EmptyState title="Couldn't load what's to check">
              <p>{error}</p>
              <button type="button" className="glass-button mt-3" onClick={() => void load()}>
                Try again
              </button>
            </EmptyState>
          </Panel>
        ) : !flags ? (
          <div role="status" aria-busy aria-label="Loading" className="space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="ui-skeleton h-40 rounded-[22px]" />
            ))}
          </div>
        ) : flags.length === 0 ? (
          <Panel>
            <EmptyState title="Nothing to check">
              <p>Every payment the gateways reported matches an order here.</p>
            </EmptyState>
          </Panel>
        ) : (
          <ul className="space-y-3">
            {flags.map((flag) => (
              <li key={flag.id} className="glass-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="warning-chip text-xs">{flag.kindLabel}</span>
                  <span className="text-xs text-slate-500">{whenWords(flag.foundAt)}</span>
                </div>
                <dl className="overflow-hidden rounded-2xl bg-white/60">
                  <Row label="Gateway" value={flag.gatewayLabel} />
                  <Row label="Reference" value={flag.gatewayReference} mono />
                  {flag.expectedKobo !== null && <Row label="Expected" value={nairaFromKobo(flag.expectedKobo)} />}
                  {flag.receivedKobo !== null && <Row label="Received" value={nairaFromKobo(flag.receivedKobo)} />}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </AdminPage>
    </ProtectedRoute>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex min-h-[40px] items-center gap-3 border-b border-slate-900/5 px-3 last:border-b-0">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className={`min-w-0 flex-1 break-all text-right text-sm font-semibold text-slate-900 ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}
