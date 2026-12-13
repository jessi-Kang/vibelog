/** 리서치 페이지 — 공개된 랩로그가 쓴 리서치만 미리 만든다. 아직 글이 안 된 리서치는 관리자 주소로만 열린다 (/private/lab/…/r/…) */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LabResearchView } from "@/components/lab-research-view";
import { getDevlogs } from "@/lib/content";
import { allLabTopics, labTopicOf } from "@/lib/lab";
import { loadResearch } from "@/lib/lab-research";
import { isPublicResearch } from "@/lib/lab-sources";
import { postPath } from "@/lib/post-id";
import { isHiddenLabTopic } from "@/lib/visibility";

interface Props {
  params: Promise<{ slug: string; id: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return allLabTopics()
    .filter((t) => !isHiddenLabTopic(t.slug))
    .flatMap((t) => loadResearch(t.slug).filter((r) => isPublicResearch(t.slug, r.id)).map((r) => ({ slug: t.slug, id: r.id })));
}

function find(slug: string, id: string) {
  const topic = labTopicOf(slug);
  if (!topic || isHiddenLabTopic(slug) || !isPublicResearch(slug, id)) return null;
  const r = loadResearch(slug).find((x) => x.id === id);
  return r ? { topic, r } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  const hit = find(slug, id);
  if (!hit) return { title: "리서치" };
  const url = `/lab/${slug}/r/${id}`;
  return {
    title: hit.r.title,
    description: hit.r.summary,
    alternates: { canonical: url },
    openGraph: { type: "article", url, title: hit.r.title, description: hit.r.summary },
    twitter: { card: "summary_large_image", title: hit.r.title, description: hit.r.summary },
  };
}

export default async function LabResearchPage({ params }: Props) {
  const { slug, id } = await params;
  const hit = find(slug, id);
  if (!hit) notFound();
  const log = getDevlogs(slug).find((d) => d.lab?.research?.some((x) => x.id === id));
  return (
    <LabResearchView
      topic={hit.topic}
      r={hit.r}
      topicHref={`/lab/${slug}`}
      {...(log ? { log: { href: postPath(log), title: log.title, ...(log.titleEn ? { titleEn: log.titleEn } : {}) } } : {})}
    />
  );
}
