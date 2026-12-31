/**
 * channel-insights-youtube.ts — 밤마다 유튜브 성과 값을 읽어 content/channel-insights/<채널>.json에 쌓는다 (12/15).
 *
 * 인스타 성과(scripts/channel-insights.ts)와 같은 파일 꼴에 `platform: "youtube"`를 달아 적고, 채널 페이지 "성과" 탭이
 * 같은 화면으로 그린다. 새벽 4시 하루치 실행(devlog.yml)이 인스타 단계 바로 뒤에 부른다. 비용은 없다(무료 할당량 안).
 *
 * 인스타와 다른 점:
 * - YouTube Analytics API는 지난 날의 날짜별 값을 준다. 그래서 게시물 값을 밤마다 그날 누적으로 찍지 않고,
 *   올린 날부터 날짜별 값을 받아 그날까지 쌓은 값으로 다시 쓴다 — 0–6일째 합이 7일 값이다.
 * - 값이 굳기까지 2–3일 걸려서 사흘 전 날까지만 적는다.
 * - 날짜는 유튜브 하루(미국 서부 자정부터 24시간 — KST 오후 5시부터)가 끝나는 KST 날짜로 적는다. 인스타 날짜별 도달과 같은 기준.
 * - 쇼츠를 "본 사람과 넘긴 사람"으로 나눈 값은 API에 없다(유튜브 스튜디오 화면에만 있다). 대신 조회(views — 쇼츠는 재생이
 *   시작된 횟수)와 참여 조회(engagedViews)로 1 − 참여 조회 ÷ 조회를 넘긴 비율로 적는다(skipRate 칸).
 * - 저장 수는 없다. 구독을 늘린 수(subscribersGained)를 follows 칸에 적는다.
 *
 * 비밀값(GitHub Actions): YT_CLIENT_ID·YT_CLIENT_SECRET(Google Cloud OAuth 클라이언트 하나), YT_REFRESH_TOKEN(채널마다 하나,
 * 여러 채널이면 쉼표로 잇는다). 토큰마다 그 계정의 채널 주소(@이름)를 물어 content/channels.json의 유튜브 채널과 맞춘다 —
 * 유튜브 채널을 늘릴 때는 토큰 하나만 더한다. 로그에는 개수만 찍는다.
 */
import fs from "node:fs";
import path from "node:path";
import { begin, end, stepLogOn } from "./step-log";
import type { ChannelInsights, PostSnap, WeekSums } from "../lib/channel-insights";
import { writeLiveStats, type LiveVideo } from "../lib/channel-live";
import { isShort } from "../lib/channel-youtube";
import { isWorklogChannel } from "../lib/worklog";
import { insightDay, loadInsights, saveInsights } from "./channel-insights";

const DATA = "https://www.googleapis.com/youtube/v3";
const ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";
/** 올린 뒤 이 날수까지만 게시물 값을 다시 받는다 */
const TRACK_DAYS = 30;
/** 값이 굳는 데 걸리는 날 — 이보다 최근 날은 적지 않는다 */
const SETTLE_DAYS = 3;

