/**
 * channel-search.ts — 채널 프로필의 구글 검색 성과를 Search Console API로 읽어 content/channel-search/<채널>.json에 적는다 (12/16).
 *
 * Search Console이 2026-12-09부터 크리에이터 프로필 리소스(`sc-creator-profile:`)도 API로 준다. 토큰 하나(GSC_REFRESH_TOKEN,
 * Search Console에 들어가는 구글 계정이 webmasters.readonly로 허락한 것)로 그 계정의 리소스 목록을 받아, 플랫폼과 계정 이름이
 * content/channels.json의 채널 주소와 맞는 것만 읽는다 — 채널이 늘어도 토큰을 다시 받지 않는다. OAuth 클라이언트는 유튜브 성과와
 * 같은 것(YT_CLIENT_ID·YT_CLIENT_SECRET)을 쓴다. 비용은 없다(무료 할당량 안). 새벽 4시 실행이 성과 단계 뒤에 부르고,
 * 손으로는 search-insights.yml. 로그에는 개수만 찍는다(Actions 로그는 공개다).
 *
 * 검색어는 공개 레포에 적히므로 안전 검사(모양 규칙)에 걸린 것은 뺀다. Search Console은 드물게 나온 검색어를 처음부터 주지 않는다.
 */
import fs from "node:fs";
import path from "node:path";
import { begin, end, stepLogOn } from "./step-log";
import { shortcode } from "../lib/channel-insights";
import type { ChannelSearch, SearchSums } from "../lib/channel-search";
import { checkSafetyMany } from "./safety";

const API = "https://searchconsole.googleapis.com/webmasters/v3";
const OUT_DIR = path.join(process.cwd(), "content", "channel-search");
const DAYS = 180;
const WINDOW = 28;
const TYPES = ["web", "image", "video", "discover"] as const;

type Json = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const ptToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

let ok = 0;
let failed = 0;

async function accessToken(): Promise<string | undefined> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.YT_CLIENT_ID ?? "", client_secret: process.env.YT_CLIENT_SECRET ?? "", refresh_token: process.env.GSC_REFRESH_TOKEN ?? "", grant_type: "refresh_token" }),
  }).catch(() => undefined);
  const body = (await res?.json().catch(() => undefined)) as Json | undefined;
  return typeof body?.access_token === "string" ? body.access_token : undefined;
}

async function call(token: string, url: string, body?: Json): Promise<Json | undefined> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => undefined);
  if (!res?.ok) {
    failed++;
    if (res) console.log(`search · 요청 실패 ${res.status}`);
    return undefined;
  }
  ok++;
  return (await res.json().catch(() => undefined)) as Json | undefined;
}

/** 리소스 이름에서 플랫폼·계정 — platformProperty가 없으면 이름에서 읽는다 */
export function profileOf(site: Json): { platform: string; handle: string } | undefined {
  const url = String(site.siteUrl ?? "");
  if (!url.startsWith("sc-creator-profile:")) return undefined;
  const pp = site.platformProperty as Json | undefined;
  const rest = url.slice("sc-creator-profile:".length);
  const fromUrl = rest.split("/").filter(Boolean).at(-1) ?? "";
  const platform = typeof pp?.platform === "string" ? pp.platform : rest.includes("instagram.com") ? "instagram" : rest.includes("youtube.com") ? "youtube" : "";
  const handle = (typeof pp?.handle === "string" && pp.handle ? pp.handle : fromUrl).replace(/^@/, "").toLowerCase();
  return platform && handle ? { platform, handle } : undefined;
}

/** 채널 주소의 계정 이름 */
export function channelHandle(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  return url.match(/(?:instagram\.com|youtube\.com|tiktok\.com|x\.com)\/@?([A-Za-z0-9._-]+)/)?.[1]?.toLowerCase();
}

const sums = (r: Json): SearchSums => {
  const impressions = num(r.impressions);
  const s: SearchSums = { clicks: num(r.clicks), impressions };
  if (impressions > 0 && num(r.position) > 0) s.position = Math.round(num(r.position) * 10) / 10;
  return s;
};

