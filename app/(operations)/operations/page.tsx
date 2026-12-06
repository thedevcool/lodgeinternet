"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Building2, ChevronRight, CircleHelp, KeyRound, MessageSquareText, Search, Ticket } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import SearchField from "@/components/ui/SearchField";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { cx } from "@/components/ui/cx";
import HostelSwitcher from "@/components/operations/HostelSwitcher";
import { OverviewCards, OverviewSkeleton } from "@/components/operations/Overview";
import Tile from "@/components/operations/Tile";
import { OpsError, opsJson, type Dashboard, type HostelCard, type Overview } from "@/lib/operations/api";
import { actionWords, sentence, sinceStamp, sinceWords, todayWords, whenWords } from "@/lib/operations/format";
import { overviewFor } from "@/lib/operations/overview";
import { isEmpty, search } from "@/lib/operations/search";
import { ALL_HOSTELS, useOperatorStore } from "@/store/operatorStore";

/**
 * /operations: the operator's Home. Search at the top, then what's wrong
 * right now, then one card per hostel, quick actions and what they did
 * lately (GET /api/operations/dashboard).
 *
 * A hostel's controller state comes from the minute-by-minute check
 * (backend/app/services/outages.py): down after two failed checks, so a red
 * card is a real outage and the owner has already been told. The page
 * re-reads the dashboard every minute while it is open.
 *
 * Where the `devices` switch is on for a hostel's controller, the Overview
 * (components/operations/Overview.tsx, GET /api/operations/overview) shows
 * that controller's devices as rings, and the hostel's plain card below is
 * dropped: the overview already says whether it is up (owner, 2026-12-06).
 * Hostels without the switch keep the plain card (P7).
 */
const REFRESH_MS = 60_000;

export default function OperationsHome() {
  const router = useRouter();
  const operator = useOperatorStore((s) => s.operator);
  const hostelId = useOperatorStore((s) => s.hostelId);
  const actions = useOperatorStore((s) => s.actions);
  const takeActions = useOperatorStore((s) => s.takeActions);
  const setHostel = useOperatorStore((s) => s.setHostel);
  const setPendingCode = useOperatorStore((s) => s.setPendingCode);
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await opsJson<Overview>("/api/operations/overview"));
      setOverviewError(null);
    } catch (err) {
      // A failed overview keeps the last one; the next minute's load tries again.
      // A 401 is handled by the chrome.
      if (err instanceof OpsError && err.status === 401) return;
      setOverviewError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const answer = await opsJson<Dashboard>("/api/operations/dashboard");
      setData(answer);
      setError(null);
      takeActions(answer.hostels);
      // The switch can be turned off while Home is open: then the overview goes.
      if (answer.hostels.some((hostel) => hostel.actions.includes("devices"))) void loadOverview();
      else setOverview(null);
    } catch (err) {
      // A 401 is handled by the chrome; anything else is shown with a retry.
      if (err instanceof OpsError && err.status === 401) return;
      setError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
    }
  }, [takeActions, loadOverview]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const firstName = (operator?.name || operator?.username || "").split(" ")[0];
  const results = search(query, operator?.hostels ?? [], actions);

  const lookUp = (code: string) => {
    setPendingCode(code);
    router.push("/operations/codes");
  };

  return (
    <Container className="pb-8">
      <PageHeader title={firstName ? `Hi, ${firstName}` : "Home"} crumbs={[{ label: todayWords() }]} className="pb-4" />

      <SearchField value={query} onChange={setQuery} placeholder="Search hostels, codes, help…" />

      {query.trim() ? (
        <SearchResults
          results={results}
          onLookUp={lookUp}
          onHostel={(id) => {
            setHostel(id);
            setQuery("");
          }}
        />
      ) : error && !data ? (
        <ErrorState title="Couldn't load your hostels" message={error} onRetry={() => void load()} />
      ) : !data ? (
        <HomeSkeleton />
      ) : (
        <HomeBody
          data={data}
          overview={overview}
          overviewError={overviewError}
          hostelId={hostelId}
          onRetryOverview={() => void loadOverview()}
        />
      )}
    </Container>
  );
}

// ── The dashboard ────────────────────────────────────────────────────────────

