"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { MessageSquareText } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import InlineAlert from "@/components/ui/InlineAlert";
import TextField from "@/components/ui/TextField";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/ui/States";
import { useToast } from "@/components/Toast";
import { ALL_HOSTELS, useOperatorStore } from "@/store/operatorStore";
import { OpsError, opsJson, opsPost, type OperatorReport } from "@/lib/operations/api";
import { whenWords } from "@/lib/operations/format";

/**
 * /operations/reports: writing to the owner, and what the operator has sent
 * (POST and GET /api/operations/reports).
 *
 * A report can't be edited or taken back once sent: the backend's table
 * refuses changes, so the record the owner reads is the one that was
 * written. The operator sees whether the owner has read each one.
 */
const TITLE_MAX = 120;
const BODY_MAX = 4000;

export default function ReportsPage() {
  const operator = useOperatorStore((s) => s.operator);
  const hostelId = useOperatorStore((s) => s.hostelId);
  const { addToast } = useToast();
  const [reports, setReports] = useState<OperatorReport[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const hostels = operator?.hostels ?? [];
  const [hostel, setHostel] = useState(hostelId !== ALL_HOSTELS ? hostelId : hostels[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hostelFieldId = useId();
  const bodyFieldId = useId();

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const answer = await opsJson<{ reports: OperatorReport[] }>("/api/operations/reports");
      setReports(answer.reports);
    } catch (err) {
      if (err instanceof OpsError && err.status === 401) return;
      setLoadError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      const answer = await opsPost<{ report: OperatorReport }>("/api/operations/reports", {
        title: title.trim(),
        body: body.trim(),
        hostelId: hostel,
      });
      setReports((current) => [answer.report, ...(current ?? [])]);
      setTitle("");
      setBody("");
      addToast({ type: "success", title: "Sent to the owner", message: "It's in their reports now." });
    } catch (err) {
      if (err instanceof OpsError && err.status === 401) return;
      setError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Container className="space-y-6 pb-8">
      <PageHeader title="My reports" back={{ href: "/operations/more", label: "More" }} className="pb-0" />

      <form onSubmit={send} className="space-y-4 rounded-card bg-surface p-5 shadow-card" noValidate>
        <h2 className="ui-headline text-ink">Write a report</h2>

        {hostels.length > 1 && (
          <div>
            <label htmlFor={hostelFieldId} className="ui-footnote mb-1.5 block px-1 font-medium text-ink-2">
              Hostel
            </label>
            <select
              id={hostelFieldId}
              value={hostel}
              onChange={(e) => setHostel(e.target.value)}
              className="h-[50px] w-full rounded-inner bg-surface-2 px-4 text-[17px] text-ink outline-none ring-1 ring-transparent focus:ring-2 focus:ring-accent"
            >
              {hostels.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <TextField
          label="What happened, in a few words"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TITLE_MAX}
          required
        />

        <div>
          <label htmlFor={bodyFieldId} className="ui-footnote mb-1.5 block px-1 font-medium text-ink-2">
            The details
          </label>
          <textarea
            id={bodyFieldId}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={BODY_MAX}
            rows={6}
            required
            className="w-full resize-none rounded-inner bg-surface-2 px-4 py-3 text-[17px] leading-6 text-ink outline-none ring-1 ring-transparent focus:ring-2 focus:ring-accent"
          />
          <p className="ui-footnote mt-1.5 px-1 text-ink-2">
            Say when it started, what you tried and what you think the cause is. Once you send it, it can&apos;t be edited.
          </p>
        </div>

        {error && <InlineAlert>{error}</InlineAlert>}
        <Button type="submit" full loading={sending} disabled={!title.trim() || !body.trim()}>
          Send to the owner
        </Button>
      </form>

      <section aria-labelledby="sent-heading" className="space-y-2">
        <h2 id="sent-heading" className="ui-footnote px-4 font-medium uppercase tracking-[0.04em] text-ink-2">
          Sent
        </h2>
        {loadError ? (
          <ErrorState title="Couldn't load your reports" message={loadError} onRetry={() => void load()} />
        ) : !reports ? (
          <ListSkeleton rows={2} />
        ) : reports.length === 0 ? (
          <EmptyState
            icon={<MessageSquareText />}
            title="Nothing sent yet"
            message="When something goes wrong at a hostel, write it down here. The owner reads every one."
          />
        ) : (
          <ul className="space-y-2.5">
            {reports.map((report) => (
              <li key={report.id} className="rounded-card bg-surface p-4 shadow-card">
                <div className="flex items-start justify-between gap-3">
                  <p className="ui-headline min-w-0 break-words text-ink">{report.title}</p>
                  <Badge tone={report.read ? "success" : "neutral"}>{report.read ? "Read" : "Not read yet"}</Badge>
                </div>
                <p className="ui-footnote mt-1 text-ink-2">{[report.hostel, whenWords(report.createdAt)].filter(Boolean).join(" · ")}</p>
                <p className="ui-subhead mt-2 whitespace-pre-line break-words text-ink-2">{report.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Container>
  );
}
