/**
 * 채널 게시물 하나의 공유 주소 — /s/c/<채널>/<게시물 코드>. 게시물은 채널 페이지에서 팝업으로만 열려 자기 주소가
 * 없었다. 미리보기 카드를 그 게시물(표지·캡션 첫 줄)로 띄우고, 사람은 그 게시물이 열린 채널 페이지로 보낸다
 * (components/share-landing.tsx, 채널 페이지는 ?open=으로 연다 — components/channel-posts-grid.tsx).
 *
 * 받은 즉시 보이는 게시물(아직 글에 들어가지 않은 것)도 공유되므로 미리 만들지 않고 열릴 때마다 만든다.
 * 숨긴 채널·숨긴 게시물·플랫폼에서 지운 게시물은 없는 주소다.
 */
import type { Metadata } from "next";
import { isPlayable, isWidePost, videoKindName } from "@/lib/channel-post-kind";
import { notFound } from "next/navigation";
import { cache } from "react";
import { channelOf } from "@/lib/channels";
import { getDevlogs, type ChannelPostRef } from "@/lib/content";
import { shortcode } from "@/lib/channel-insights";
import { isHiddenChannel, isHiddenChannelPost } from "@/lib/visibility";
import { isRemovedPost } from "@/lib/channel-removed";
import { pendingChannelPosts } from "@/lib/channel-pending";
import { hiddenIds, readLive } from "@/lib/live-visibility";
import { ShareLanding } from "@/components/share-landing";

// 바로 반영 숨김 목록(readLive)을 캐시 없이 읽으므로 요청마다 만든다 — 미리 만드는 페이지(ISR)로 두면 그 읽기에서
// 런타임 오류(정적에서 동적으로 바뀜)가 나 500이 됐다. 공유 링크를 연 사람과 미리보기 읽는 쪽만 부른다
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ slug: string; code: string }>;
  searchParams: Promise<{ lang?: string }>;
}

// 미리보기 카드(generateMetadata)와 페이지가 같은 요청에서 한 번만 읽게 묶는다. 숨김 목록과 새 게시물은
// 둘 다 Blob이라 같이 읽는다 — 차례로 읽던 때는 링크를 연 뒤 두 번 기다렸다 (12/14)
const find = cache(async (slug: string, code: string): Promise<ChannelPostRef | undefined> => {
  if (!/^[\w-]{1,40}$/.test(code) || !channelOf(slug) || isHiddenChannel(slug) || isHiddenChannelPost(slug, code)) return undefined;
  const logged = getDevlogs(slug).flatMap((d) => d.channel?.posts ?? []);
  const inLog = logged.find((p) => shortcode(p.permalink) === code);
  const [live, pending] = await Promise.all([
    readLive().catch(() => ({})),
    inLog ? Promise.resolve([]) : pendingChannelPosts(slug).catch(() => []),
  ]);
  if (hiddenIds(live).cpost.includes(`${slug}/${code}`)) return undefined;
  const hit = inLog ?? pending.find((p) => shortcode(p.permalink) === code);
  return hit && !isRemovedPost(slug, hit.permalink) ? hit : undefined;
});

const firstLine = (s: string) => s.split("\n")[0].trim().slice(0, 120);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug, code } = await params;
  const en = (await searchParams).lang === "en"; // 영어 화면에서 공유한 주소 — 미리보기 카드도 영어로
  const p = await find(slug, code);
  const c = channelOf(slug);
  if (!p || !c) return { title: slug, robots: { index: false } };
  const name = en ? c.nameEn || c.name : c.name;
  const title = `${name} · ${isPlayable(p) ? videoKindName(p, en) : en ? "Post" : "게시물"}`;
  const description = (en ? firstLine(p.captionEn ?? "") : "") || firstLine(p.caption) || (en ? c.aboutEn : undefined) || c.about || name;
  const url = `/s/c/${slug}/${code}${en ? "?lang=en" : ""}`;
  const images = p.image ? [{ url: p.image }] : undefined;
  return {
    title,
    description,
    robots: { index: false },
    openGraph: { url, title, description, ...(images ? { images } : {}) },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, ...(images ? { images: images.map((i) => i.url) } : {}) },
  };
}

export default async function SharedChannelPost({ params, searchParams }: Props) {
  const { slug, code } = await params;
  const en = (await searchParams).lang === "en";
  const p = await find(slug, code);
  const c = channelOf(slug);
  if (!p || !c) notFound();
  return (
    <ShareLanding
      to={`/channels/${slug}?tab=posts&open=${encodeURIComponent(code)}${en ? "&lang=en" : ""}`}
      image={p.image}
      wide={isWidePost(p)}
      title={en ? c.nameEn || c.name : c.name}
      text={(en ? firstLine(p.captionEn ?? "") : "") || firstLine(p.caption)}
      label={{ ko: "게시물 보기", en: "View post" }}
    />
  );
}
