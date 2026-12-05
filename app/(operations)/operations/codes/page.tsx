"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import InlineAlert from "@/components/ui/InlineAlert";
import { Skeleton } from "@/components/ui/States";
import { OpsError, opsPost, type CodeLookup } from "@/lib/operations/api";
import { dataWords, dayWords } from "@/lib/operations/format";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/codes: one box, one code (POST /api/operations/codes/lookup).
 *
 * It answers only for a code that is already being used, or has run out, at
 * one of this operator's hostels. Anything else (unused, unknown, mistyped,
 * another hostel's) gets the same "This code doesn't exist", on purpose, and
 * nothing on the page hints that a code might be real but unused (the owner's
 * call, 2026-12-05). So an operator can't tell an unused code from a typo, and
 * this page can't be used to find codes to sell. There is never a list of codes.
 *
 * A code typed into Home's search arrives through the store, not the URL, so
 * it never sits in the browser's history.
 */
type Result = { kind: "idle" } | { kind: "checking" } | { kind: "answer"; lookup: CodeLookup } | { kind: "error"; message: string };

export default function CodesPage() {
  const pendingCode = useOperatorStore((s) => s.pendingCode);
  const setPendingCode = useOperatorStore((s) => s.setPendingCode);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result>({ kind: "idle" });
  const inputRef = useRef<HTMLInputElement>(null);

  const lookUp = useCallback(async (text: string) => {
    if (!text.trim()) return;
    setResult({ kind: "checking" });
    try {
      const lookup = await opsPost<CodeLookup>("/api/operations/codes/lookup", { code: text.trim() });
      setResult({ kind: "answer", lookup });
    } catch (err) {
      if (err instanceof OpsError && err.status === 401) return;
      setResult({ kind: "error", message: err instanceof OpsError ? err.message : "Something went wrong. Try again." });
    }
  }, []);

  // A code handed over from search: look it up once, then forget it.
  useEffect(() => {
    if (!pendingCode) return;
    setCode(pendingCode);
    setPendingCode(null);
    void lookUp(pendingCode);
  }, [pendingCode, setPendingCode, lookUp]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    inputRef.current?.blur();
    void lookUp(code);
  };

  return (
    <Container className="pb-8">
      <PageHeader
        title="Codes"
        subtitle="Type the code the customer gave you to see how much data and time it has left."
        className="pb-4"
      />

      <form onSubmit={submit} className="flex gap-2.5">
        <label className="flex h-[52px] min-w-0 flex-1 items-center rounded-2xl bg-surface px-4 shadow-card ring-1 ring-hairline focus-within:ring-2 focus-within:ring-accent">
          <span className="sr-only">Code</span>
          <input
            ref={inputRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="The customer's code"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="h-full min-w-0 flex-1 bg-transparent text-[17px] font-semibold tracking-[0.04em] text-ink outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-3"
          />
        </label>
        <Button type="submit" loading={result.kind === "checking"} disabled={!code.trim()}>
          Check
        </Button>
      </form>

      <div className="mt-5" aria-live="polite">
        {result.kind === "checking" && <Skeleton className="h-48 w-full rounded-card" />}
        {result.kind === "error" && <InlineAlert>{result.message}</InlineAlert>}
        {result.kind === "answer" && (result.lookup.inUse ? <InUse lookup={result.lookup} /> : <NoSuchCode />)}
      </div>
    </Container>
  );
}

function InUse({ lookup }: { lookup: Extract<CodeLookup, { inUse: true }> }) {
  const finished = lookup.status === "expired";
  const hasData = lookup.dataRemainingGb !== null && lookup.dataTotalGb !== null && lookup.dataTotalGb > 0;
  return (
    <>
      <section aria-label="What this code has left" className="space-y-4 rounded-card bg-surface p-5 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="ui-headline font-mono text-ink">{lookup.codeMask}</h2>
          <Badge tone={finished ? "neutral" : "success"} dot>
            {finished ? "Finished" : "In use"}
          </Badge>
        </div>
        <p className="ui-subhead -mt-2 text-ink-2">{[lookup.planName, lookup.hostel].filter(Boolean).join(" · ")}</p>

        {hasData && (
          <Meter
            label={`${dataWords(lookup.dataRemainingGb)} left`}
            aside={`of ${dataWords(lookup.dataTotalGb)}`}
            share={(lookup.dataRemainingGb as number) / (lookup.dataTotalGb as number)}
          />
        )}
        {lookup.daysRemaining !== null && (
          <p className="text-[15px] font-semibold text-ink">
            {lookup.daysRemaining === 0 ? "Ends today" : `${lookup.daysRemaining} ${lookup.daysRemaining === 1 ? "day" : "days"} left`}
          </p>
        )}
        {lookup.purchasedAt && <p className="ui-subhead text-ink-2">Bought {dayWords(lookup.purchasedAt)}</p>}
      </section>
      <p className="ui-subhead mt-3 px-1 text-ink-2">
        {finished
          ? "This code has done its job. They can buy a new plan on the website or through the WhatsApp bot."
          : "If it still has data and time but won't connect, the code is fine. Help them get connected: see the guide, “One person can't connect”."}
      </p>
    </>
  );
}

function Meter({ label, aside, share }: { label: string; aside: string; share: number }) {
  const percent = Math.max(0, Math.min(100, Math.round(share * 100)));
  return (
    <div className="space-y-1.5">
      <p className="flex justify-between text-[15px]">
        <span className="font-semibold text-ink">{label}</span>
        <span className="text-ink-2">{aside}</span>
      </p>
      <div role="img" aria-label={`${percent} percent left`} className="h-2 overflow-hidden rounded-full bg-ink/10">
        <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function NoSuchCode() {
  return (
    <div className="space-y-4">
      <section className="rounded-card bg-surface p-5 shadow-card">
        <h2 className="ui-headline text-ink">This code doesn&apos;t exist</h2>
        <p className="ui-subhead mt-1.5 text-ink-2">Check it with the customer and try again.</p>
      </section>
      <section className="rounded-card bg-surface p-5 shadow-card">
        <h2 className="ui-headline text-ink">What to try</h2>
        <ol className="ui-subhead mt-2 list-decimal space-y-1.5 pl-5 text-ink-2">
          <li>Check the letters with the customer. O and 0, I and 1 are easy to mix up.</li>
          <li>Still stuck? Write a report with the code and the owner will look into it.</li>
        </ol>
      </section>
    </div>
  );
}
