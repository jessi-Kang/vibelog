/**
 * 실험실 주제 페이지의 탭 주소 (/lab/<slug>/notes·research) — 같은 화면을 그 탭이 열린 채로 그린다 (lib/view-tab-routes.ts).
 * 리서치 한 편은 /lab/<slug>/r/<id>로 따로 있다 — 이 주소는 그 목록이다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LabView } from "@/components/lab-view";
import { getDevlogs } from "@/lib/content";
import { allLabTopics, labTopicOf } from "@/lib/lab";
import { publicResearch } from "@/lib/lab-sources";
import { isHiddenLabTopic } from "@/lib/visibility";
import { labTabs } from "@/lib/view-tab-routes";

interface Props {
  params: Promise<{ slug: string; tab: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return allLabTopics()
    .filter((t) => !isHiddenLabTopic(t.slug))
    .flatMap((t) => labTabs(t.slug).map((x) => ({ slug: t.slug, tab: x.key })));
}

function find(slug: string, tab: string) {
  const topic = labTopicOf(slug);
  if (!topic || isHiddenLabTopic(slug)) return undefined;
  const t = labTabs(slug).find((x) => x.key === tab);
  return t ? { topic, t } : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, tab } = await params;
  const f = find(slug, tab);
  if (!f) return { title: slug };
  const title = `${f.topic.name} ${f.t.ko}`;
  const description = f.topic.about ? `${f.topic.name}의 ${f.t.ko} — ${f.topic.about}` : `${f.topic.name}의 ${f.t.ko}`;
  const url = `/lab/${slug}/${tab}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { url, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function LabTabPage({ params }: Props) {
  const { slug, tab } = await params;
  const f = find(slug, tab);
  if (!f) notFound();
  return <LabView topic={f.topic} logs={getDevlogs(slug).filter((d) => d.lab)} research={publicResearch(slug)} tab={tab} />;
}