async function query(token: string, site: string, body: Json): Promise<Json[]> {
  const res = await call(token, `${API}/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { rowLimit: 1000, ...body });
  return (res?.rows as Json[] | undefined) ?? [];
}

async function collect(token: string, site: string): Promise<ChannelSearch | undefined> {
  const today = ptToday();
  const dayRows = await query(token, site, { startDate: addDays(today, -DAYS), endDate: today, dimensions: ["date"] });
  const days = dayRows.map((r) => ({ date: String((r.keys as unknown[])[0]), ...sums(r) })).sort((a, b) => a.date.localeCompare(b.date));
  // 28일 창은 값이 있는 마지막 날에서 거꾸로 센다 (Search Console 값은 2–3일 늦게 굳는다)
  const to = days.at(-1)?.date ?? addDays(today, -3);
  const from = addDays(to, -(WINDOW - 1));
  const range = { startDate: from, endDate: to };
  const total = (await query(token, site, range))[0];
  const types: Record<string, SearchSums> = {};
  for (const t of TYPES) {
    const r = (await query(token, site, { ...range, type: t }))[0];
    if (r && num(r.impressions) > 0) types[t] = sums(r);
  }
  const qRows = (await query(token, site, { ...range, dimensions: ["query"], rowLimit: 50 })).map((r) => ({ query: String((r.keys as unknown[])[0]), ...sums(r) }));
  const verdicts = await checkSafetyMany(qRows.map((q) => q.query));
  const queries = qRows.filter((_, i) => !verdicts[i]?.flags.length).sort((a, b) => b.impressions - a.impressions).slice(0, 20);
  const pages = (await query(token, site, { ...range, dimensions: ["page"], rowLimit: 100 }))
    .map((r) => {
      const url = String((r.keys as unknown[])[0]);
      const code = shortcode(url);
      return { url, ...(code ? { code } : {}), ...sums(r) };
    })
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 50);
  if (!days.length && !total) return undefined;
  return {
    updatedAt: new Date().toISOString(),
    property: site,
    window: { from, to, ...(total ? sums(total) : { clicks: 0, impressions: 0 }) },
    types,
    days,
    queries,
    pages,
  };
}

async function main(): Promise<void> {
  if (!process.env.GSC_REFRESH_TOKEN || !process.env.YT_CLIENT_ID || !process.env.YT_CLIENT_SECRET) {
    console.log("search · Search Console 값(GSC_REFRESH_TOKEN·YT_CLIENT_ID·YT_CLIENT_SECRET)이 없어 건너뜁니다");
    return;
  }
  const token = await accessToken();
  if (!token) {
    console.log("search · 토큰을 받지 못했습니다 — GSC_REFRESH_TOKEN을 다시 받아야 합니다");
    return;
  }
  const channels = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "channels.json"), "utf8")) as { slug: string; platform: string; url?: string }[];
  // 작업 기록 채널은 짝 채널과 주소가 같아 빼고, 시험 채널도 뺀다
  const targets = channels.filter((c) => !c.slug.startsWith("test-") && !c.slug.endsWith("-worklog"));
  const sites = ((await call(token, `${API}/sites`))?.siteEntry as Json[] | undefined) ?? [];
  const profiles = sites.map((s) => ({ site: String(s.siteUrl ?? ""), p: profileOf(s) })).filter((x) => x.p);
  let written = 0;
  let matched = 0;
  let empty = 0;
  for (const { site, p } of profiles) {
    const ch = targets.find((c) => c.platform === p!.platform && channelHandle(c.url) === p!.handle);
    if (!ch) continue;
    matched++;
    const data = await collect(token, site);
    if (!data) {
      empty++;
      continue;
    }
    const file = path.join(OUT_DIR, `${ch.slug}.json`);
    let before = "";
    try {
      before = JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), updatedAt: "" });
    } catch {}
    if (before === JSON.stringify({ ...data, updatedAt: "" })) continue;
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
    written++;
  }
  console.log(`search · 리소스 ${sites.length}개 · 크리에이터 프로필 ${profiles.length}개 · 채널과 맞춘 것 ${matched}개(노출 없음 ${empty}개) · 저장 ${written}개 · 요청 성공 ${ok} · 실패 ${failed}`);
}

if (process.argv[1]?.endsWith("channel-search.ts")) {
  // 관리자 자동화 화면에 결과를 남긴다 (scripts/step-log.ts). 받은 값이 하나도 없으면 실패로 적는다
  stepLogOn();
  begin("gs")
    .then(main)
    .then(() => end(ok > 0 ? "ok" : "fail"))
    .catch(async (e) => {
      // 성과 값을 못 읽어도 밤 발행은 계속한다
      console.log(`search · 실패: ${e instanceof Error ? e.message.slice(0, 120) : "알 수 없음"}`);
      await end("fail");
    });
}
