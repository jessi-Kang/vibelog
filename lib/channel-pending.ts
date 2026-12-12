/**
 * 아직 채널로그 글에 들어가지 않은 게시물 — 채널 페이지 게시물 탭이 받는 즉시 보여 주려고 Blob 기록을 읽는다.
 * 서버에서만 쓴다 (app/api/channel-posts/[slug]).
 *
 * 게시물 탭이 글 파일(content/channel)에 적힌 게시물만 그리던 때는, 게시물이 3개 모인 밤에 글이 나오기
 * 전까지 새로 올린 게시물이 탭에 나오지 않았다 (12/12). 글은 밤에 쓰더라도 게시물은 받은 때부터 보여야 한다.
 *
 * 기록에는 프롬프트·의도 원문이 들어 있다 — 그래서 저장 주소에 무작위 꼬리를 붙여 두었다(lib/channel-store.ts).
 * 여기서는 공개된 게시물에 이미 있는 것(주소·시각·사본 그림·영상·캡션 첫 줄)만 골라 내보낸다.
 */
import { list } from "@vercel/blob";
import { recordKey, type StoredChannelRecord } from "./channel-record";
import { blobImage, getDevlogs, type ChannelPostRef } from "./content";
import { platformUrl } from "./channels";
import { isRemovedPost } from "./channel-removed";
import { shortcode } from "./channel-insights";
import { isHiddenChannelPost } from "./visibility";

/** 기록 파일 이름 `<열쇠>-<무작위>.json`에서 열쇠 */
const keyOf = (pathname: string) => pathname.split("/").pop()?.replace(/-[^-]+\.json$/, "") ?? "";

/** 기록 → 게시물 탭 한 칸. 글 파일에 적는 것(scripts/channel-log.ts channelPostText)과 같은 칸만 */
export function pendingPost(r: StoredChannelRecord): ChannelPostRef {
  const permalink = platformUrl(r.permalink);
  const imgs = (Array.isArray(r.images) ? r.images : []).map(blobImage).filter((u): u is string => Boolean(u)).slice(0, 20);
  const video = blobImage(r.video);
  const type = r.mediaType === "reel" || r.mediaType === "post" ? r.mediaType : undefined;
  return {
    postedAt: String(r.postedAt ?? ""),
    ...(permalink ? { permalink } : {}),
    ...(imgs[0] ? { image: imgs[0] } : {}),
    ...(type ? { type } : {}),
    ...(video ? { video } : {}),
    ...(imgs.length > 1 ? { count: imgs.length } : {}),
    ...(imgs.length > 1 && type !== "reel" ? { images: imgs } : {}),
    caption: String(r.title || r.caption || "").split("\n")[0].slice(0, 120),
  };
}

/** 같은 게시물인가 — 주소가 있으면 주소로, 없으면 올린 시각으로 */
export const postId = (p: Pick<ChannelPostRef, "permalink" | "postedAt">) => p.permalink ?? p.postedAt;

/**
 * hidden: "skip"(기본)은 관리자가 하나씩 숨긴 게시물을 빼고, "only"는 그것만 준다 (관리자 화면 — app/api/private)
 */
export async function pendingChannelPosts(slug: string, hidden: "skip" | "only" = "skip"): Promise<ChannelPostRef[]> {
  // 글에 이미 들어간 게시물 — 숨긴 글 것도 뺀다 (관리자에게는 /api/private가 따로 준다)
  const logged = getDevlogs(slug, { all: true }).flatMap((d) => d.channel?.posts ?? []);
  const seen = new Set(logged.map(postId));
  const loggedKeys = new Set(logged.filter((p) => p.permalink).map((p) => recordKey({ permalink: p.permalink, postedAt: p.postedAt, caption: "" })));

  const blobs: { pathname: string; url: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: `channels/${slug}/posts/`, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  // 글에 들어간 기록은 열어 보지 않는다 — 기록이 쌓여도 요청마다 읽는 파일은 아직 글이 안 된 것뿐이다
  const todo = blobs.filter((b) => b.pathname.endsWith(".json") && !loggedKeys.has(keyOf(b.pathname))).slice(-50);
  const records = await Promise.all(
    todo.map(async (b) => {
      try {
        const res = await fetch(b.url, { signal: AbortSignal.timeout(8_000) });
        return res.ok ? ((await res.json()) as StoredChannelRecord) : null;
      } catch {
        return null;
      }
    }),
  );
  const out = new Map<string, ChannelPostRef>();
  for (const r of records) {
    if (!r || r.channel !== slug || typeof r.postedAt !== "string" || isRemovedPost(slug, r.permalink)) continue;
    if (isHiddenChannelPost(slug, shortcode(r.permalink)) !== (hidden === "only")) continue;
    const p = pendingPost(r);
    if (Number.isNaN(Date.parse(p.postedAt)) || seen.has(postId(p))) continue;
    // 다시 뜬 기록과 옛 기록이 잠깐 같이 있으면 사본이 있는 쪽을 쓴다 (channel-media-repair.ts)
    const prev = out.get(postId(p));
    if (prev?.image && !p.image) continue;
    out.set(postId(p), p);
  }
  return [...out.values()].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}
