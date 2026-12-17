"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, Panel } from "@/components/admin/ui";
import { whenWords } from "@/lib/operations/format";
import { readPayments, type Change } from "@/lib/paymentProcessor";

/**
 * /admin/payment-processor/history — every change to who handles what,
 * newest first, 50 at a time (backend: GET /api/admin/payments/history).
 * Superadmin only (P6). The database refuses edits and deletes on these rows,
 * so the page has nothing to change either.
 */

type Page = { changes: Change[]; nextBeforeId: number | null };

export default function HistoryPage() {
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [nextBeforeId, setNextBeforeId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const page = await readPayments<Page>("/api/admin/payments/history");
      setChanges(page.changes);
      setNextBeforeId(page.nextBeforeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (nextBeforeId === null) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await readPayments<Page>(`/api/admin/payments/history?beforeId=${nextBeforeId}`);
      setChanges((current) => [...(current ?? []), ...page.changes]);
      setNextBeforeId(page.nextBeforeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <ProtectedRoute requireSuperAdmin>
      <AdminPage
        eyebrow="PAYMENT PROCESSOR"
        title="Change history"
        subtitle="Every change to who handles what. Entries can’t be edited or deleted."
        width="narrow"
        actions={
          <Link href="/admin/payment-processor" className="glass-button">
            <ChevronLeft size={16} aria-hidden /> Payment processor
          </Link>
        }
      >
        {error && !changes ? (
          <Panel>
            <EmptyState title="Couldn't load the history">
              <p>{error}</p>
              <button type="button" className="glass-button mt-3" onClick={() => void load()}>
                Try again
              </button>
            </EmptyState>
          </Panel>
        ) : !changes ? (
          <div role="status" aria-busy aria-label="Loading" className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="ui-skeleton h-32 rounded-[22px]" />
            ))}
          </div>
        ) : changes.length === 0 ? (
          <Panel>
            <EmptyState title="No changes yet">
              <p>Every feature is as it was first set up.</p>
            </EmptyState>
          </Panel>
        ) : (
          <>
            <ol className="space-y-3">
              {changes.map((change) => (
                <li key={change.id} className="glass-panel space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h2 className="font-semibold text-slate-900">{change.featureLabel}</h2>
                    <span className="text-xs text-slate-500">{whenWords(change.at)}</span>
                  </div>
                  <dl className="space-y-1 text-sm">
                    <div>
                      <dt className="inline text-slate-500">Before </dt>
                      <dd className="inline text-slate-700">{change.beforeText}</dd>
                    </div>
                    <div>
                      <dt className="inline text-slate-500">After </dt>
                      <dd className="inline font-medium text-slate-900">{change.afterText}</dd>
                    </div>
                  </dl>
                  <p className="text-sm italic text-slate-700">“{change.reason}”</p>
                  <p className="text-xs text-slate-500">by {change.actor.replace(/^admin:/, "")}</p>
                </li>
              ))}
            </ol>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            {nextBeforeId !== null && (
              <button type="button" className="glass-button w-full justify-center" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? "Loading…" : "Show older changes"}
              </button>
            )}
          </>
        )}
      </AdminPage>
    </ProtectedRoute>
  );
}
