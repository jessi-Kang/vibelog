"use client";
/**
 * 채널 페이지 게시물 탭의 격자. 누르면 그 자리에서 릴스는 재생, 사진은 크게 보기 — 글 페이지의 원료 칸과 같은
 * 팝업(MediaLightbox)이다. 처음엔 그 게시물을 다룬 채널로그로 이동했는데, 게시물을 보려고 누른 사람이 글을
 * 받아 다시 찾아 눌러야 했다 (12/12). 글은 옆 채널로그 탭이 모아 보여 준다.
 * 영상도 그림도 사본이 없는 게시물만 예전처럼 채널로그로 가고, 아직 글이 안 된 게시물이면 그 게시물 주소로 간다.
 */
import { ev } from "@/lib/track";
import Image from "next/image";
import Link from "@/components/intent-link";
import { useState } from "react";
import { PhraseText } from "./phrase-text";
import { useLang } from "./lang";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { NO_DOWNLOAD } from "./media-guard";
import type { ChannelPostRef } from "@/lib/content";
import { cpostId } from "@/lib/item-id";
import { useLiveHidden } from "./live-hidden";
import { HiddenChip, usePrivate } from "./private-data";
import { shareCpostPath, useOpenParam } from "./share";
import { shortcode, youtubeId } from "@/lib/channel-insights";
import { isPlayable, isWidePost, playLabel, postPlatformName } from "@/lib/channel-post-kind";

/** 게시물을 팝업으로 열 값 — 릴스는 영상, 사진은 낱장 전부, 유튜브는 유튜브 재생기. 사본이 없으면 null (게시물 탭·성과 탭·글의 원료 칸이 같이 쓴다) */
export function postMedia(
  p: Pick<ChannelPostRef, "video" | "image" | "images" | "slides" | "permalink" | "type">,
  label: string,
): LightboxMedia | null {
  const origin = p.permalink?.startsWith("https://")
    ? { href: p.permalink, name: { ko: postPlatformName(p, false), en: postPlatformName(p, true) } }
    : undefined;
  const yt = youtubeId(p.permalink);
  if (yt) return { kind: "youtube", id: yt, vertical: p.type === "reel", label, origin };
  const slides = p.slides ?? (p.image ? (p.images ?? [p.image]).map((image) => ({ image })) : undefined);
  return p.video
    ? { kind: "video", sources: { ko: p.video }, lang: "ko", label, origin }
    : slides
      ? { kind: "image", src: p.image ?? "", label, slides, origin }
      : null;
}

export function postMediaLabel(p: Pick<ChannelPostRef, "video" | "image" | "images" | "slides" | "permalink" | "type">, label: string, en: boolean): string {
  const n = (p.slides ?? (p.image ? (p.images ?? [p.image]) : [])).length;
  return isPlayable(p) ? `${playLabel(p, en)}: ${label}` : n > 1 ? (en ? `View ${n} slides: ${label}` : `${n}장 넘겨 보기: ${label}`) : en ? `View photo: ${label}` : `사진 크게 보기: ${label}`;
}

/** 게시물 표지 비율 — 게시물 탭·글의 원료 칸·성과 카드가 같이 쓴다. 릴스(9:16)와 여러 장(1:1·4:5)을 각자
 * 비율로 세우던 때는 글 옆 원료 칸의 카드 높이가 게시물마다 달랐다 (12/13). 인스타 프로필 격자와 같은 3:4 */
export const POST_COVER = "aspect-[3/4]";

export function PlayMark() {
  return (
    <svg width={12} height={12} viewBox="0 0 24 24" aria-hidden="true" className="block">
      <path d="M6 4v16a1 1 0 0 0 1.524 .852l13 -8a1 1 0 0 0 0 -1.704l-13 -8a1 1 0 0 0 -1.524 .852z" fill="currentColor" />
    </svg>
  );
}

/** 여러 장 표시 — Tabler stack (선) */
export function StackMark() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" aria-hidden="true" className="block" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4l-8 4l8 4l8 -4l-8 -4" />
      <path d="M4 12l8 4l8 -4" />
      <path d="M4 16l8 4l8 -4" />
    </svg>
  );
}

/** 게시물 형식 — 정렬·거르기 메뉴의 갈래 (components/source-view.tsx) */
export const POST_KINDS = [
  { key: "reel", ko: "릴스", en: "Reels" },
  { key: "short", ko: "쇼츠", en: "Shorts" },
  { key: "video", ko: "영상", en: "Videos" },
  { key: "photo", ko: "사진", en: "Photos" },
  { key: "carousel", ko: "여러 장", en: "Carousels" },
] as const;

export function postKind(p: Pick<ChannelPostRef, "type" | "count" | "images" | "slides" | "permalink">): string {
  if (youtubeId(p.permalink)) return p.type === "reel" ? "short" : "video";
  if (p.type === "reel") return "reel";
  const n = p.slides?.length ?? p.images?.length ?? p.count ?? 1;
  return n > 1 ? "carousel" : "photo";
}

/** 표지 칸 비율 — 유튜브 가로 영상은 16:9 (isWidePost, lib/channel-post-kind.ts) */
export const coverAspect = (p: Pick<ChannelPostRef, "type" | "permalink">) => (isWidePost(p) ? "aspect-video" : POST_COVER);

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** logHref가 없으면 아직 채널로그 글에 들어가지 않은 게시물이다 (components/live-channel-posts.tsx).
 * hidden은 관리자가 이 게시물 하나를 숨겼다는 것 — 관리자 자료(app/api/private)에서 온 것만 붙는다 */
