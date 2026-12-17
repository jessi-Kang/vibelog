/**
 * channel-media-repair.ts — 받을 때 그림·영상 사본을 못 뜬 채널 기록을 인스타 API의 새 주소로 다시 뜬다.
 *
 * 게시물 기록은 자동화(Zapier)가 보낸 인스타 CDN 주소로 사본을 뜬다. 12/13 올린 릴스는 표지와 영상이 둘 다
 * 403으로 실패해 게시물 탭에 빈 칸으로 나왔다 — 한 번 실패하면 그 기록을 다시 뜨는 길이 없었다.
 * 성과 단계와 같은 시스템 사용자 토큰(IG_ACCESS_TOKEN)으로 게시물의 media_url·thumbnail_url을 새로 받아
 * 사본을 뜨고, 기록을 새 파일로 저장한 뒤 옛 파일을 지운다 (같은 주소에 덮어쓰면 CDN에 옛 기록이 남는다).
 * 매시간 인식 실행(projects.yml)과 밤 실행(채널로그 단계 전)에서 돈다. 받은 지 7일 안의 기록만 본다.
 * 유튜브 게시물은 토큰 없이 공개 표지 주소로 다시 뜬다(scripts/youtube-cover.ts).
 * Meta Graph API·유튜브 공개 그림·Blob만 쓰므로 비용이 없다. 로그에는 개수만 찍는다 (공개 로그).
 */
import fs from "node:fs";
import path from "node:path";
import { del, list, put } from "@vercel/blob";
import { shortcode } from "../lib/channel-insights";
import type { StoredChannelRecord } from "../lib/channel-record";
import { isRemovedPost } from "../lib/channel-removed";
import { copyMedia, IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, VIDEO_TYPES } from "../lib/channel-store";
import { instagramSlugs } from "./channel-insights";
import { patchChannelPosts, refreshCover, saveRecord, type YoutubeRecord } from "./youtube-cover";

const GRAPH = "https://graph.facebook.com/v27.0";
const LOOK_MS = 7 * 86400_000;

type Json = Record<string, unknown>;

/** 다시 뜰 기록인가 — 표지가 하나도 없거나, 릴스인데 영상이 없으면. 여러 장 중 일부만 빠진 낱장은 channel-carousel.ts 몫이다 */
export function needsRepair(r: Pick<StoredChannelRecord, "images" | "video" | "videoFailed" | "mediaType">): boolean {
  if (!r.images?.length) return true;
  return !r.video && (r.videoFailed === true || r.mediaType === "reel");
}

