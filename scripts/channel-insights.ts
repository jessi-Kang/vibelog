/**
 * channel-insights.ts — 밤마다 인스타 성과 값(인사이트)을 읽어 content/channel-insights/<채널>.json에 쌓는다.
 *
 * 채널 페이지의 "성과" 탭이 이 파일을 그린다 (components/channel-insights.tsx). 값은 하루에 한 번씩
 * 날짜별로 남긴다 — 게시물 값은 올린 뒤 누적값이라, 날짜별로 남겨야 올린 뒤 7일 곡선을 그릴 수 있다.
 * Meta는 지난 날의 게시물 값을 돌려주지 않으므로, 오늘 읽지 않은 날은 그 칸이 빈다.
 *
 * 토큰은 GitHub 비밀값 IG_ACCESS_TOKEN(비즈니스 포트폴리오의 시스템 사용자 토큰, 만료 없음)이다.
 * 시스템 사용자에게 할당된 페이지를 따라 연결된 인스타 계정을 모두 찾고, 계정 이름이 content/channels.json의
 * 채널 주소와 같은 채널에 적는다. 채널을 늘릴 때 이 파일과 토큰은 그대로다 (12/12, scripts/insights-probe.ts로 확인).
 *
 * 이 파일의 값은 채널 페이지에 공개되는 값이다. 그래도 Actions 로그에는 개수만 찍는다 — 로그는 화면과 달리
 * 고칠 수 없고, 거절 메시지에 계정 id가 섞여 나온다.
 */
import fs from "node:fs";
import path from "node:path";
import { begin, end, stepLogOn } from "./step-log";
import { shortcode, type ChannelInsights, type PostSnap } from "../lib/channel-insights";
import { isRemovedCode } from "../lib/channel-removed";
import { isWorklogChannel } from "../lib/worklog";

const GRAPH = "https://graph.facebook.com/v27.0";
const OUT_DIR = path.join(process.cwd(), "content", "channel-insights");
/** 올린 뒤 이 날수까지만 게시물 값을 다시 읽는다 — 그 뒤로는 거의 늘지 않고 요청만 는다 */
const TRACK_DAYS = 30;

type Json = Record<string, unknown>;

export const REEL_METRICS = ["views", "reach", "saved", "shares", "likes", "comments", "ig_reels_avg_watch_time", "reels_skip_rate"] as const;
export const FEED_METRICS = ["views", "reach", "saved", "shares", "likes", "comments", "follows", "profile_visits"] as const;

/** 06:00 KST 전 실행은 전날 밤 회차로 친다 — 글 날짜(publishDateKST)와 같은 기준 */
export function insightDay(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000 - 6 * 3600_000).toISOString().slice(0, 10);
}

export function handleOf(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  return url.match(/instagram\.com\/([A-Za-z0-9._]+)/)?.[1]?.toLowerCase();
}

/**
 * 인스타 계정 이름 → 채널 slug. 작업 기록 채널(`<채널>-worklog`)은 짝 채널과 주소가 같아서 빼야 한다 —
 * 넣어 두면 Map에서 뒤에 온 작업 기록이 짝 채널을 덮어, 12/16부터 스터디노트 성과·낱장 사본이
 * 작업 기록 이름의 파일에 쌓이고 스터디노트 성과 탭은 그날 값에서 멈췄다. 인스타를 읽는 밤 단계가 모두 이것을 쓴다.
 */