function HomeBody({
  data,
  overview,
  overviewError,
  hostelId,
  onRetryOverview,
}: {
  data: Dashboard;
  overview: Overview | null;
  overviewError: string | null;
  hostelId: string;
  onRetryOverview: () => void;
}) {
  const cards = hostelId === ALL_HOSTELS ? data.hostels : data.hostels.filter((hostel) => hostel.id === hostelId);
  // A hostel the overview shows is left out of the plain cards. Until the
  // overview arrives, its `devices` switch says which ones it will show; after,
  // the overview itself does, so a hostel it couldn't list keeps its card.
  const covered = new Set(
    overview
      ? overview.controllers.flatMap((entry) => entry.hostels.map((hostel) => hostel.id))
      : data.hostels.filter((card) => card.actions.includes("devices")).map((card) => card.id),
  );
  const inOverview = cards.filter((card) => covered.has(card.id));
  const plainCards = cards.filter((card) => !covered.has(card.id));
  const entries = overview ? overviewFor(overview.controllers, hostelId, ALL_HOSTELS) : [];
  if (data.hostels.length === 0) {
    return (
      <EmptyState
        icon={<Building2 />}
        title="No hostels yet"
        message="You haven't been given any hostels to look after. Ask the person who added you."
      />
    );
  }

  return (
    <div className="mt-5 space-y-7">
      <StatusLine cards={cards} />

      {inOverview.length > 0 && (
        <section aria-labelledby="overview" className="space-y-3">
          <div className="flex items-center justify-between gap-3 px-1">
            <h2 id="overview" className="ui-headline text-ink">
              Overview
            </h2>
            <HostelSwitcher />
          </div>
          {overview ? (
            entries.length > 0 && <OverviewCards entries={entries} onRetry={onRetryOverview} />
          ) : overviewError ? (
            <ErrorState title="Couldn't load the overview" message={overviewError} onRetry={onRetryOverview} />
          ) : (
            <OverviewSkeleton />
          )}
        </section>
      )}

      {plainCards.length > 0 && (
        <section aria-labelledby="your-hostels" className="space-y-3">
          <div className="flex items-center justify-between gap-3 px-1">
            <h2 id="your-hostels" className="ui-headline text-ink">
              {inOverview.length > 0 ? "Your other hostels" : "Your hostels"}
            </h2>
            {inOverview.length === 0 && <HostelSwitcher />}
          </div>
          {plainCards.map((card) => (
            <HostelHealth key={card.id} card={card} />
          ))}
        </section>
      )}

      <GroupedList header="Quick actions">
        <ListRow href="/operations/codes" leading={<Tile className="bg-accent"><Ticket /></Tile>} title="Look up a code" />
        <ListRow href="/operations/wifi" leading={<Tile className="bg-indigo-500"><KeyRound /></Tile>} title="See the Wi-Fi password" />
        <ListRow href="/operations/reports" leading={<Tile className="bg-emerald-600"><MessageSquareText /></Tile>} title="Write a report" />
      </GroupedList>

      {data.recent.length > 0 && (
        <GroupedList header="What you did lately">
          {data.recent.map((entry) => (
            // The time goes under the line, and the line wraps: an entry cut off
            // at 360 px ("Accepted the invitati…") told the operator nothing.
            <ListRow
              key={entry.id}
              title={sentence(actionWords(entry))}
              subtitle={whenWords(entry.at)}
              className="[&_.truncate]:whitespace-normal"
            />
          ))}
        </GroupedList>
      )}
    </div>
  );
}

