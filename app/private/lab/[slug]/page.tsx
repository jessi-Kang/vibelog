/**
 * 숨긴 실험실 주제의 페이지 — 로그인한 관리자에게만 열린다 (lib/visibility.ts의 isHiddenLabTopic).
 * 숨긴 채널 페이지와 같다: 볼 때마다 로그인을 확인하고, 관리자가 아니거나 공개된 주제면 404.
 * 여기서 "공개하기"를 누를 수 있다 — 이 페이지가 없던 때는 주제를 숨기면 되돌릴 화면이 없었다 (12/12).
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LabView } from "@/components/lab-view";
import { getDevlogs } from "@/lib/content";
import { labTopicOf } from "@/lib/lab";
import { loadResearch } from "@/lib/lab-research";
import { researchCard } from "@/lib/lab-sources";
import { hasDb } from "@/lib/db";
import { isHiddenLabTopic } from "@/lib/visibility";
import { viewer } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "숨긴 주제", robots: { index: false, follow: false } };

export default async function PrivateLabPage({ params }: { params: Promise<{ slug: string }> }) {
  const v = hasDb() ? await viewer() : null;
  if (!v?.isAdmin) notFound();
  const { slug } = await params;
  const topic = labTopicOf(slug);
  if (!topic || !isHiddenLabTopic(slug)) notFound();
  const logs = getDevlogs(slug, { all: true }).filter((d) => d.lab);
  // 숨긴 주제는 글이 쓴 리서치만 — 아직 글이 안 된 것은 관리자 자료(labPending)가 칩과 함께 더한다
  const used = new Set(logs.flatMap((d) => d.lab?.research?.map((r) => r.id) ?? []));
  const research = loadResearch(slug)
    .filter((r) => used.has(r.id))
    .map((r) => researchCard(r, `/private/lab/${slug}/r/${r.id}`));
  return <LabView topic={topic} logs={logs} research={research} hidden />;
}
