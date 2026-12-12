"use client";
/**
 * 채널 페이지 게시물 탭의 격자. 누르면 그 자리에서 릴스는 재생, 사진은 크게 보기 — 글 페이지의 원료 칸과 같은
 * 팝업(MediaLightbox)이다. 처음엔 그 게시물을 다룬 채널로그로 이동했는데, 게시물을 보려고 누른 사람이 글을
 * 받아 다시 찾아 눌러야 했다 (12/12). 글은 옆 채널로그 탭이 모아 보여 준다.
 * 영상도 그림도 사본이 없는 게시물만 예전처럼 채널로그로 가고, 아직 글이 안 된 게시물이면 그 게시물 주소로 간다.
 */
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useLang } from "./lang";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import type { ChannelPostRef } from "@/lib/content";

/** 게시물을 팝업으로 열 값 — 릴스는 영상, 사진은 낱장 전부. 사본이 없으면 null (게시물 탭·성과 탭이 같이 쓴다) */
export function postMedia(
  p: Pick<ChannelPostRef, "video" | "image" | "images" | "slides">,
  label: string,
): LightboxMedia | null {
  const slides = p.slides ?? (p.image ? (p.images ?? [p.image]).map((image) => ({ image })) : undefined);
  return p.video
    ? { kind: "video", sources: { ko: p.video }, lang: "ko", label }
    : slides
      ? { kind: "image", src: p.image ?? "", label, slides }
      : null;
}

export function postMediaLabel(p: Pick<ChannelPostRef, "video" | "image" | "images" | "slides">, label: string, en: boolean): string {
  const n = (p.slides ?? (p.image ? (p.images ?? [p.image]) : [])).length;
  return p.video ? (en ? `Play reel: ${label}` : `릴스 재생: ${label}`) : n > 1 ? (en ? `View ${n} slides: ${label}` : `${n}장 넘겨 보기: ${label}`) : en ? `View photo: ${label}` : `사진 크게 보기: ${label}`;
}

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
  { key: "photo", ko: "사진", en: "Photos" },
  { key: "carousel", ko: "여러 장", en: "Carousels" },
] as const;

export function postKind(p: Pick<ChannelPostRef, "type" | "count" | "images" | "slides">): string {
  if (p.type === "reel") return "reel";
  const n = p.slides?.length ?? p.images?.length ?? p.count ?? 1;
  return n > 1 ? "carousel" : "photo";
}

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** logHref가 없으면 아직 채널로그 글에 들어가지 않은 게시물이다 (components/live-channel-posts.tsx) */
export type GridPost = ChannelPostRef & { logHref?: string };

export function ChannelPostsGrid({ posts }: { posts: GridPost[] }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const captionOf = (p: GridPost) => (en ? (p.captionEn ?? p.caption) : p.caption);
  const cls = "group relative block aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-sm border-0 bg-panel2 p-0";

  const inner = (p: GridPost) => (
    <>
      {p.image && <Image src={p.image} alt="" fill sizes="(min-width: 1024px) 220px, 33vw" className="object-cover transition-opacity duration-150 group-hover:opacity-85" />}
      {(p.type === "reel" || (p.count ?? 0) > 1) && (
        <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white">
          {p.type === "reel" ? <PlayMark /> : <StackMark />}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-left font-mono text-2xs text-white">
        {kstDay(p.postedAt).slice(5).replace("-", ".")}
      </span>
    </>
  );

  return (
    <>
      <ul className="m-0 grid list-none grid-cols-3 gap-1.5 p-0 sm:gap-2">
        {posts.map((p) => {
          const label = captionOf(p);
          const open = postMedia(p, label);
          return (
            <li key={`${p.postedAt}-${p.permalink ?? ""}`}>
              {open ? (
                <button
                  type="button"
                  aria-label={postMediaLabel(p, label, en)}
                  onClick={() => setMedia(open)}
                  className={cls}
                >
                  {inner(p)}
                </button>
              ) : p.logHref ? (
                <Link href={p.logHref} aria-label={label} className={cls}>
                  {inner(p)}
                </Link>
              ) : p.permalink ? (
                <a href={p.permalink} target="_blank" rel="noopener noreferrer" aria-label={label} className={cls}>
                  {inner(p)}
                </a>
              ) : (
                <div role="img" aria-label={label} className={cls}>
                  {inner(p)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </>
  );
}