type Json = Record<string, unknown>;
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** 미국 서부 날짜 — Analytics API의 날짜 칸이 이 날짜다 */
export function ptDay(t: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

/** 유튜브 하루가 끝나는 KST 날짜 — 서부 날짜 다음 날 오후 5시(KST)에 끝난다 */
export const kstKeyOf = (pt: string) => addDays(pt, 1);

export function handleOf(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  return url.match(/youtube\.com\/(@[A-Za-z0-9._-]+)/)?.[1]?.toLowerCase();
}

/** 보고서 응답을 날짜(서부)별 이름과 값으로 */
export function readRows(body: unknown): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  const b = body as Json | undefined;
  const heads = ((b?.columnHeaders as Json[] | undefined) ?? []).map((h) => String(h.name ?? ""));
  const di = heads.indexOf("day");
  for (const row of ((b?.rows as unknown[][] | undefined) ?? [])) {
    const day = di >= 0 ? String(row[di]) : "";
    const rec: Record<string, number> = {};
    heads.forEach((h, i) => {
      const v = num(row[i]);
      if (i !== di && v !== undefined) rec[h] = v;
    });
    out.set(day, { ...out.get(day), ...rec });
  }
  return out;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 날짜별 값을 올린 날부터 그날까지 쌓은 값으로 — 키는 KST 날짜. 조회가 없는 날은 행이 빠지므로 앞 날 값을 이어 쓴다.
 * 평균 시청·시청 비율은 조회로 가중 평균한다.
 */
export function cumulativeSnaps(rows: Map<string, Record<string, number>>, fromPt: string, toPt: string, reel: boolean): Record<string, PostSnap> {
  const out: Record<string, PostSnap> = {};
  const sum = { views: 0, engaged: 0, likes: 0, comments: 0, shares: 0, follows: 0, dur: 0, pct: 0, wv: 0, hasEngaged: false };
  for (let d = fromPt; d <= toPt; d = addDays(d, 1)) {
    const r = rows.get(d);
    if (r) {
      const v = r.views ?? 0;
      sum.views += v;
      if (r.engagedViews !== undefined) {
        sum.engaged += r.engagedViews;
        sum.hasEngaged = true;
      }
      sum.likes += r.likes ?? 0;
      sum.comments += r.comments ?? 0;
      sum.shares += r.shares ?? 0;
      sum.follows += r.subscribersGained ?? 0;
      if (v > 0 && r.averageViewDuration !== undefined) {
        sum.dur += r.averageViewDuration * v;
        sum.pct += (r.averageViewPercentage ?? 0) * v;
        sum.wv += v;
      }
    }
    if (!sum.views) continue;
    const s: PostSnap = { views: sum.views, likes: sum.likes, comments: sum.comments, shares: sum.shares, follows: sum.follows };
    if (sum.hasEngaged) s.engaged = sum.engaged;
    if (sum.wv) {
      s.avgWatch = round1(sum.dur / sum.wv);
      s.avgPct = round1(sum.pct / sum.wv);
    }
    if (reel && sum.hasEngaged) s.skipRate = Math.max(0, round1((1 - sum.engaged / sum.views) * 100));
    out[kstKeyOf(d)] = s;
  }
  return out;
}

/** 최근 7일(굳은 날까지) 합 — days를 30으로 주면 30일 합 */
export function weekOf(rows: Map<string, Record<string, number>>, toPt: string, days = 7): WeekSums {
  const w = { views: 0, engagedViews: 0, minutes: 0, subsGained: 0, subsLost: 0, likes: 0, shares: 0, comments: 0 };
  for (let i = 0; i < days; i++) {
    const r = rows.get(addDays(toPt, -i));
    if (!r) continue;
    w.views += r.views ?? 0;
    w.engagedViews += r.engagedViews ?? 0;
    w.minutes += r.estimatedMinutesWatched ?? 0;
    w.subsGained += r.subscribersGained ?? 0;
    w.subsLost += r.subscribersLost ?? 0;
    w.likes += r.likes ?? 0;
    w.shares += r.shares ?? 0;
    w.comments += r.comments ?? 0;
  }
  return w;
}

// ---- API ----

let ok = 0;
let failed = 0;

async function accessToken(refresh: string): Promise<string | undefined> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.YT_CLIENT_ID ?? "", client_secret: process.env.YT_CLIENT_SECRET ?? "", refresh_token: refresh, grant_type: "refresh_token" }),
  }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  return typeof body?.access_token === "string" ? body.access_token : undefined;
}

async function get(url: string, params: Record<string, string>, token: string): Promise<Json | undefined> {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  if (!res?.ok || !body || body.error) {
    failed++;
    return undefined;
  }
  ok++;
  return body;
}

// 지표 묶음이 거절되면(보고서마다 같이 물을 수 있는 지표가 다르다) 하나씩 다시 묻는다
async function report(token: string, params: Record<string, string>, metrics: string[]): Promise<Map<string, Record<string, number>>> {
  const all = await get(ANALYTICS, { ids: "channel==MINE", dimensions: "day", sort: "day", ...params, metrics: metrics.join(",") }, token);
  if (all) return readRows(all);
  const out = new Map<string, Record<string, number>>();
  for (const m of metrics) {
    for (const [d, rec] of readRows(await get(ANALYTICS, { ids: "channel==MINE", dimensions: "day", sort: "day", ...params, metrics: m }, token))) out.set(d, { ...out.get(d), ...rec });
  }
  return out;
}

