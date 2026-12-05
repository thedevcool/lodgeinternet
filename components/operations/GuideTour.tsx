"use client";

import { useEffect, useState } from "react";
import { CircleAlert, House, MessageSquareText, RotateCcw, Ticket } from "lucide-react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { tourCards, type TourCard } from "@/lib/operations/guide";
import { useOperatorStore } from "@/store/operatorStore";
import { opsTabs } from "./OpsTabBar";

/**
 * The first-sign-in tour: a few cards on where things are and how to work,
 * in the owner-approved wording (lib/operations/guide.ts).
 *
 * Shown once per operator, not once per phone: the backend keeps that it was
 * seen (`POST /api/operations/guide/seen`). Closing it early counts as seen
 * too; More › "Show the welcome tour again" opens it on purpose
 * (`TOUR_EVENT`).
 */
export const TOUR_EVENT = "lodge:operator-tour";

const ICONS: Record<TourCard["icon"], typeof House> = {
  home: House,
  alert: CircleAlert,
  restart: RotateCcw,
  code: Ticket,
  report: MessageSquareText,
};

export default function GuideTour() {
  const operator = useOperatorStore((s) => s.operator);
  const actions = useOperatorStore((s) => s.actions);
  const markGuideSeen = useOperatorStore((s) => s.markGuideSeen);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  // First sign-in: open after the first paint, so the page shows behind it.
  useEffect(() => {
    if (!operator || operator.guideSeen) return;
    const timer = window.setTimeout(() => setOpen(true), 500);
    return () => window.clearTimeout(timer);
  }, [operator]);

  useEffect(() => {
    const replay = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(TOUR_EVENT, replay);
    return () => window.removeEventListener(TOUR_EVENT, replay);
  }, []);

  if (!operator) return null;

  const cards = tourCards(
    operator.hostels.map((hostel) => hostel.name),
    opsTabs(actions).map((tab) => tab.label),
    actions,
  );
  const card = cards[Math.min(step, cards.length - 1)];
  const last = step >= cards.length - 1;
  const Icon = ICONS[card.icon];

  const close = () => {
    setOpen(false);
    setStep(0);
    if (!operator.guideSeen) void markGuideSeen();
  };

  return (
    <Sheet open={open} onClose={close} history showClose={false} ariaLabel="Welcome to Lodge Operations">
      <div className="px-1 pt-2">
        <p className="ui-footnote font-semibold text-ink-2">
          {step + 1} of {cards.length}
        </p>
        <span className="mt-4 flex h-14 w-14 items-center justify-center rounded-[16px] bg-accent/10 text-accent-ink">
          <Icon className="h-7 w-7" strokeWidth={2} />
        </span>
        <h2 className="ui-title-1 mt-4 text-ink">{card.title}</h2>
        <p className="ui-body mt-2 min-h-[100px] text-ink-2">{card.body}</p>

        <div aria-hidden className="mt-4 flex justify-center gap-1.5">
          {cards.map((item, i) => (
            <span key={item.key} className={cx("h-2 w-2 rounded-full", i === step ? "bg-accent" : "bg-ink/20")} />
          ))}
        </div>

        <div className="mt-6 flex gap-2.5">
          {step > 0 && (
            <Button variant="gray" onClick={() => setStep(step - 1)}>
              Back
            </Button>
          )}
          <Button full onClick={() => (last ? close() : setStep(step + 1))}>
            {last ? "Got it, let's go" : "Next"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
