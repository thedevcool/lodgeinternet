"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, Kpi, Panel, SegToggle, TabBar } from "@/components/admin/ui";
import { clearAttentionCache } from "@/lib/adminNav";
import {
  adminOps,
  type ActivityEntry,
  type OperatorsList,
  type OutagesReport,
  type PeriodKey,
  type SelfReport,
} from "@/lib/operations/admin";
import { actionWords, durationWords, sinceWords, whenWords } from "@/lib/operations/format";

/**
 * /admin/operators/reports: the record of what happened on the network,
 * superadmin only (backend/app/routers/admin_operators.py).
 *
 * - Outages, the headline: each controller's figures for today, this week,
 *   this month and this year (how many times it went down, time down, how
 *   long it took to come back, uptime), then every outage, newest first. A
 *   controller is down after two failed checks a minute apart and up after
 *   one good one; our own sign-in trouble with Omada is never an outage.
 *   Periods are Lagos time, weeks start on Monday.
 * - Activity: everything operators did (worked or failed), outages, and the
 *   superadmin's own changes. Nobody can edit or delete it: the database
 *   refuses.
 * - From operators: what operators wrote. Marking one read doesn't change it.
 *
 * The tab and an operator filter can come in the URL
 * (?tab=activity&operatorId=3), which is how an operator's "See what
 * they've done" lands here.
 */
type Tab = "outages" | "activity" | "self";

export default function OperatorReportsPage() {
  return (
    <ProtectedRoute requireSuperAdmin>
      <Suspense fallback={null}>
        <Reports />
      </Suspense>
    </ProtectedRoute>
  );
}

function Reports() {
  const params = useSearchParams();
  const router = useRouter();
  const tab = (["outages", "activity", "self"].includes(params?.get("tab") ?? "") ? params?.get("tab") : "outages") as Tab;
  const operatorId = params?.get("operatorId") ?? "";
  const [unread, setUnread] = useState<number | null>(null);

  const show = (next: Tab) => router.replace(`/admin/operators/reports?tab=${next}`, { scroll: false });

  return (
    <AdminPage
      eyebrow="OPERATORS"
      title="Reports"
      subtitle="Outages, what operators did, and what they wrote"
      actions={
        <Link href="/admin/operators" className="glass-button">
          <ChevronLeft size={16} /> Operators
        </Link>
      }
    >
      <TabBar<Tab>
        value={tab}
        onChange={show}
        tabs={[
          { value: "outages", label: "Outages" },
          { value: "activity", label: "Activity" },
          { value: "self", label: "From operators", count: unread ?? undefined },
        ]}
      />
      {tab === "outages" && <Outages />}
      {tab === "activity" && <Activity operatorId={operatorId} />}
      {tab === "self" && <SelfReports onUnread={setUnread} />}
      {tab !== "self" && <UnreadCount onUnread={setUnread} />}
    </AdminPage>
  );
}

/** Keeps the "From operators" count on its tab while another tab is open. */
function UnreadCount({ onUnread }: { onUnread: (n: number) => void }) {
  useEffect(() => {
    adminOps<{ unread: number }>("/api/admin/operators/reports/self?unread=1")
      .then((answer) => onUnread(answer.unread))
      .catch(() => undefined); // only a badge
  }, [onUnread]);
  return null;
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Panel>
      <EmptyState title="Couldn't load this report">
        <p>{message}</p>
        <button type="button" className="glass-button mt-3" onClick={onRetry}>
          Try again
        </button>
      </EmptyState>
    </Panel>
  );
}

function Loading() {
  return <div className="ui-skeleton h-48 rounded-[24px]" role="status" aria-busy aria-label="Loading" />;
}

// ── Outages ──────────────────────────────────────────────────────────────────

const PERIOD_WORDS: Record<PeriodKey, string> = { day: "today", week: "this week", month: "this month", year: "this year" };

