"use client";

import PageHeader from "@/components/ui/PageHeader";
import Container from "@/components/ui/Container";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import { guideArticles } from "@/lib/operations/guide";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/guide: the guide, organised by what's happening at the hostel
 * rather than by feature. The words live in lib/operations/guide.ts; an
 * article about an action that isn't live yet isn't listed.
 */
export default function GuidePage() {
  const actions = useOperatorStore((s) => s.actions);
  return (
    <Container className="pb-8">
      <PageHeader
        title="Guide"
        subtitle="Pick what's happening. Each one is a two-minute read."
        back={{ href: "/operations/more", label: "More" }}
        className="pb-4"
      />
      <GroupedList>
        {guideArticles(actions).map((article) => (
          <ListRow key={article.slug} href={`/operations/guide/${article.slug}`} title={article.title} className="[&_.truncate]:whitespace-normal" />
        ))}
      </GroupedList>
    </Container>
  );
}
