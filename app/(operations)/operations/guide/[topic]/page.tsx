"use client";

import { useParams } from "next/navigation";
import { CircleHelp } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/States";
import { guideArticle } from "@/lib/operations/guide";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/guide/{topic}: one guide article, as short steps in the order
 * you'd check things on site. Steps about an action that isn't live yet are
 * left out (lib/operations/guide.ts).
 */
export default function GuideArticlePage() {
  const params = useParams<{ topic: string }>();
  const actions = useOperatorStore((s) => s.actions);
  const article = guideArticle(params?.topic ?? "", actions);

  if (!article) {
    return (
      <Container className="pb-8">
        <PageHeader title="Guide" back={{ href: "/operations/guide", label: "Guide" }} className="pb-0" />
        <EmptyState
          icon={<CircleHelp />}
          title="That guide page isn't here"
          action={<ButtonLink href="/operations/guide" variant="tinted" size="md">See the whole guide</ButtonLink>}
        />
      </Container>
    );
  }

  return (
    <Container className="pb-8">
      <PageHeader title={article.title} subtitle={article.intro} back={{ href: "/operations/guide", label: "Guide" }} className="pb-4" />
      <ol className="space-y-2.5">
        {article.steps.map((step, i) => (
          <li key={step.lead} className="flex gap-3 rounded-card bg-surface p-4 shadow-card">
            <span
              aria-hidden
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[14px] font-bold text-accent-ink"
            >
              {i + 1}
            </span>
            <p className="ui-subhead text-ink">
              <strong className="font-semibold">{step.lead}</strong> {step.text}
            </p>
          </li>
        ))}
      </ol>
      {article.outro && <p className="ui-subhead mt-4 px-1 text-ink-2">{article.outro}</p>}
    </Container>
  );
}
