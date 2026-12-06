"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ChevronRight, MessageSquareText, SlidersHorizontal, UserPlus } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, GLASS_INPUT, Kpi, MobileCard, Modal, Panel, ResponsiveTable, type Column } from "@/components/admin/ui";
import { clearAttentionCache } from "@/lib/adminNav";
import {
  adminOps,
  scopeWords,
  type AdminOperator,
  type OperatorController,
  type OperatorDetail,
  type OperatorStatus,
  type OperatorsList,
} from "@/lib/operations/admin";
import { actionWords, dayWords, sentence, whenWords } from "@/lib/operations/format";

/**
 * /admin/operators: the people looking after hostels' networks
 * (backend/app/routers/admin_operators.py). Superadmin only, page and
 * routes alike: who may act on the network is the owner's business.
 *
 * - The figures at the top: operators by status, controllers down now,
 *   outages this week, unread reports and today's actions.
 * - "New operator" invites someone by email for the controllers picked: they
 *   look after every hostel on those controllers, including hostels added
 *   later (owner's call, 2026-12-06). They choose a username and password
 *   from the link (/operations/accept).
 * - Tapping an operator opens their details: edit, a new sign-in link (also
 *   how a forgotten password is fixed), sign out everywhere, pause, restore,
 *   or withdraw an invitation nobody accepted.
 * - Network actions (/admin/operators/actions) has the switches that let
 *   operators act on each controller's network, all off to start with.
 * - Reports (/admin/operators/reports) has the outage record, the activity
 *   log and what operators wrote.
 *
 * Every change made here is itself written to the operations log.
 */

const STATUS: Record<OperatorStatus, { label: string; chip: string }> = {
  active: { label: "Active", chip: "status-chip" },
  invited: { label: "Invited", chip: "warning-chip" },
  inviteExpired: { label: "Link expired", chip: "rounded-full bg-rose-100 px-2.5 py-1 font-semibold text-rose-700" },
  suspended: { label: "Paused", chip: "slate-chip" },
};

function StatusChip({ status }: { status: OperatorStatus }) {
  return <span className={`text-xs ${STATUS[status].chip}`}>{STATUS[status].label}</span>;
}

function seenWords(operator: AdminOperator): string {
  if (operator.status === "invited") return `Invited ${dayWords(operator.invitedAt)}, link ends ${dayWords(operator.inviteExpiresAt)}`;
  if (operator.status === "inviteExpired") return `Invited ${dayWords(operator.invitedAt)}`;
  return operator.lastSeenAt ? `Seen ${whenWords(operator.lastSeenAt)}` : "Not seen yet";
}

