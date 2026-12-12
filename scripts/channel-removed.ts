/**
 * channel-removed.ts — 인스타에서 지운 게시물을 밤마다 찾아 content/channel-removed.json에 더한다.
 *
 * 받은 기록(Blob)은 게시물을 올릴 때 한 번 오고, 지울 때는 아무것도 오지 않는다. 그래서 지운 게시물이
 * 게시물 탭에 남고 다음 채널로그 재료로 들어갈 수 있었다 (12/13 지운 릴스 하나를 손으로 뺐다).
 * 성과 단계와 같은 시스템 사용자 토큰(IG_ACCESS_TOKEN)으로 계정의 게시물 목록을 받아, 받은 기록 중 그 목록에
 * 없는 것을 지운 게시물로 적는다. 채널로그 단계(run.ts)보다 먼저 돌아 그날 글에도 들어가지 않는다.
 *
 * 잘못 지우지 않게: 목록을 못 받았거나 비어 있으면 아무것도 적지 않고, 목록이 덮는 기간(가장 오래된 게시물 시각
 * 뒤 — 다음 쪽이 없으면 전부)에 든 기록만 보며, 올린 지 1시간이 안 된 기록은 건너뛴다.
 * 비용 없음. 실패해도 밤 발행은 계속한다. 로그에는 개수만 찍는다.
 */
import fs from "node:fs";
import path from "node:path";
import { shortcode } from "../lib/channel-insights";
import type { StoredChannelRecord } from "../lib/channel-record";
import { handleOf } from "./channel-insights";
import { loadRecords } from "./channel-log";

const GRAPH = "https://graph.facebook.com/v27.0";
const FILE = path.join(process.cwd(), "content", "channel-removed.json");
const SETTLE_MS = 3600_000;

type Json = Record<string, unknown>;

export interface MediaList {
  codes: Set<string>;
  /** 목록이 덮는 가장 이른 시각 — 다음 쪽이 없으면 undefined (계정 전체) */
  since?: number;
}

/** 받은 기록 중 계정 목록에 없는 게시물 코드 */
export function findRemoved(records: Pick<StoredChannelRecord, "permalink" | "postedAt">[], media: MediaList, now = Date.now()): string[] {
  if (media.codes.size === 0) return [];
  const out = new Set<string>();
  for (const r of records) {
    const code = shortcode(r.permalink);
    const t = Date.parse(r.postedAt);
    if (!code || Number.isNaN(t)) continue;
    if (now - t < SETTLE_MS) continue;
    if (media.since !== undefined && t < media.since) continue;
    if (!media.codes.has(code)) out.add(code);
  }
  return [...out];
}

async function get(token: string, p: string, params: Record<string, string>): Promise<Json | undefined> {
  const res = await fetch(`${GRAPH}/${p}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  return res?.ok && body && !body.error ? body : undefined;
}

async function mediaList(token: string, igId: string): Promise<MediaList | undefined> {
  const body = await get(token, `${igId}/media`, { fields: "permalink,timestamp", limit: "100" });
  const data = body?.data;
  if (!Array.isArray(data)) return undefined;
  const codes = new Set<string>();
  let oldest = Infinity;
  for (const m of data as Json[]) {
    const code = shortcode(m.permalink);
    if (code) codes.add(code);
    const t = typeof m.timestamp === "string" ? Date.parse(m.timestamp) : NaN;
    if (!Number.isNaN(t)) oldest = Math.min(oldest, t);
  }
  const more = Boolean((body?.paging as Json | undefined)?.next);
  return { codes, ...(more ? { since: oldest } : {}) };
}

async function main(): Promise<void> {
  const token = process.env.IG_ACCESS_TOKEN ?? "";
  if (!token || !process.env.BLOB_READ_WRITE_TOKEN) {
    console.log("removed · 토큰이 없어 건너뜁니다");
    return;
  }
  const channels = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channels.json"), "utf8")) as { slug: string; platform: string; url?: string }[];
  const bySlug = new Map(channels.filter((c) => c.platform === "instagram").map((c) => [handleOf(c.url), c.slug]));
  const pages = await get(token, "me/accounts", { fields: "instagram_business_account{id,username}" });
  const igs = ((pages?.data as Json[]) ?? []).map((p) => p.instagram_business_account as Json | undefined).filter((x): x is Json => !!x);
  if (igs.length === 0) {
    console.log("removed · 인스타 계정을 찾지 못해 건너뜁니다");
    return;
  }
  const records = await loadRecords();
  const file: Record<string, string[]> = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};
  let added = 0;
  for (const ig of igs) {
    const slug = bySlug.get(String(ig.username ?? "").toLowerCase());
    if (!slug) continue;
    const media = await mediaList(token, String(ig.id));
    if (!media) continue;
    const mine = records.filter((r) => r.channel === slug);
    const known = new Set(file[slug] ?? []);
    for (const code of findRemoved(mine, media)) {
      if (known.has(code)) continue;
      known.add(code);
      added++;
    }
    if (known.size) file[slug] = [...known];
  }
  if (added) fs.writeFileSync(FILE, `${JSON.stringify(file, null, 2)}\n`);
  console.log(`removed · 지운 게시물 ${added}개 새로 뺌`);
}

if (process.argv[1]?.endsWith("channel-removed.ts")) {
  main().catch((e) => {
    console.log(`removed · 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
  });
}
