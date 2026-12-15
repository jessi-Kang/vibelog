/**
 * 작업 기록 하나의 공유 주소 — /s/w/<채널>/<기록 열쇠> (12/16). 작업 기록은 채널 페이지의 작업 기록 탭에 줄로만 있어
 * 자기 주소가 없다. 미리보기 카드를 그 기록(첫 캡처·문장 첫머리)으로 띄우고, 사람은 그 줄이 보이는 탭으로 보낸다
 * (components/share-landing.tsx, 탭은 ?open=으로 그 줄을 짚는다 — components/worklog-list.tsx).
 * 받은 즉시 보이는 기록도 공유되므로 열릴 때마다 만든다. 숨긴 채널·숨긴 기록은 없는 주소다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { channelOf } from "@/lib/channels";
import { getWorklog } from "@/lib/content";
import { isHiddenChannel, isHiddenWorklog } from "@/lib/visibility";
import { pendingWorklog } from "@/lib/worklog-pending";
import { hiddenIds, readLive } from "@/lib/live-visibility";
import { WORKLOG_KEY, isWorklogChannel, wlogId, type WorklogItem } from "@/lib/worklog";
import { ShareLanding } from "@/components/share-landing";

// 바로 반영 숨김 목록(readLive)을 캐시 없이 읽으므로 요청마다 만든다 (app/s/c와 같다 — 미리 만들면 500이 났다)
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string; key: string }>;
  searchParams: Promise<{ lang?: string }>;
}

const find = cache(async (slug: string, key: string): Promise<WorklogItem | undefined> => {
  if (!WORKLOG_KEY.test(key) || isWorklogChannel(slug) || !channelOf(slug) || isHiddenChannel(slug) || isHiddenWorklog(slug, key)) return undefined;
  const inLog = getWorklog(slug).find((w) => w.key === key);
  const [live, pending] = await Promise.all([readLive().catch(() => ({})), inLog ? Promise.resolve([]) : pendingWorklog(slug).catch(() => [])]);
  if (hiddenIds(live).wlog.includes(wlogId(slug, key))) return undefined;
  return inLog ?? pending.find((w) => w.key === key);
});

const head = (s: string) => s.split("\n")[0].trim().slice(0, 120);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug, key } = await params;
  const en = (await searchParams).lang === "en";
  const w = await find(slug, key);
  const c = channelOf(slug);
  if (!w || !c) return { title: slug, robots: { index: false } };
  const title = `${en ? c.nameEn || c.name : c.name} · ${en ? "Work log" : "작업 기록"}`;
  const description = head((en && w.textEn) || w.text);
  const url = `/s/w/${slug}/${key}${en ? "?lang=en" : ""}`;
  const image = w.images?.[0];
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { url, title, description, ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function SharedWorklog({ params, searchParams }: Props) {
  const { slug, key } = await params;
  const en = (await searchParams).lang === "en";
  const w = await find(slug, key);
  const c = channelOf(slug);
  if (!w || !c) notFound();
  return (
    <ShareLanding
      to={`/channels/${slug}?tab=worklog&open=${encodeURIComponent(key)}${en ? "&lang=en" : ""}`}
      image={w.images?.[0]}
      title={en ? c.nameEn || c.name : c.name}
      text={head((en && w.textEn) || w.text)}
      label={{ ko: "작업 기록 보기", en: "View work log" }}
    />
  );
}