export default function OperatorsPage() {
  const [data, setData] = useState<OperatorsList | null>(null);
  const [error, setError] = useState("");
  const [inviting, setInviting] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await adminOps<OperatorsList & { success: true }>("/api/admin/operators"));
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const changed = () => {
    clearAttentionCache();
    void load();
  };

  const kpis = data?.kpis;
  const columns: Column<AdminOperator>[] = [
    {
      key: "name",
      header: "Name",
      cell: (o) => (
        <button
          type="button"
          onClick={() => setOpenId(o.id)}
          className="min-h-[44px] text-left font-semibold text-blue-700 hover:underline"
        >
          {o.name || o.username || "No name yet"}
        </button>
      ),
    },
    { key: "email", header: "Email", cell: (o) => <span className="break-all">{o.email}</span> },
    { key: "status", header: "Status", cell: (o) => <StatusChip status={o.status} /> },
    { key: "controllers", header: "Controllers (hostels)", cell: (o) => scopeWords(o.controllers) },
    { key: "seen", header: "Last seen", cell: (o) => seenWords(o) },
  ];

  return (
    <ProtectedRoute requireSuperAdmin>
      <AdminPage
        eyebrow="TEAM"
        title="Operators"
        subtitle="The people looking after each hostel's network"
        actions={
          <button type="button" className="glass-primary" onClick={() => setInviting(true)} disabled={!data}>
            <UserPlus size={16} /> New operator
          </button>
        }
      >
        {error && !data ? (
          <Panel>
            <EmptyState title="Couldn't load operators">
              <p>{error}</p>
              <button type="button" className="glass-button mt-3" onClick={() => void load()}>
                Try again
              </button>
            </EmptyState>
          </Panel>
        ) : !data || !kpis ? (
          <div className="kpi-grid" role="status" aria-busy aria-label="Loading">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="ui-skeleton h-28 rounded-[22px]" />
            ))}
          </div>
        ) : (
          <>
            <div className="kpi-grid lg:grid-cols-3 2xl:grid-cols-6">
              <Kpi
                label="Operators"
                value={kpis.total}
                note={`${kpis.active} active · ${kpis.invited + kpis.inviteExpired} invited · ${kpis.suspended} paused`}
              />
              <Kpi
                label="Invites waiting"
                value={kpis.invited + kpis.inviteExpired}
                note={kpis.inviteExpired ? `${kpis.inviteExpired} link${kpis.inviteExpired === 1 ? " has" : "s have"} expired` : "None expired"}
                tone="orange"
              />
              <Kpi label="Controllers down" value={kpis.controllersDown} note="Right now" tone={kpis.controllersDown ? "red" : "green"} />
              <Kpi label="Outages this week" value={kpis.outagesThisWeek} note="Since Monday" tone="violet" />
              <Kpi label="Unread reports" value={kpis.unreadReports} note="From operators" tone="teal" />
              <Kpi label="Actions today" value={kpis.actionsToday} note="By operators" tone="slate" />
            </div>

            <Link
              href="/admin/operators/reports"
              className="glass-card flex min-h-[64px] items-center gap-3 transition hover:bg-white/90"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <MessageSquareText size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">Reports</span>
                <span className="block text-sm text-slate-500">
                  Outages, activity{kpis.unreadReports ? `, and ${kpis.unreadReports} unread from operators` : " and operators' reports"}
                </span>
              </span>
              <ChevronRight size={18} className="text-slate-400" />
            </Link>

            <Link
              href="/admin/operators/actions"
              className="glass-card flex min-h-[64px] items-center gap-3 transition hover:bg-white/90"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <SlidersHorizontal size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">Network actions</span>
                <span className="block text-sm text-slate-500">What operators can do on each controller</span>
              </span>
              <ChevronRight size={18} className="text-slate-400" />
            </Link>

            <Panel flush title="Everyone" eyebrow={`${data.operators.length} OPERATOR${data.operators.length === 1 ? "" : "S"}`}>
              <ResponsiveTable
                rows={data.operators}
                columns={columns}
                rowKey={(o) => String(o.id)}
                empty="No operators yet. Use New operator to invite the first one."
                renderCard={(o) => (
                  <MobileCard
                    title={o.name || o.username || "No name yet"}
                    subtitle={o.email}
                    aside={<StatusChip status={o.status} />}
                    lines={[scopeWords(o.controllers), seenWords(o)]}
                    onClick={() => setOpenId(o.id)}
                  />
                )}
              />
            </Panel>
          </>
        )}

        {inviting && data && (
          <InviteModal controllers={data.controllers} onClose={() => setInviting(false)} onInvited={changed} />
        )}
        {openId !== null && data && (
          <OperatorModal id={openId} controllers={data.controllers} onClose={() => setOpenId(null)} onChanged={changed} />
        )}
      </AdminPage>
    </ProtectedRoute>
  );
}

// ── Picking controllers ──────────────────────────────────────────────────────

