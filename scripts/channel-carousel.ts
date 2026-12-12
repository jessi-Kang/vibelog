/**
 * channel-carousel.ts — 여러 장 게시물의 낱장(영상·사진)을 인스타에서 받아 Blob에 사본을 뜨고
 * content/channel-media/<채널>.json에 게시물 코드별로 적는다. 화면은 팝업에서 이 낱장을 넘겨 본다.
 *
 * 왜 따로 받나: 게시물을 올리는 자동화(Zapier)가 보내는 기록에는 표지 그림만 있고 낱장 영상 주소가 없다.
 * 여러 장 게시물을 낱장 영상으로 올리는데 팝업에 정지 화면만 나왔다 (12/12). 자동화에 칸을 더하면 채널마다
 * 손으로 고쳐야 해서, 성과 값을 읽는 토큰(IG_ACCESS_TOKEN)으로 밤 실행이 직접 묻는다 — 채널을 늘려도 할 일이 없다.
 *
 * 인스타 낱장 주소는 서명이 들어 있고 며칠 뒤 만료되므로 받는 즉시 복사한다. 한 번 적은 게시물은 다시 묻지 않는다.
 * Meta Graph API와 Blob만 쓰므로 비용이 없다. 로그에는 개수만 찍는다 (공개 로그).
 */
import fs from "node:fs";
import path from "node:path";
import { shortcode } from "../lib/channel-insights";
import { copyMedia, hasBlob, IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, VIDEO_TYPES } from "../lib/channel-store";
import { handleOf } from "./channel-insights";
import type { CarouselSlide } from "../lib/content";

const GRAPH = "https://graph.facebook.com/v27.0";
const OUT_DIR = path.join(process.cwd(), "content", "channel-media");
/** 올린 지 이만큼 지난 게시물은 묻지 않는다 — 인스타가 돌려주는 최근 목록 안에서만 */
const LOOK_DAYS = 30;

type Json = Record<string, unknown>;
const token = process.env.IG_ACCESS_TOKEN ?? "";
let failed = 0;

async function get(p: string, params: Record<string, string> = {}): Promise<Json | undefined> {
  const res = await fetch(`${GRAPH}/${p}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  if (!res?.ok || !body || body.error) {
    failed++;
    return undefined;
  }
  return body;
}

function load(slug: string): Record<string, CarouselSlide[]> {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUT_DIR, `${slug}.json`), "utf8"));
  } catch {
    return {};
  }
}

/** 낱장 하나를 Blob에 복사한다. 영상은 영상과 표지를, 사진은 사진을. 하나라도 실패하면 null */
async function copySlide(slug: string, code: string, i: number, c: Json): Promise<CarouselSlide | null> {
  const base = `channels/${slug}/media/carousel-${code}-${i + 1}`;
  if (c.media_type === "VIDEO") {
    const [video, image] = await Promise.all([
      typeof c.media_url === "string" ? copyMedia(c.media_url, `${base}-video`, VIDEO_TYPES, MAX_VIDEO_BYTES, 60_000) : null,
      typeof c.thumbnail_url === "string" ? copyMedia(c.thumbnail_url, base, IMAGE_TYPES, MAX_IMAGE_BYTES, 15_000) : null,
    ]);
    return video ? { video, ...(image ? { image } : {}) } : null;
  }
  const image = typeof c.media_url === "string" ? await copyMedia(c.media_url, base, IMAGE_TYPES, MAX_IMAGE_BYTES, 15_000) : null;
  return image ? { image } : null;
}

async function main(): Promise<void> {
  if (!token || !hasBlob()) {
    console.log("carousel · IG_ACCESS_TOKEN이나 Blob 키가 없어 건너뜁니다");
    return;
  }
  const channels = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channels.json"), "utf8")) as { slug: string; platform: string; url?: string }[];
  const bySlug = new Map(channels.filter((c) => c.platform === "instagram").map((c) => [handleOf(c.url), c.slug]));
  const pages = await get("me/accounts", { fields: "instagram_business_account{id,username}" });
  const igs = ((pages?.data as Json[]) ?? []).map((p) => p.instagram_business_account as Json | undefined).filter((x): x is Json => !!x);
  const now = Date.now();
  let added = 0;
  let slides = 0;
  for (const ig of igs) {
    const slug = bySlug.get(String(ig.username ?? "").toLowerCase());
    if (!slug) continue;
    const store = load(slug);
    let changed = false;
    const media = await get(`${ig.id}/media`, { fields: "id,media_type,timestamp,permalink", limit: "50" });
    for (const m of ((media?.data as Json[]) ?? [])) {
      if (m.media_type !== "CAROUSEL_ALBUM") continue;
      const code = shortcode(m.permalink);
      if (!code || store[code]) continue;
      if (typeof m.timestamp !== "string" || now - new Date(m.timestamp).getTime() > LOOK_DAYS * 86400_000) continue;
      const kids = await get(`${m.id}/children`, { fields: "media_type,media_url,thumbnail_url" });
      const list = (kids?.data as Json[]) ?? [];
      if (!list.length) continue;
      const copied = await Promise.all(list.slice(0, 20).map((c, i) => copySlide(slug, code, i, c)));
      // 한 장이라도 못 떴으면 적지 않는다 — 다음 밤에 다시 묻는다 (빠진 장이 있는 채로 굳지 않게)
      if (copied.some((x) => !x)) continue;
      store[code] = copied as CarouselSlide[];
      changed = true;
      added++;
      slides += copied.length;
    }
    if (!changed) continue;
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(path.join(OUT_DIR, `${slug}.json`), JSON.stringify(store, null, 2) + "\n");
  }
  console.log(`carousel · 여러 장 게시물 ${added}개 · 낱장 ${slides}개 사본 · 요청 실패 ${failed}`);
}

main().catch((e) => {
  // 낱장을 못 받아도 밤 발행은 계속한다
  console.log(`carousel · 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
});
