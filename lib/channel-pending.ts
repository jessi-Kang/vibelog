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
import { readBlobJson } from "./blob-json";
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

/** 저장소에서 읽은 게시물 한 건 — link는 기록에 적힌 주소 그대로 (숨김과 지운 게시물을 가릴 때만 쓰고 내보내지 않는다) */
export interface PendingRecord {
  post: ChannelPostRef;
  link?: string;
}

/** 글에 이미 들어간 게시물 — 숨긴 글 것도 뺀다 (관리자에게는 /api/private가 따로 준다) */
const loggedPosts = (slug: string) => getDevlogs(slug, { all: true }).flatMap((d) => d.channel?.posts ?? []);

/** 한 번 읽은 기록 — 고친 기록은 새 주소로 올라오므로(lib/channel-store.ts) 같은 주소의 내용은 바뀌지 않는다 */
const readOnce = new Map<string, StoredChannelRecord>();

async function readRecord(url: string): Promise<StoredChannelRecord | null> {
  const had = readOnce.get(url);
  if (had) return had;
  const r = await readBlobJson<StoredChannelRecord>(url);
  if (r) readOnce.set(url, r);
  return r;
}

/** 저장소에서 바로 읽은 게시물 — 글에 들어간 것은 빼고, 하나씩 숨긴 것은 아직 거르지 않았다 */
export async function readPendingPosts(slug: string): Promise<PendingRecord[]> {
  const logged = loggedPosts(slug);
  const loggedKeys = new Set(logged.filter((p) => p.permalink).map((p) => recordKey({ permalink: p.permalink, postedAt: p.postedAt, caption: "" })));

  const blobs: { pathname: string; url: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: `channels/${slug}/posts/`, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  // 글에 들어간 기록은 열어 보지 않는다 — 기록이 쌓여도 요청마다 읽는 파일은 아직 글이 안 된 것뿐이다
  // 개수로 자르지 않는다 — 열쇠가 해시라 목록이 시간순이 아니어서, 50개로 자르면 아무 게시물이나 빠진다 (12/31)
  const todo = blobs.filter((b) => b.pathname.endsWith(".json") && !loggedKeys.has(keyOf(b.pathname)));
  const records = await Promise.all(todo.map((b) => readRecord(b.url)));
  return records
    .filter((r): r is StoredChannelRecord => r !== null && r.channel === slug && typeof r.postedAt === "string")
    .map((r) => ({ post: pendingPost(r), ...(r.permalink ? { link: r.permalink } : {}) }));
}

/**
 * hidden: "skip"(기본)은 관리자가 하나씩 숨긴 게시물을 빼고, "only"는 그것만 준다 (관리자 화면 — app/api/private).
 * records에 앞서 읽어 둔 것(lib/kept.ts)을 넘기면 저장소를 읽지 않는다 — 글에 들어간 것과 숨긴 것은 지금 값으로 다시 거른다
 */
export async function pendingChannelPosts(slug: string, hidden: "skip" | "only" = "skip", records?: PendingRecord[]): Promise<ChannelPostRef[]> {
  const seen = new Set(loggedPosts(slug).map(postId));
  const out = new Map<string, ChannelPostRef>();
  for (const { post: p, link } of records ?? (await readPendingPosts(slug))) {
    if (isRemovedPost(slug, link)) continue;
    if (isHiddenChannelPost(slug, shortcode(link)) !== (hidden === "only")) continue;
    if (Number.isNaN(Date.parse(p.postedAt)) || seen.has(postId(p))) continue;
    // 다시 뜬 기록과 옛 기록이 잠깐 같이 있으면 사본이 있는 쪽을 쓴다 (channel-media-repair.ts)
    const prev = out.get(postId(p));
    if (prev?.image && !p.image) continue;
    out.set(postId(p), p);
  }
  return [...out.values()].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}