function ControllerPicker({
  controllers,
  picked,
  onChange,
}: {
  controllers: OperatorController[];
  picked: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-semibold text-slate-800">Controllers they look after</legend>
      <p className="mb-2 text-sm text-slate-500">They get every hostel on it, and any hostel added to it later.</p>
      <div className="max-h-64 space-y-2 overflow-y-auto">
        {controllers.map((controller) => {
          const on = picked.includes(controller.id);
          return (
            <label
              key={controller.id}
              className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-2xl border px-3 py-2 ${
                on ? "border-blue-300 bg-blue-50/80" : "border-slate-200 bg-white/70"
              }`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => onChange(on ? picked.filter((id) => id !== controller.id) : [...picked, controller.id])}
                className="h-5 w-5 shrink-0 accent-blue-600"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">{controller.name}</span>
                <span className="block text-xs text-slate-600">
                  {controller.hostels.length ? controller.hostels.join(", ") : "No hostels on it yet"}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// ── Inviting ─────────────────────────────────────────────────────────────────

function InviteModal({
  controllers,
  onClose,
  onInvited,
}: {
  controllers: OperatorController[];
  onClose: () => void;
  onInvited: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notSent, setNotSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const answer = await adminOps<{ emailSent: boolean }>("/api/admin/operators/invite", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), email: email.trim(), controllers: picked }),
      });
      onInvited();
      if (answer.emailSent) onClose();
      else setNotSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (notSent) {
    return (
      <Modal open onClose={onClose} title="Added, but the email didn't go">
        <p className="text-sm text-slate-700">
          {email.trim()} is on the list as invited. The email couldn&apos;t be sent just now. Open them in the list and use
          &ldquo;Send the invitation again&rdquo; in a minute.
        </p>
        <button type="button" className="glass-button mt-4 w-full" onClick={onClose}>
          OK
        </button>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} dismissible={!busy} title="New operator">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-slate-800">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${GLASS_INPUT} w-full`} autoComplete="off" />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-slate-800">Email address</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${GLASS_INPUT} w-full`}
            autoComplete="off"
            autoCapitalize="none"
            required
          />
        </label>
        <ControllerPicker controllers={controllers} picked={picked} onChange={setPicked} />
        <p className="text-sm text-slate-500">
          They&apos;ll get an email with a link to choose a username and password. The link works once and lasts 3 days.
        </p>
        {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
        <button type="submit" className="glass-primary w-full" disabled={busy || !email.trim() || picked.length === 0}>
          {busy ? "Sending…" : "Send invite"}
        </button>
      </form>
    </Modal>
  );
}

// ── One operator ─────────────────────────────────────────────────────────────

type Confirming = null | "suspend" | "withdraw" | "signOut";

const CONFIRM: Record<Exclude<Confirming, null>, { title: string; text: string; button: string; path: (id: number) => string; method: string }> = {
  suspend: {
    title: "Pause this operator?",
    text: "They're signed out straight away and can't sign in until you restore them. What they did stays in the log.",
    button: "Pause",
    path: (id) => `/api/admin/operators/${id}/suspend`,
    method: "POST",
  },
  withdraw: {
    title: "Withdraw this invitation?",
    text: "The link in their email stops working and they come off the list. You can invite them again later.",
    button: "Withdraw",
    path: (id) => `/api/admin/operators/${id}/invite`,
    method: "DELETE",
  },
  signOut: {
    title: "Sign them out on every phone?",
    text: "They'll need to sign in again with their username and password.",
    button: "Sign out",
    path: (id) => `/api/admin/operators/${id}/sign-out`,
    method: "POST",
  },
};

function OperatorModal({
  id,
  controllers,
  onClose,
  onChanged,
}: {
  id: number;
  controllers: OperatorController[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<OperatorDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await adminOps<OperatorDetail>(`/api/admin/operators/${id}`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (path: string, method: string, done: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminOps(path, { method });
      setNotice(done);
      setConfirming(null);
      onChanged();
      if (method === "DELETE") onClose();
      else await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const operator = detail?.operator;
  const title = operator ? operator.name || operator.username || operator.email : "Operator";

  return (
    <Modal open onClose={onClose} dismissible={!busy} title={title} size="lg">
      {!operator ? (
        error ? <p className="text-sm text-rose-600">{error}</p> : <div className="ui-skeleton h-40 rounded-2xl" role="status" aria-label="Loading" />
      ) : editing ? (
        <EditForm
          operator={operator}
          controllers={controllers}
          onCancel={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            setNotice("Saved.");
            onChanged();
            await load();
          }}
        />
      ) : confirming ? (
        <div className="space-y-4">
          <p className="font-semibold text-slate-900">{CONFIRM[confirming].title}</p>
          <p className="text-sm text-slate-600">{CONFIRM[confirming].text}</p>
          {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              className="glass-danger"
              disabled={busy}
              onClick={() => void run(CONFIRM[confirming].path(id), CONFIRM[confirming].method, "Done.")}
            >
              {busy ? "Working…" : CONFIRM[confirming].button}
            </button>
            <button type="button" className="glass-button" disabled={busy} onClick={() => setConfirming(null)}>
              Not now
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip status={operator.status} />
            <span className="break-all text-sm text-slate-600">
              {operator.username ? `${operator.username} · ` : ""}
              {operator.email}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-white/60 p-4 text-sm">
            <div className="col-span-2">
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">Controllers (hostels)</dt>
              <dd className="text-slate-900">{scopeWords(operator.controllers)}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">Joined</dt>
              <dd className="text-slate-900">{operator.acceptedAt ? dayWords(operator.acceptedAt) : "Not yet"}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">Last seen</dt>
              <dd className="text-slate-900">{operator.lastSeenAt ? whenWords(operator.lastSeenAt) : "Not yet"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">Actions in the last 30 days</dt>
              <dd className="text-slate-900">{detail.actionsLast30Days}</dd>
            </div>
          </dl>

          {notice && <p className="text-sm text-emerald-700" role="status">{notice}</p>}
          {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}

          <div className="flex flex-col gap-2">
            <button type="button" className="glass-button justify-start" onClick={() => setEditing(true)}>
              Edit name, email or controllers
            </button>
            <Link href={`/admin/operators/reports?tab=activity&operatorId=${operator.id}`} className="glass-button justify-start">
              See what they&apos;ve done
            </Link>
            {operator.status !== "suspended" && (
              <button
                type="button"
                className="glass-button justify-start"
                disabled={busy}
                onClick={() =>
                  void run(
                    `/api/admin/operators/${id}/send-link`,
                    "POST",
                    operator.acceptedAt ? "A new sign-in link is on its way." : "The invitation is on its way again.",
                  )
                }
              >
                {operator.acceptedAt ? "Send a new sign-in link" : "Send the invitation again"}
              </button>
            )}
            {operator.status === "active" && (
              <>
                <button type="button" className="glass-button justify-start" onClick={() => setConfirming("signOut")}>
                  Sign out on every phone
                </button>
                <button type="button" className="glass-button justify-start text-rose-700" onClick={() => setConfirming("suspend")}>
                  Pause…
                </button>
              </>
            )}
            {operator.status === "suspended" && (
              <button
                type="button"
                className="glass-button justify-start"
                disabled={busy}
                onClick={() => void run(`/api/admin/operators/${id}/reactivate`, "POST", "Restored. They can sign in again.")}
              >
                Restore
              </button>
            )}
            {(operator.status === "invited" || operator.status === "inviteExpired") && (
              <button type="button" className="glass-button justify-start text-rose-700" onClick={() => setConfirming("withdraw")}>
                Withdraw the invitation…
              </button>
            )}
          </div>

          <p className="text-sm text-slate-500">
            Changing their controllers or pausing them signs them out straight away. A new sign-in link lets them choose a new
            password and keeps their username.
          </p>

          {detail.recent.length > 0 && (
            <div>
              <p className="eyebrow mb-2">Lately</p>
              <ul className="space-y-1.5 text-sm">
                {detail.recent.slice(0, 6).map((entry) => (
                  <li key={entry.id} className="flex justify-between gap-3">
                    <span className="min-w-0 break-words text-slate-800">{sentence(actionWords(entry))}</span>
                    <span className="shrink-0 text-slate-500">{whenWords(entry.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function EditForm({
  operator,
  controllers,
  onCancel,
  onSaved,
}: {
  operator: AdminOperator;
  controllers: OperatorController[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(operator.name);
  const [email, setEmail] = useState(operator.email);
  const [picked, setPicked] = useState(operator.controllers.map((c) => c.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await adminOps(`/api/admin/operators/${operator.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), email: email.trim(), controllers: picked }),
      });
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-slate-800">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} className={`${GLASS_INPUT} w-full`} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-slate-800">Email address</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${GLASS_INPUT} w-full`} autoCapitalize="none" />
      </label>
      <ControllerPicker controllers={controllers} picked={picked} onChange={setPicked} />
      {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" className="glass-primary" disabled={busy || picked.length === 0 || !email.trim()}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="glass-button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
