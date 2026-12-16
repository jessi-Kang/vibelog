/**
 * 실험실 메모 하나의 공유 주소 — /s/n/<주제>/<메모 id>. 메모는 주제 페이지에서 팝업으로만 열려 자기 주소가 없었다.
 * 미리보기 카드를 그 메모(문장·캡처)로 띄우고, 사람은 그 메모가 열린 주제 페이지로 보낸다
 * (components/share-landing.tsx, 주제 페이지는 ?open=으로 연다 — components/lab-sources-list.tsx).
 * 공개된 랩로그가 쓴 메모만 있다 — 숨긴 주제·숨긴 메모·공개 전 메모는 없는 주소다.
 */
import { forcedPublicNotes } from "@/lib/lab-sources";
import { stripHighlights } from "@/lib/term-marker";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDevlogs, type LabNoteRef } from "@/lib/content";
import { labTopicOf } from "@/lib/lab";
import { isHiddenLabNote, isHiddenLabTopic } from "@/lib/visibility";
import { hiddenIds, readLive } from "@/lib/live-visibility";
import { ShareLanding } from "@/components/share-landing";

// 바로 반영 숨김 목록(readLive)을 캐시 없이 읽으므로 요청마다 만든다 — 미리 만드는 페이지(ISR)로 두면 그 읽기에서
// 런타임 오류(정적에서 동적으로 바뀜)가 나 500이 됐다. 공유 링크를 연 사람과 미리보기 읽는 쪽만 부른다
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ topic: string; id: string }>;
  searchParams: Promise<{ lang?: string }>;
}

// 미리보기 카드(generateMetadata)와 페이지가 같은 요청에서 Blob을 한 번만 읽게 묶는다 (12/14)
const find = cache(async (topic: string, id: string): Promise<LabNoteRef | undefined> => {
  if (!labTopicOf(topic) || isHiddenLabTopic(topic) || isHiddenLabNote(topic, id)) return undefined;
  const live = await readLive().catch(() => ({}));
  if (hiddenIds(live).lnote.includes(`${topic}/${id}`)) return undefined;
  // 공개된 글이 쓴 메모와, 글이 되기 전에 관리자가 공개한 메모 (12/15)
  return [...getDevlogs(topic).flatMap((d) => d.lab?.notes ?? []), ...forcedPublicNotes(topic)].find((n) => n.id === id);
});

const short = (s: string) => (s.length > 120 ? `${s.slice(0, 119)}…` : s);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { topic, id } = await params;
  const en = (await searchParams).lang === "en"; // 영어 화면에서 공유한 주소 — 미리보기 카드도 영어로
  const n = await find(topic, id);
  const t = labTopicOf(topic);
  if (!n || !t) return { title: topic, robots: { index: false } };
  const title = en ? `${t.nameEn || t.name} · Note` : `${t.name} · 메모`;
  const description = short(stripHighlights(en ? n.textEn || n.text : n.text));
  const url = `/s/n/${topic}/${id}${en ? "?lang=en" : ""}`;
  const images = n.image ? [{ url: n.image }] : undefined;
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { url, title, description, ...(images ? { images } : {}) },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, ...(images ? { images: images.map((i) => i.url) } : {}) },
  };
}

export default async function SharedLabNote({ params, searchParams }: Props) {
  const { topic, id } = await params;
  const en = (await searchParams).lang === "en";
  const n = await find(topic, id);
  const t = labTopicOf(topic);
  if (!n || !t) notFound();
  return (
    <ShareLanding
      to={`/lab/${topic}?tab=notes&open=${encodeURIComponent(id)}${en ? "&lang=en" : ""}`}
      image={n.image}
      title={en ? t.nameEn || t.name : t.name}
      text={stripHighlights(en ? n.textEn || n.text : n.text)}
      label={{ ko: "메모 보기", en: "View note" }}
    />
  );
}