export function instagramSlugs(channels: { slug: string; platform: string; url?: string }[]): Map<string | undefined, string> {
  return new Map(channels.filter((c) => c.platform === "instagram" && !isWorklogChannel(c.slug)).map((c) => [handleOf(c.url), c.slug]));
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** /insights 응답(data[].values[0].value 또는 total_value.value)을 이름→값으로 */
export function readMetrics(body: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const data = (body as Json | undefined)?.data;
  if (!Array.isArray(data)) return out;
  for (const m of data as Json[]) {
    const name = String(m.name ?? "");
    const tv = num((m.total_value as Json | undefined)?.value);
    const values = m.values as Json[] | undefined;
    const v = tv ?? num(values?.at(-1)?.value);
    if (name && v !== undefined) out[name] = v;
  }
  return out;
}

export function toSnap(m: Record<string, number>): PostSnap {
  const s: PostSnap = {
    views: m.views,
    reach: m.reach,
    saved: m.saved,
    shares: m.shares,
    likes: m.likes,
    comments: m.comments,
    avgWatch: m.ig_reels_avg_watch_time !== undefined ? Math.round(m.ig_reels_avg_watch_time / 100) / 10 : undefined,
    skipRate: m.reels_skip_rate !== undefined ? Math.round(m.reels_skip_rate * 10) / 10 : undefined,
    follows: m.follows,
    profileVisits: m.profile_visits,
  };
  for (const k of Object.keys(s) as (keyof PostSnap)[]) if (s[k] === undefined) delete s[k];
  return s;
}

export function emptyInsights(): ChannelInsights {
  return { updatedAt: "", account: { days: {} }, posts: {} };
}

export function loadInsights(slug: string): ChannelInsights {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUT_DIR, `${slug}.json`), "utf8")) as ChannelInsights;
  } catch {
    return emptyInsights();
  }
}

export function saveInsights(slug: string, data: ChannelInsights): void {
  // 플랫폼에서 지운 게시물은 성과에서도 뺀다 (content/channel-removed.json)
  for (const code of Object.keys(data.posts)) if (isRemovedCode(slug, code)) delete data.posts[code];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, `${slug}.json`), JSON.stringify(data, null, 2) + "\n");
}

// ---- Graph API ----

const token = process.env.IG_ACCESS_TOKEN ?? "";
let ok = 0;
let failed = 0;