function Outages() {
  const [report, setReport] = useState<OutagesReport | null>(null);
  const [more, setMore] = useState<OutagesReport["outages"]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [period, setPeriod] = useState<PeriodKey>("week");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const answer = await adminOps<OutagesReport>("/api/admin/operators/reports/outages");
      setReport(answer);
      setMore([]);
      setNextBefore(answer.nextBefore);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (nextBefore === null) return;
    try {
      const answer = await adminOps<OutagesReport>(`/api/admin/operators/reports/outages?before=${nextBefore}`);
      setMore((current) => [...current, ...answer.outages]);
      setNextBefore(answer.nextBefore);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (error && !report) return <LoadError message={error} onRetry={() => void load()} />;
  if (!report) return <Loading />;

  const overall = report.overall[period];
  const down = report.controllers.filter((c) => c.state === "down");
  const outages = [...report.outages, ...more];

  return (
    <>
      {down.length > 0 && (
        <p className="rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-sm font-semibold text-rose-800" role="alert">
          {down.map((c) => `${c.name}'s controller is down now, for ${sinceWords(c.since) || "a moment"}`).join(". ")}
        </p>
      )}

      <SegToggle<PeriodKey>
        value={period}
        onChange={setPeriod}
        options={[
          { value: "day", label: "Today" },
          { value: "week", label: "Week" },
          { value: "month", label: "Month" },
          { value: "year", label: "Year" },
        ]}
      />

      <div className="kpi-grid lg:grid-cols-5 2xl:grid-cols-5">
        <Kpi label="Outages" value={overall.outages} note={PERIOD_WORDS[period]} tone="red" />
        <Kpi label="Time down" value={overall.downtimeSeconds ? durationWords(overall.downtimeSeconds) : "None"} small tone="orange" />
        <Kpi
          label="Avg. to recover"
          value={overall.averageRecoverySeconds !== null ? durationWords(overall.averageRecoverySeconds) : "—"}
          note={overall.recovered ? `${overall.recovered} came back` : "Nothing to recover from"}
          small
          tone="violet"
        />
        <Kpi
          label="Longest"
          value={overall.longestRecoverySeconds !== null ? durationWords(overall.longestRecoverySeconds) : "—"}
          small
          tone="slate"
        />
        <Kpi label="Uptime" value={`${overall.uptimePercent}%`} note="All controllers" small tone="green" />
      </div>

      <Panel eyebrow={`BY CONTROLLER · ${PERIOD_WORDS[period].toUpperCase()}`}>
        {report.controllers.length === 0 ? (
          <EmptyState title="No controllers yet" />
        ) : (
          <ul className="divide-y divide-slate-200/70">
            {report.controllers.map((c) => {
              const figures = c.periods[period];
              return (
                <li key={c.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <p className="text-sm text-slate-600">
                      {figures.outages === 0
                        ? "No outages"
                        : [
                            `${figures.outages} outage${figures.outages === 1 ? "" : "s"}`,
                            `${durationWords(figures.downtimeSeconds)} down`,
                            figures.averageRecoverySeconds !== null ? `back in ${durationWords(figures.averageRecoverySeconds)} on average` : null,
                            figures.longestRecoverySeconds !== null ? `longest ${durationWords(figures.longestRecoverySeconds)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                      {` · ${figures.uptimePercent}% up`}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-sm font-semibold ${
                      c.state === "down" ? "text-rose-700" : c.state === "up" ? "text-emerald-700" : "text-slate-500"
                    }`}
                  >
                    {c.state === "down" ? `Down ${sinceWords(c.since)}` : c.state === "up" ? "Up" : "Not checked yet"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel eyebrow="EVERY OUTAGE, NEWEST FIRST">
        {outages.length === 0 ? (
          <EmptyState title="No outages recorded">Every controller has stayed up since the record began.</EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-slate-200/70">
              {outages.map((o) => (
                <li key={o.id} className="flex flex-col gap-0.5 py-3 text-sm sm:flex-row sm:justify-between">
                  <span className="text-slate-800">
                    <b>{o.controllerName}</b> went down {whenWords(o.startedAt)}
                  </span>
                  <span className={o.endedAt ? "text-slate-600" : "font-semibold text-rose-700"}>
                    {o.endedAt ? `back in ${durationWords(o.durationSeconds)}` : "Still down"}
                  </span>
                </li>
              ))}
            </ul>
            {nextBefore !== null && (
              <button type="button" className="glass-button mt-3 w-full" onClick={() => void loadMore()}>
                Show older outages
              </button>
            )}
          </>
        )}
      </Panel>
    </>
  );
}

// ── Activity ─────────────────────────────────────────────────────────────────

type Kind = "" | "action" | "outage" | "admin" | "system";

/** Who did it, and what, as the owner would say it. */
function describe(entry: ActivityEntry): { who: string; what: string } {
  if (entry.kind === "outage") {
    const name = `${entry.target ?? "A"} controller`;
    if (entry.action === "controller_up") {
      const seconds = typeof entry.detail?.durationSeconds === "number" ? entry.detail.durationSeconds : null;
      return { who: name, what: seconds !== null ? `came back after ${durationWords(seconds)}.` : "came back up." };
    }
    return { who: name, what: "went down." };
  }
  if (entry.kind === "admin") return { who: entry.actor.replace(/^admin:/, ""), what: `${actionWords(entry)}.` };
  if (entry.kind === "system") return { who: "The system", what: `${actionWords(entry)}.` };
  const failed = entry.result === "failed" ? " It didn't work." : "";
  return { who: entry.operatorName ?? "An operator", what: `${actionWords(entry)}.${failed}` };
}

const DOT: Record<string, string> = {
  failed: "bg-rose-500",
  controller_down: "bg-rose-600",
  controller_up: "bg-emerald-500",
  ok: "bg-emerald-500",
  info: "bg-slate-400",
};

function Activity({ operatorId }: { operatorId: string }) {
  const [kind, setKind] = useState<Kind>("");
  const [who, setWho] = useState(operatorId);
  const [hostel, setHostel] = useState("");
  const [people, setPeople] = useState<OperatorsList | null>(null);
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => setWho(operatorId), [operatorId]);

  useEffect(() => {
    adminOps<OperatorsList>("/api/admin/operators")
      .then(setPeople)
      .catch(() => undefined); // the filters just offer less
  }, []);

  const query = useCallback(
    (before?: number) => {
      const q = new URLSearchParams();
      if (kind) q.set("kind", kind);
      if (who) q.set("operatorId", who);
      if (hostel) q.set("hostel", hostel);
      if (before) q.set("before", String(before));
      return `/api/admin/operators/reports/activity?${q.toString()}`;
    },
    [kind, who, hostel],
  );

  const load = useCallback(async () => {
    setError("");
    setEntries(null);
    try {
      const answer = await adminOps<{ entries: ActivityEntry[]; nextBefore: number | null }>(query());
      setEntries(answer.entries);
      setNextBefore(answer.nextBefore);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (nextBefore === null) return;
    try {
      const answer = await adminOps<{ entries: ActivityEntry[]; nextBefore: number | null }>(query(nextBefore));
      setEntries((current) => [...(current ?? []), ...answer.entries]);
      setNextBefore(answer.nextBefore);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SegToggle<Kind>
          value={kind}
          onChange={setKind}
          options={[
            { value: "", label: "All" },
            { value: "action", label: "Operators" },
            { value: "outage", label: "Outages" },
            { value: "admin", label: "Owner" },
          ]}
        />
        <label className="sr-only" htmlFor="activity-who">
          Operator
        </label>
        <select id="activity-who" value={who} onChange={(e) => setWho(e.target.value)} className="glass-input sm:w-56">
          <option value="">Anyone</option>
          {people?.operators.map((o) => (
            <option key={o.id} value={String(o.id)}>
              {o.name || o.username || o.email}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="activity-hostel">
          Hostel
        </label>
        <select id="activity-hostel" value={hostel} onChange={(e) => setHostel(e.target.value)} className="glass-input sm:w-56">
          <option value="">All hostels</option>
          {people?.hostels.map((h) => (
            <option key={h.id} value={h.name}>
              {h.name}
            </option>
          ))}
        </select>
      </div>

      {error && !entries ? (
        <LoadError message={error} onRetry={() => void load()} />
      ) : !entries ? (
        <Loading />
      ) : (
        <Panel>
          {entries.length === 0 ? (
            <EmptyState title="Nothing here yet">Nothing matches these filters.</EmptyState>
          ) : (
            <>
              <ol className="divide-y divide-slate-200/70">
                {entries.map((entry) => {
                  const { who: name, what } = describe(entry);
                  return (
                    <li key={entry.id} className="flex gap-3 py-3">
                      <span
                        aria-hidden
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[entry.result === "failed" ? "failed" : entry.action] ?? DOT[entry.result] ?? DOT.info}`}
                      />
                      <div className="min-w-0">
                        <p className="break-words text-sm text-slate-800">
                          <b>{name}</b> {what}
                        </p>
                        <p className="text-xs text-slate-500">
                          {whenWords(entry.at)}
                          {entry.kind === "outage" ? " · seen by the minute-by-minute check" : ""}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {nextBefore !== null && (
                <button type="button" className="glass-button mt-3 w-full" onClick={() => void loadMore()}>
                  Show older
                </button>
              )}
            </>
          )}
          <p className="mt-3 text-xs text-slate-500">This log can&apos;t be edited or deleted, by operators or by anyone using the console.</p>
        </Panel>
      )}
    </>
  );
}

// ── From operators ───────────────────────────────────────────────────────────

function SelfReports({ onUnread }: { onUnread: (n: number) => void }) {
  const [reports, setReports] = useState<SelfReport[] | null>(null);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const answer = await adminOps<{ reports: SelfReport[]; unread: number; nextBefore: number | null }>(
        "/api/admin/operators/reports/self",
      );
      setReports(answer.reports);
      setNextBefore(answer.nextBefore);
      onUnread(answer.unread);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [onUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (nextBefore === null) return;
    try {
      const answer = await adminOps<{ reports: SelfReport[]; nextBefore: number | null }>(
        `/api/admin/operators/reports/self?before=${nextBefore}`,
      );
      setReports((current) => [...(current ?? []), ...answer.reports]);
      setNextBefore(answer.nextBefore);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const markRead = async (report: SelfReport) => {
    try {
      await adminOps(`/api/admin/operators/reports/self/${report.id}/read`, { method: "POST" });
      clearAttentionCache();
      setReports((current) => (current ?? []).map((r) => (r.id === report.id ? { ...r, readAt: new Date().toISOString() } : r)));
      onUnread(Math.max(0, (reports ?? []).filter((r) => !r.readAt).length - 1));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (error && !reports) return <LoadError message={error} onRetry={() => void load()} />;
  if (!reports) return <Loading />;
  if (reports.length === 0) {
    return (
      <Panel>
        <EmptyState title="No reports yet">When an operator writes one from their console, it shows up here.</EmptyState>
      </Panel>
    );
  }

  // Unread first, then newest first within each.
  const ordered = [...reports.filter((r) => !r.readAt), ...reports.filter((r) => r.readAt)];
  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      {ordered.map((report) => (
        <article key={report.id} className={`glass-card space-y-2 ${report.readAt ? "" : "ring-2 ring-blue-300"}`}>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className={report.readAt ? "font-semibold text-emerald-700" : "font-bold uppercase tracking-[0.08em] text-blue-700"}>
              {report.readAt ? "Read" : "New"}
            </span>
            <span className="text-slate-500">{whenWords(report.createdAt)}</span>
          </div>
          <h2 className="break-words font-semibold text-slate-900">{report.title}</h2>
          <p className="text-sm text-slate-500">{[report.operatorName, report.hostel].filter(Boolean).join(" · ")}</p>
          <p className="whitespace-pre-line break-words text-sm text-slate-700">{report.body}</p>
          {!report.readAt && (
            <button type="button" className="glass-button" onClick={() => void markRead(report)}>
              Mark as read
            </button>
          )}
        </article>
      ))}
      {nextBefore !== null && (
        <button type="button" className="glass-button w-full" onClick={() => void loadMore()}>
          Show older reports
        </button>
      )}
    </div>
  );
}