const VIDEO_METRICS = ["views", "engagedViews", "likes", "comments", "shares", "subscribersGained", "averageViewDuration", "averageViewPercentage"];
const CHANNEL_METRICS = ["views", "engagedViews", "estimatedMinutesWatched", "subscribersGained", "subscribersLost", "likes", "comments", "shares"];

/** 올린 지 TRACK_DAYS 안 된 영상의 지금 누적 조회·좋아요·댓글 (Data API, 굳기를 기다리지 않는다) — lib/channel-live.ts */
async function liveVideos(token: string, tracked: { id: string; at: Date; reel: boolean }[]): Promise<LiveVideo[]> {
  if (!tracked.length) return [];
  const body = await get(`${DATA}/videos`, { part: "statistics", id: tracked.slice(0, 50).map((t) => t.id).join(","), maxResults: "50" }, token);
  const out: LiveVideo[] = [];
  for (const it of ((body?.items as Json[]) ?? [])) {
    const t = tracked.find((x) => x.id === it.id);
    const st = it.statistics as Json | undefined;
    const views = Number(st?.viewCount);
    if (!t || !Number.isFinite(views)) continue;
    const likes = Number(st?.likeCount);
    const comments = Number(st?.commentCount);
    out.push({ code: t.id, type: t.reel ? "reel" : "post", postedAt: t.at.toISOString(), views, ...(Number.isFinite(likes) ? { likes } : {}), ...(Number.isFinite(comments) ? { comments } : {}) });
  }
  return out;
}

/** 공개 상태인 영상 id — 상태를 못 읽으면 빈 목록이라 그 회차는 아무 영상도 적지 않는다 */
async function publicVideoIds(token: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const body = await get(`${DATA}/videos`, { part: "status", id: ids.slice(0, 50).join(","), maxResults: "50" }, token);
  const out = new Set<string>();
  for (const it of ((body?.items as Json[]) ?? [])) {
    const st = it.status as Json | undefined;
    if (typeof it.id === "string" && st?.privacyStatus === "public") out.add(it.id);
  }
  return out;
}

async function collectChannel(token: string, ch: Json, store: ChannelInsights, day: string, now: Date): Promise<LiveVideo[]> {
  store.platform = "youtube";
  const stats = ch.statistics as Json | undefined;
  const subs = stats && stats.hiddenSubscriberCount !== true ? Number(stats.subscriberCount) : NaN;
  if (Number.isFinite(subs)) {
    store.account.followers = subs;
    store.account.days[day] = { ...store.account.days[day], followers: subs };
  }
  const toPt = addDays(ptDay(now), -SETTLE_DAYS);

  const chRows = await report(token, { startDate: addDays(toPt, -29), endDate: toPt }, CHANNEL_METRICS);
  for (const [d, r] of chRows) if (r.views !== undefined) store.account.days[kstKeyOf(d)] = { ...store.account.days[kstKeyOf(d)], views: r.views };
  if (chRows.size) {
    store.account.week = weekOf(chRows, toPt);
    store.account.weeks = { ...store.account.weeks, [day]: store.account.week };
    // 같은 30일 표에서 30일 합도 낸다 — 성과 탭의 기간 버튼 (12/19)
    store.account.month = weekOf(chRows, toPt, 30);
  }

  const uploads = ((ch.contentDetails as Json | undefined)?.relatedPlaylists as Json | undefined)?.uploads;
  if (typeof uploads !== "string") return [];
  const tracked: { id: string; at: Date; reel: boolean }[] = [];
  const list = await get(`${DATA}/playlistItems`, { part: "contentDetails", playlistId: uploads, maxResults: "50" }, token);
  const items = (list?.items as Json[]) ?? [];
  // 채널 주인 토큰으로 읽는 업로드 목록에는 비공개·일부 공개·예약 영상도 들어 있다 — 공개 영상만 적는다.
  // 영상 id가 성과 파일과 지금 값(공개 주소)에 실리면 일부 공개 영상은 id만으로 열린다
  const ids = items.map((it) => (it.contentDetails as Json | undefined)?.videoId).filter((v): v is string => typeof v === "string");
  const publicIds = await publicVideoIds(token, ids);
  for (const it of items) {
    const cd = it.contentDetails as Json | undefined;
    const id = typeof cd?.videoId === "string" ? cd.videoId : undefined;
    const at = typeof cd?.videoPublishedAt === "string" ? new Date(cd.videoPublishedAt) : undefined;
    if (!id || !at || Number.isNaN(at.getTime())) continue;
    if (!publicIds.has(id)) continue;
    const recent = now.getTime() - at.getTime() <= TRACK_DAYS * 86400_000;
    if (!recent && store.posts[id]) continue;
    const prev = store.posts[id];
    const reel = prev ? prev.type === "reel" : await isShort(id);
    if (recent) tracked.push({ id, at, reel });
    const fromPt = ptDay(at);
    if (fromPt > toPt) continue;
    const rows = await report(token, { startDate: fromPt, endDate: toPt, filters: `video==${id}` }, VIDEO_METRICS);
    const snaps = cumulativeSnaps(rows, fromPt, toPt, reel);
    if (!Object.keys(snaps).length) continue;
    store.posts[id] = { type: reel ? "reel" : "post", postedAt: at.toISOString(), snaps };
  }
  return liveVideos(token, tracked);
}