async function get(p: string, params: Record<string, string> = {}): Promise<Json | undefined> {
  const res = await fetch(`${GRAPH}/${p}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  if (!res?.ok || !body || body.error) {
    failed++;
    return undefined;
  }
  ok++;
  return body;
}

// 지표를 한꺼번에 물으면 하나만 거절돼도 전부 실패한다 — 묶음이 실패하면 하나씩 다시 묻는다
async function insights(id: string, metrics: readonly string[], extra: Record<string, string> = {}): Promise<Record<string, number>> {
  const all = await get(`${id}/insights`, { metric: metrics.join(","), ...extra });
  if (all) return readMetrics(all);
  const out: Record<string, number> = {};
  for (const m of metrics) Object.assign(out, readMetrics(await get(`${id}/insights`, { metric: m, ...extra })));
  return out;
}

async function collectAccount(ig: Json, store: ChannelInsights, day: string, now: Date): Promise<void> {
  const id = String(ig.id);
  const sec = Math.floor(now.getTime() / 1000);
  const followers = num(ig.followers_count);
  if (followers !== undefined) store.account.followers = followers;

  const week = await insights(id, ["views", "reach", "total_interactions", "accounts_engaged", "likes", "shares", "saves"], {
    period: "day", metric_type: "total_value", since: String(sec - 7 * 86400), until: String(sec),
  });
  store.account.week = { views: week.views, reach: week.reach, interactions: week.total_interactions, engaged: week.accounts_engaged, likes: week.likes, shares: week.shares, saves: week.saves };
  // week는 밤마다 덮이므로 읽은 날짜째도 남긴다 — 성과 탭이 지난 주와 비교한다
  store.account.weeks = { ...store.account.weeks, [day]: store.account.week };
  // 30일 합 (12/19) — 성과 탭의 기간 버튼이 고른다. Meta는 since·until 사이를 30일까지만 받아서 1분 줄여 묻는다.
  // 거절돼도 7일 값은 그대로 쓴다
  try {
    const month = await insights(id, ["views", "reach", "total_interactions", "accounts_engaged", "likes", "shares", "saves"], {
      period: "day", metric_type: "total_value", since: String(sec - 30 * 86400 + 60), until: String(sec),
    });
    if (month.views !== undefined) store.account.month = { views: month.views, reach: month.reach, interactions: month.total_interactions, engaged: month.accounts_engaged, likes: month.likes, shares: month.shares, saves: month.saves };
  } catch (e) {
    console.warn(`30일 합을 읽지 못했습니다: ${(e as Error).message}`);
  }

  // 날짜별 도달 — 지난 7일을 다시 받아 덮는다 (값이 최대 48시간 늦게 잡힌다)
  const reach = await get(`${id}/insights`, { metric: "reach", period: "day", since: String(sec - 7 * 86400), until: String(sec) });
  for (const m of ((reach?.data as Json[]) ?? [])) {
    for (const v of ((m.values as Json[]) ?? [])) {
      const start = typeof v.end_time === "string" ? new Date(v.end_time) : undefined;
      const value = num(v.value);
      if (!start || value === undefined) continue;
      // end_time은 이름과 달리 Meta 하루(미국 서부 자정부터 24시간)가 시작한 시각이다 — KST 오후 5시부터 다음 날 오후 5시까지.
      // 12/11 새벽에 올린 게시물의 도달이 12/10 칸에 잡혀 확인했다. 그 하루가 끝나는 KST 날짜로 적는다
      const d = new Date(start.getTime() + 33 * 3600_000).toISOString().slice(0, 10);
      store.account.days[d] = { ...store.account.days[d], reach: value };
    }
  }
  if (followers !== undefined) store.account.days[day] = { ...store.account.days[day], followers };

  const media = await get(`${id}/media`, { fields: "id,media_product_type,timestamp,permalink", limit: "50" });
  for (const m of ((media?.data as Json[]) ?? [])) {
    const code = shortcode(m.permalink);
    const postedAt = typeof m.timestamp === "string" ? new Date(m.timestamp).toISOString() : undefined;
    if (!code || !postedAt) continue;
    if (now.getTime() - new Date(postedAt).getTime() > TRACK_DAYS * 86400_000) continue;
    const reel = m.media_product_type === "REELS";
    const snap = toSnap(await insights(String(m.id), reel ? REEL_METRICS : FEED_METRICS));
    if (!Object.keys(snap).length) continue;
    const post = store.posts[code] ?? { type: reel ? "reel" : "post", postedAt, snaps: {} };
    // 읽은 시각을 같이 적는다 — 같은 밤 백업 회차가 같은 값을 읽었으면 처음 시각을 지켜 파일이 바뀌지 않게 한다
    const prev = post.snaps[day];
    const same = prev && JSON.stringify({ ...prev, at: undefined }) === JSON.stringify({ ...snap, at: undefined });
    post.snaps[day] = { ...snap, at: same && prev.at ? prev.at : now.toISOString() };
    store.posts[code] = post;
  }
}

async function main(): Promise<void> {
  if (!token) {
    console.log("insights · IG_ACCESS_TOKEN이 없어 건너뜁니다");
    return;
  }
  const channels = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channels.json"), "utf8")) as { slug: string; platform: string; url?: string }[];
  const bySlug = instagramSlugs(channels);
  const pages = await get("me/accounts", { fields: "instagram_business_account{id,username,followers_count}" });
  const igs = ((pages?.data as Json[]) ?? []).map((p) => p.instagram_business_account as Json | undefined).filter((x): x is Json => !!x);
  const now = new Date();
  const day = insightDay(now);
  let written = 0;
  for (const ig of igs) {
    const slug = bySlug.get(String(ig.username ?? "").toLowerCase());
    if (!slug) continue;
    const store = loadInsights(slug);
    const before = JSON.stringify({ ...store, updatedAt: "" });
    await collectAccount(ig, store, day, now);
    // 같은 밤의 백업 회차는 값이 그대로인 때가 많다 — 바뀐 것이 없으면 파일을 건드리지 않아 빈 커밋을 막는다
    if (JSON.stringify({ ...store, updatedAt: "" }) === before) continue;
    store.updatedAt = now.toISOString();
    saveInsights(slug, store);
    written++;
  }
  console.log(`insights · 인스타 계정 ${igs.length}개 중 채널 ${written}개 저장 · 요청 성공 ${ok} · 실패 ${failed}`);
}

if (process.argv[1]?.endsWith("channel-insights.ts")) {
  // 관리자 자동화 화면에 결과를 남긴다 (scripts/step-log.ts). 받은 값이 하나도 없으면 실패로 적는다
  stepLogOn();
  begin("ig")
    .then(main)
    .then(() => end(ok > 0 ? "ok" : "fail"))
    .catch(async (e) => {
      // 성과 값을 못 읽어도 밤 발행은 계속한다
      console.log(`insights · 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
      await end("fail");
    });
}
