/**
 * 방문 행동 기록 받기 (12/19) — lib/track.ts가 모아 보낸 이벤트를 events 표에 쌓는다.
 *
 * 같은 사이트에서 온 요청만, 목록(lib/track-events.ts)에 있는 이름만, 정해 둔 크기 안에서만 받는다.
 * 관리자로 로그인한 방문과 봇은 세지 않는다. 받은 내용은 로그에 남기지 않는다(로그는 공개다).
 * 언제나 204로 답한다 — 이 응답을 기다리는 화면은 없고, 실패를 알려도 방문자가 할 일이 없다.
 */
import { hasDb } from "@/lib/db";
import { viewer } from "@/lib/session";
import { insertEvents, pruneEvents, skipVisit, type EventRow } from "@/lib/track-db";
import { EVENT_NAMES } from "@/lib/track-events";

export const dynamic = "force-dynamic";

const MAX_BODY = 16_000;
const MAX_EVENTS = 40;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|playwright|puppeteer|phantom|facebookexternalhit|embedly|curl|wget|python|node-fetch|axios/i;
const NAMES = new Set<string>(EVENT_NAMES);
const done = new Response(null, { status: 204 });

function fromHere(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin) return origin === new URL(req.url).origin;
  // 일부 브라우저는 sendBeacon에 Origin을 붙이지 않는다 — 그때는 브라우저가 붙이는 출처 표시를 본다
  return req.headers.get("sec-fetch-site") === "same-origin";
}

function cleanProps(v: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, val] of Object.entries(v).slice(0, 10)) {
    if (!/^[a-z_]{1,20}$/.test(k)) continue;
    if (typeof val === "string") out[k] = val.slice(0, 120);
    else if (typeof val === "number" && Number.isFinite(val)) out[k] = val;
    else if (typeof val === "boolean") out[k] = val;
  }
  return out;
}

export async function POST(req: Request) {
  if (!hasDb()) return done.clone();
  if (!fromHere(req)) {
    // 출처가 어긋나 버린 요청 — 운영에서 기록이 쌓이지 않을 때 이 줄로 이유를 본다 (주소의 출처만 남긴다)
    console.warn("track: 다른 출처라 버림", req.headers.get("origin") ?? "-", new URL(req.url).origin, req.headers.get("sec-fetch-site") ?? "-");
    return done.clone();
  }
  if (BOT.test(req.headers.get("user-agent") ?? "")) return done.clone();
  const text = await req.text().catch(() => "");
  if (!text || text.length > MAX_BODY) return done.clone();
  let body: { s?: unknown; e?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return done.clone();
  }
  const sid = typeof body.s === "string" && /^[a-z0-9]{12}$/.test(body.s) ? body.s : null;
  if (!sid || !Array.isArray(body.e)) return done.clone();

  // 관리자 방문은 세지 않는다 — 화면을 고치며 여는 횟수가 방문자 수보다 많다. 로그인하기 전에 같은 탭에서 쌓인
  // 줄도 빠지게 방문 번호를 적어 둔다 (12/30)
  const me = await viewer().catch(() => null);
  if (me?.isAdmin) {
    await skipVisit(sid).catch((e) => console.error("track: 관리자 방문을 빼지 못함", e instanceof Error ? e.message.slice(0, 200) : "unknown"));
    return done.clone();
  }

  const now = Date.now();
  const rows: EventRow[] = [];
  for (const e of body.e.slice(0, MAX_EVENTS)) {
    if (!e || typeof e !== "object") continue;
    const { n, p, t, v } = e as Record<string, unknown>;
    if (typeof n !== "string" || !NAMES.has(n)) continue;
    if (typeof p !== "string" || !p.startsWith("/") || p.startsWith("/private")) continue;
    // 브라우저 시계가 틀릴 수 있어 받은 시각 앞뒤 하루를 넘으면 받은 시각으로 적는다
    const at = typeof t === "number" && Math.abs(t - now) < 86_400_000 ? new Date(t) : new Date(now);
    rows.push({ sid, name: n, path: p.slice(0, 200), at, props: cleanProps(v) });
  }
  try {
    await insertEvents(rows);
    if (Math.random() < 0.005) await pruneEvents();
  } catch (e) {
    // DB가 잠깐 안 되면 그 묶음은 버린다 — 이유는 함수 로그에만 남긴다(값은 남기지 않는다)
    console.error("track: 기록을 넣지 못함", e instanceof Error ? e.message.slice(0, 200) : "unknown");
  }
  return done.clone();
}