async function main(): Promise<void> {
  const tokens = (process.env.YT_REFRESH_TOKEN ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  if (!tokens.length || !process.env.YT_CLIENT_ID || !process.env.YT_CLIENT_SECRET) {
    console.log("insights · 유튜브 OAuth 값(YT_CLIENT_ID·YT_CLIENT_SECRET·YT_REFRESH_TOKEN)이 없어 건너뜁니다");
    return;
  }
  const channels = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channels.json"), "utf8")) as { slug: string; platform: string; url?: string }[];
  const bySlug = new Map(channels.filter((c) => c.platform === "youtube" && !c.slug.startsWith("test-") && !isWorklogChannel(c.slug)).map((c) => [handleOf(c.url), c.slug]));
  const now = new Date();
  const day = insightDay(now);
  let found = 0;
  let written = 0;
  let liveWritten = 0;
  for (const refresh of tokens) {
    const token = await accessToken(refresh);
    if (!token) {
      failed++;
      continue;
    }
    const me = await get(`${DATA}/channels`, { part: "snippet,statistics,contentDetails", mine: "true" }, token);
    for (const ch of ((me?.items as Json[]) ?? [])) {
      found++;
      const handle = String((ch.snippet as Json | undefined)?.customUrl ?? "").toLowerCase();
      const slug = bySlug.get(handle.startsWith("@") ? handle : `@${handle}`);
      if (!slug) continue;
      const store = loadInsights(slug);
      const before = JSON.stringify({ ...store, updatedAt: "" });
      const videos = await collectChannel(token, ch, store, day, now);
      // 지금 값은 Blob에 — 매시간 바뀌어 레포에 커밋하면 회차마다 배포가 돈다. 토큰이 없으면 건너뛴다
      if (videos.length && process.env.BLOB_READ_WRITE_TOKEN) {
        await writeLiveStats(slug, { at: now.toISOString(), videos }).then(() => liveWritten++).catch(() => failed++);
      }
      if (JSON.stringify({ ...store, updatedAt: "" }) === before) continue;
      store.updatedAt = now.toISOString();
      saveInsights(slug, store);
      written++;
    }
  }
  console.log(`insights · 유튜브 채널 ${found}개 중 ${written}개 저장 · 지금 값 ${liveWritten}개 · 요청 성공 ${ok} · 실패 ${failed}`);
}

if (process.argv[1]?.endsWith("channel-insights-youtube.ts")) {
  // 관리자 자동화 화면에 결과를 남긴다 (scripts/step-log.ts). 받은 값이 하나도 없으면 실패로 적는다
  stepLogOn();
  begin("yt")
    .then(main)
    .then(() => end(ok > 0 ? "ok" : "fail"))
    .catch(async (e) => {
      // 성과 값을 못 읽어도 밤 발행은 계속한다
      console.log(`insights · 유튜브 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
      await end("fail");
    });
}
