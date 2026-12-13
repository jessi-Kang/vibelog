/**
 * 아직 공개되지 않은 리서치 — 로그인한 관리자에게만. 채팅에서 받아 Blob에 적은 리서치는 그것을 쓴 랩로그가
 * 공개되기 전까지 여기서만 열린다 (12/13, lib/lab-sources.ts). 공개된 리서치는 공개 주소로 보낸다.
 */
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LabResearchView } from "@/components/lab-research-view";
import { getDevlogs } from "@/lib/content";
import { hasDb } from "@/lib/db";
import { labTopicOf } from "@/lib/lab";
import { loadResearch } from "@/lib/lab-research";
import { isPublicResearch, pendingResearch, reviewLogs } from "@/lib/lab-sources";
import { postPath } from "@/lib/post-id";
import { viewer } from "@/lib/session";
import { isHiddenLabTopic } from "@/lib/visibility";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "공개 전 리서치", robots: { index: false, follow: false } };

export default async function PrivateResearchPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) notFound();
  const { slug, id } = await params;
  const topic = labTopicOf(slug);
  if (!topic) notFound();
  const hiddenTopic = isHiddenLabTopic(slug);
  if (!hiddenTopic && isPublicResearch(slug, id)) redirect(`/lab/${slug}/r/${id}`);
  // 공개 전 리서치와 검수 중인 글은 둘 다 Blob이라 같이 읽는다 (12/14)
  const reviewsP = reviewLogs();
  const r = loadResearch(slug).find((x) => x.id === id) ?? (await pendingResearch(slug, id));
  if (!r) notFound();
  const logs = [...(await reviewsP), ...getDevlogs(slug, { all: true })];
  const log = logs.find((d) => d.repo === slug && d.lab?.research?.some((x) => x.id === id));
  return (
    <LabResearchView
      topic={topic}
      r={r}
      topicHref={hiddenTopic ? `/private/lab/${slug}` : `/lab/${slug}`}
      {...(hiddenTopic ? {} : { hidden: true, ...(log?.lab?.reviewUntil ? { until: log.lab.reviewUntil } : {}) })}
      {...(log ? { log: { href: `/private${postPath(log)}`, title: log.title, ...(log.titleEn ? { titleEn: log.titleEn } : {}) } } : {})}
    />
  );
}