export type GridPost = ChannelPostRef & { logHref?: string; hidden?: boolean };

/**
 * 하나씩 숨긴 게시물 — 방문자에게는 빼고, 관리자에게는 칩을 붙여 남긴다. 방금 숨긴 것(바로 반영 목록)도 같이 본다.
 * 게시물 탭·글의 원료 칸·성과 카드가 같이 쓴다
 */
export function useShownPosts<T extends Pick<ChannelPostRef, "permalink"> & { hidden?: boolean }>(channel: string, posts: T[]): (T & { hidden: boolean; vid?: string })[] {
  const live = useLiveHidden();
  const admin = usePrivate() != null;
  return posts
    .map((p) => {
      const vid = cpostId(channel, p.permalink);
      return { ...p, vid, hidden: Boolean(p.hidden || (vid && live.cpost.has(vid))) };
    })
    .filter((p) => admin || !p.hidden);
}

export function ChannelPostsGrid({ channel, posts: all }: { channel: string; posts: GridPost[] }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const posts = useShownPosts(channel, all);
  const captionOf = (p: GridPost) => (en ? (p.captionEn ?? p.caption) : p.caption);
  const openOf = (p: (typeof posts)[number]): LightboxMedia | null => {
    const base = postMedia(p, captionOf(p));
    return base && p.vid ? { ...base, visibility: { kind: "cpost", id: p.vid, hidden: Boolean(all.find((x) => x.permalink === p.permalink)?.hidden) }, ...(p.hidden ? {} : { share: shareCpostPath(p.vid) }) } : base;
  };
  // 게시물 공유 주소(app/s/c)로 들어오면 그 게시물을 바로 연다 — 값은 게시물 코드
  useOpenParam(posts, (p, v) => shortcode(p.permalink) === v, (p) => {
    const m = openOf(p);
    if (m) setMedia(m);
  });
  // 유튜브 가로 영상은 한 줄을 다 쓰고 16:9로 둔다 — 3:4 칸에 넣으면 표지 가운데만 남아 제목 글자가 잘렸다 (12/20).
  // 2칸으로 두면 줄 높이에서 3:2쯤이라 여전히 좌우가 잘렸다. 앞 줄이 덜 찬 채 끊기면 다음 게시물이 그 칸을 채운다(grid-flow-dense)
  const wide = isWidePost;
  const cls = (p: GridPost) => `group relative block ${coverAspect(p)} w-full cursor-pointer overflow-hidden rounded-sm border-0 bg-panel2 p-0`;

  const inner = (p: GridPost) => (
    <>
      {p.image && <Image src={p.image} alt="" fill sizes={wide(p) ? "(min-width: 1024px) 720px, 100vw" : "(min-width: 1024px) 220px, 33vw"} className="object-cover transition-opacity duration-150 group-hover:opacity-85" />}
      {/* 표지 사본이 없는 게시물 — 영상이 있으면 첫 장면을, 그것도 없으면 캡션 첫 줄을 둔다 (빈 칸은 깨진 것처럼 보였다) */}
      {!p.image && p.video && <video src={`${p.video}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true" tabIndex={-1} {...NO_DOWNLOAD} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />}
      {!p.image && !p.video && captionOf(p) && (
        <span className="absolute inset-x-0 top-0 bottom-7 overflow-hidden px-3 pt-9 text-left text-xs leading-relaxed text-ink-soft [overflow-wrap:anywhere] [word-break:keep-all]"><PhraseText text={captionOf(p)} /></span>
      )}
      {(p.type === "reel" || isPlayable(p) || (p.count ?? 0) > 1) && (
        <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white">
          {p.type === "reel" || isPlayable(p) ? <PlayMark /> : <StackMark />}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-left font-mono text-2xs text-white">
        {kstDay(p.postedAt)}
      </span>
    </>
  );

  return (
    <>
      <ul className="m-0 grid list-none grid-flow-dense grid-cols-3 gap-1.5 p-0 sm:gap-2">
        {posts.map((p) => {
          const label = captionOf(p);
          const open = openOf(p);
          return (
            <li key={`${p.postedAt}-${p.permalink ?? ""}`} {...ev("post-card", p.permalink ?? p.postedAt)} className={`flex flex-col gap-1 ${wide(p) ? "col-span-full" : ""}`}>
              {open ? (
                <button
                  type="button"
                  aria-label={postMediaLabel(p, label, en)}
                  onClick={() => setMedia(open)}
                  className={cls(p)}
                >
                  {inner(p)}
                </button>
              ) : p.logHref ? (
                <Link href={p.logHref} aria-label={label} className={cls(p)}>
                  {inner(p)}
                </Link>
              ) : p.permalink ? (
                <a href={p.permalink} target="_blank" rel="noopener noreferrer" aria-label={label} className={cls(p)}>
                  {inner(p)}
                </a>
              ) : (
                <div role="img" aria-label={label} className={cls(p)}>
                  {inner(p)}
                </div>
              )}
              {p.hidden && (
                <span>
                  <HiddenChip by="cpost" />
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </>
  );
}