async function get(token: string, p: string, params: Record<string, string>): Promise<Json | undefined> {
  const res = await fetch(`${GRAPH}/${p}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  return res?.ok && body && !body.error ? body : undefined;
}

/**
 * 유튜브 게시물 — 토큰 없이 공개 표지 주소로 다시 뜬다 (scripts/youtube-cover.ts). 받을 때 표지가 아직 없었거나,
 * 올린 뒤 표지를 바꾼 게시물을 고치고, 그 표지를 채널로그 글의 게시물 칸에도 적는다(글 파일은 이 실행의 커밋에 담긴다)
 */
async function repairYoutube(): Promise<void> {
  const now = Date.now();
  const all: YoutubeRecord[] = [];
  let fixed = 0;
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: "channels/", cursor, limit: 1000 });
    for (const b of page.blobs) {
      if (!/^channels\/[a-z0-9-]+\/posts\/.+\.json$/.test(b.pathname)) continue;
      const r = (await fetch(b.url, { signal: AbortSignal.timeout(15_000) })
        .then((res) => (res.ok ? res.json() : undefined))
        .catch(() => undefined)) as YoutubeRecord | undefined;
      if (r?.platform !== "youtube" || !r.key || !r.channel) continue;
      let cur = r;
      if (now - new Date(b.uploadedAt).getTime() <= LOOK_MS) {
        const next = await refreshCover(r).catch(() => undefined);
        if (next) {
          await saveRecord(b.url, next);
          cur = next;
          fixed++;
        }
      }
      all.push(cur);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const posts = patchChannelPosts(all);
  console.log(`media-repair · 유튜브 기록 ${all.length}개 중 ${fixed}개 표지 다시 뜸, 글 ${posts}편 고침`);
}

async function main(): Promise<void> {
  if (process.env.BLOB_READ_WRITE_TOKEN) await repairYoutube().catch((e) => console.log(`media-repair · 유튜브 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`));
  const token = process.env.IG_ACCESS_TOKEN ?? "";
  if (!token || !process.env.BLOB_READ_WRITE_TOKEN) {
    console.log("media-repair · 토큰이 없어 건너뜁니다");
    return;
  }
  const now = Date.now();
  // 사본이 빠진 최근 기록 — 파일 주소와 함께
  const broken: { url: string; r: StoredChannelRecord }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: "channels/", cursor, limit: 1000 });
    for (const b of page.blobs) {
      if (!/^channels\/[a-z0-9-]+\/posts\/.+\.json$/.test(b.pathname)) continue;
      if (now - new Date(b.uploadedAt).getTime() > LOOK_MS) continue;
      const r = (await fetch(b.url, { signal: AbortSignal.timeout(15_000) })
        .then((res) => (res.ok ? res.json() : undefined))
        .catch(() => undefined)) as StoredChannelRecord | undefined;
      // 지운 게시물(content/channel-removed.json)은 다시 뜨지 않는다
      if (r?.channel && r.key && shortcode(r.permalink) && !isRemovedPost(r.channel, r.permalink) && needsRepair(r)) broken.push({ url: b.url, r });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  if (broken.length === 0) {
    console.log("media-repair · 사본이 빠진 기록 없음");
    return;
  }

  const channels = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channels.json"), "utf8")) as { slug: string; platform: string; url?: string }[];
  const bySlug = instagramSlugs(channels);
  const pages = await get(token, "me/accounts", { fields: "instagram_business_account{id,username}" });
  const igs = ((pages?.data as Json[]) ?? []).map((p) => p.instagram_business_account as Json | undefined).filter((x): x is Json => !!x);
  // 채널 → 게시물 코드 → 인스타 미디어
  const media = new Map<string, Map<string, Json>>();
  for (const ig of igs) {
    const slug = bySlug.get(String(ig.username ?? "").toLowerCase());
    if (!slug || !broken.some((b) => b.r.channel === slug)) continue;
    const body = await get(token, `${ig.id}/media`, { fields: "permalink,media_type,media_url,thumbnail_url", limit: "50" });
    const byCode = new Map<string, Json>();
    for (const m of ((body?.data as Json[]) ?? [])) {
      const code = shortcode(m.permalink);
      if (code) byCode.set(code, m);
    }
    media.set(slug, byCode);
  }

  let fixed = 0;
  for (const { url, r } of broken) {
    const m = media.get(r.channel)?.get(shortcode(r.permalink) ?? "");
    if (!m) continue;
    const base = `channels/${r.channel}/media/${r.key}`;
    const isVideo = m.media_type === "VIDEO";
    const cover = isVideo ? m.thumbnail_url : m.media_url;
    const [image, video] = await Promise.all([
      !r.images?.length && typeof cover === "string" ? copyMedia(cover, `${base}-1`, IMAGE_TYPES, MAX_IMAGE_BYTES, 15_000) : null,
      isVideo && !r.video && typeof m.media_url === "string" ? copyMedia(m.media_url, `${base}-video`, VIDEO_TYPES, MAX_VIDEO_BYTES, 60_000) : null,
    ]);
    if (!image && !video) continue;
    const next: StoredChannelRecord = {
      ...r,
      images: image ? [image, ...(r.images ?? [])] : r.images,
      ...(video ? { video } : {}),
      imageFailures: image ? Math.max(0, (r.imageFailures ?? 1) - 1) : r.imageFailures,
    };
    if (next.video) delete next.videoFailed;
    // 새 파일을 먼저 쓰고 옛 파일을 지운다 — 지우기가 실패해도 기록은 남는다 (같은 key라 화면은 하나로 친다)
    await put(`channels/${r.channel}/posts/${r.key}.json`, JSON.stringify(next, null, 2), { access: "public", addRandomSuffix: true, contentType: "application/json" });
    await del(url).catch(() => undefined);
    fixed++;
  }
  console.log(`media-repair · 사본이 빠진 기록 ${broken.length}개 중 ${fixed}개 다시 뜸`);
}

if (process.argv[1]?.endsWith("channel-media-repair.ts")) {
  main().catch((e) => {
    // 다시 뜨지 못해도 다른 단계는 계속한다
    console.log(`media-repair · 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
  });
}