function StatusLine({ cards }: { cards: HostelCard[] }) {
  const down = cards.filter((card) => card.controller.state === "down");
  const unknown = cards.filter((card) => card.controller.state === "unknown");

  if (down.length > 0) {
    const first = down[0];
    const title =
      down.length === 1
        ? `${first.name} has been down for ${sinceWords(first.controller.since) || "a moment"}`
        : `${down.length} hostels are down`;
    return (
      <div role="alert" className="rounded-card bg-danger/10 p-4 text-danger-ink">
        <p className="ui-headline">{title}</p>
        <p className="ui-subhead mt-1">
          Nobody there can get online. The owner has been told. Check the power and the internet box first.
        </p>
        <Link
          href="/operations/guide/no-wifi-anywhere"
          className="ui-subhead mt-2 inline-flex min-h-[44px] items-center gap-1 font-semibold underline-offset-2 hover:underline"
        >
          What to check, step by step <ChevronRight className="h-4 w-4" strokeWidth={2.4} />
        </Link>
      </div>
    );
  }

  const text =
    unknown.length === cards.length
      ? "We haven't heard from your hostels yet. They're checked every minute."
      : cards.length === 1
        ? `${cards[0].name} is online`
        : cards.length === 2
          ? "Both hostels are online"
          : `All ${cards.length} hostels are online`;
  return (
    <p role="status" className="flex items-center gap-2 px-1 text-[17px] font-semibold text-ink">
      <span aria-hidden className={cx("h-2.5 w-2.5 rounded-full", unknown.length === cards.length ? "bg-ink-3" : "bg-success")} />
      {text}
    </p>
  );
}

function HostelHealth({ card }: { card: HostelCard }) {
  const { state, since } = card.controller;
  const line =
    state === "down"
      ? `Down since ${sinceStamp(since)}`
      : state === "up"
        ? since
          ? `Online since ${sinceStamp(since)}`
          : "Online"
        : "Not checked yet";
  return (
    <article
      className={cx(
        "rounded-card bg-surface p-4 shadow-card",
        state === "down" && "ring-2 ring-danger/50",
      )}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={cx(
            "h-2.5 w-2.5 shrink-0 rounded-full",
            state === "down" ? "bg-danger" : state === "up" ? "bg-success" : "bg-ink-3",
          )}
        />
        <h3 className="ui-headline min-w-0 flex-1 truncate text-ink">{card.name}</h3>
      </div>
      <p className={cx("ui-subhead mt-1 pl-[22px]", state === "down" ? "text-danger-ink" : "text-ink-2")}>{line}</p>
      {state === "down" && (
        <p className="ui-footnote mt-2 pl-[22px] text-ink-2">
          We can&apos;t reach this hostel&apos;s controller. It&apos;s checked every minute, and this card turns green as
          soon as it&apos;s back.
        </p>
      )}
    </article>
  );
}


function HomeSkeleton() {
  return (
    <div className="mt-5 space-y-4" role="status" aria-busy aria-label="Loading">
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-24 w-full rounded-card" />
    </div>
  );
}

// ── Search results ───────────────────────────────────────────────────────────

function SearchResults({
  results,
  onLookUp,
  onHostel,
}: {
  results: ReturnType<typeof search>;
  onLookUp: (code: string) => void;
  onHostel: (id: string) => void;
}) {
  if (results.code) {
    return (
      <div className="mt-5 space-y-2">
        <GroupedList>
          <ListRow
            onClick={() => onLookUp(results.code as string)}
            leading={<Tile className="bg-accent"><Ticket /></Tile>}
            title="Look up this code"
            subtitle="Shows how much it has left, if it's in use"
          />
        </GroupedList>
        <p className="ui-footnote px-4 text-ink-2">Search never guesses at codes. Whole codes are looked up one at a time.</p>
      </div>
    );
  }

  if (isEmpty(results)) {
    return <EmptyState icon={<Search />} title="Nothing found" message="Try a hostel's name, or words like “password” or “report”." />;
  }

  return (
    <div className="mt-5 space-y-6">
      {results.hostels.length > 0 && (
        <GroupedList header="Hostels">
          {results.hostels.map((hostel) => (
            <ListRow
              key={hostel.id}
              onClick={() => onHostel(hostel.id)}
              leading={<Tile className="bg-slate-500"><Building2 /></Tile>}
              title={hostel.name}
              subtitle="Show only this hostel"
            />
          ))}
        </GroupedList>
      )}
      {results.places.length > 0 && (
        <GroupedList header="Go to">
          {results.places.map((place) => (
            <ListRow key={place.href} href={place.href} title={place.title} subtitle={place.subtitle} />
          ))}
        </GroupedList>
      )}
      {results.guide.length > 0 && (
        <GroupedList header="Guide">
          {results.guide.map((article) => (
            <ListRow key={article.href} href={article.href} leading={<Tile className="bg-amber-600"><CircleHelp /></Tile>} title={article.title} />
          ))}
        </GroupedList>
      )}
    </div>
  );
}
