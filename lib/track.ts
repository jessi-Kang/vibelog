/**
 * 방문 행동 기록 (12/19) — 브라우저 쪽. 쌓은 이벤트를 모아 /api/track으로 보낸다.
 *
 * 외부 분석 서비스에 보내지 않고 이 사이트의 DB(Neon, lib/track-db.ts)에 쌓는다. 방문자를 구분하는 값은
 * 탭을 닫으면 지워지는 무작위 번호(sessionStorage) 하나뿐이고 쿠키·기기에 남는 번호를 만들지 않는다 —
 * 그래서 재방문은 셀 수 없다. 메일·이름·댓글·검색어 원문은 보내지 않는다(검색은 글자 수만).
 *
 * 화면 코드는 두 가지로 기록한다.
 *  ① 카드·링크 줄에 `data-ev="자리"`·`data-ev-id="대상"`을 달면 components/tracker.tsx가 노출(imp)과
 *     클릭(click)을 같이 적는다 — 자리별 CTR = click ÷ imp. 탭처럼 노출을 셀 뜻이 없는 것은 `data-ev-imp="0"`.
 *  ② 팝업 재생·공유·검색·언어처럼 클릭 한 번으로 끝나지 않는 일은 `track(이름, 값)`을 부른다.
 * 이벤트 이름은 lib/track-events.ts 목록에 있는 것만 서버가 받는다.
 */
import { EVENT_NAMES, type EventName } from "@/lib/track-events";

type Props = Record<string, string | number | boolean>;
type Queued = { n: EventName; p: string; t: number; v: Props };

const QUEUE: Queued[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let sidCache: string | null = null;

const OWN = "vl-own";

/** 관리자로 로그인한 적이 있는 브라우저인가 */
export function ownBrowser(): boolean {
  try {
    return localStorage.getItem(OWN) === "1";
  } catch {
    return false;
  }
}

/**
 * 관리자로 확인되면 부른다 (components/notify-bell.tsx) — 이 브라우저에 표시를 남겨 로그아웃한 뒤에도 세지 않는다 (12/30).
 * 서버는 로그인한 요청만 뺐기 때문에 로그인이 풀린 채 둘러본 것이 방문으로 쌓였다. 표시는 관리자의 브라우저에만 남고
 * 방문자에게는 아무것도 남기지 않는다. 이 탭의 방문 번호도 한 번 보내 로그인 전에 쌓인 줄을 뺀다.
 */
export function markOwn(): void {
  try {
    localStorage.setItem(OWN, "1");
    QUEUE.length = 0;
    if (sessionStorage.getItem("vl-own-sent")) return;
    sessionStorage.setItem("vl-own-sent", "1");
    fetch("/api/track", { method: "POST", body: JSON.stringify({ s: sessionId(), e: [] }), keepalive: true, headers: { "content-type": "text/plain" } }).catch(() => {});
  } catch {
    // 저장소를 못 쓰는 브라우저 — 로그인한 동안은 서버가 거른다
  }
}

function disabled(): boolean {
  if (typeof window === "undefined") return true;
  // 녹화기(Playwright)·자동 브라우저는 세지 않는다 — 쇼츠 화면 녹화가 사이트를 돈다
  if (navigator.webdriver) return true;
  if (ownBrowser()) return true;
  const path = location.pathname;
  return path === "/private" || path.startsWith("/private/");
}

/** 탭 하나의 방문 번호 — 탭을 닫으면 사라진다 */
export function sessionId(): string {
  if (sidCache) return sidCache;
  try {
    const saved = sessionStorage.getItem("vl-sid");
    if (saved && /^[a-z0-9]{12}$/.test(saved)) return (sidCache = saved);
    const fresh = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
    sessionStorage.setItem("vl-sid", fresh);
    return (sidCache = fresh);
  } catch {
    // 저장소를 못 쓰는 브라우저는 페이지마다 새 번호가 된다
    sidCache ??= Math.random().toString(36).slice(2, 14).padEnd(12, "0");
    return sidCache;
  }
}

/** 이 방문(탭)에서 처음 부르는가 — 들어온 곳은 첫 페이지에서 한 번만 적는다 */
export function firstInSession(): boolean {
  try {
    if (sessionStorage.getItem("vl-started")) return false;
    sessionStorage.setItem("vl-started", "1");
    return true;
  } catch {
    return false;
  }
}

function clean(v: Props | undefined): Props {
  const out: Props = {};
  if (!v) return out;
  for (const [k, val] of Object.entries(v).slice(0, 10)) {
    if (typeof val === "string") out[k] = val.slice(0, 120);
    else if (typeof val === "number" && Number.isFinite(val)) out[k] = Math.round(val * 100) / 100;
    else if (typeof val === "boolean") out[k] = val;
  }
  return out;
}

export function flush(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!QUEUE.length) return;
  const body = JSON.stringify({ s: sessionId(), e: QUEUE.splice(0, 40) });
  // 페이지를 떠날 때도 가도록 sendBeacon — 글자로 보내 미리 묻는 요청(preflight)이 없게 한다
  const sent = navigator.sendBeacon?.("/api/track", new Blob([body], { type: "text/plain" }));
  if (!sent) fetch("/api/track", { method: "POST", body, keepalive: true, headers: { "content-type": "text/plain" } }).catch(() => {});
  if (QUEUE.length) flush();
}

/** path를 주지 않으면 지금 주소 — 페이지를 옮긴 뒤 앞 페이지의 떠나기를 적을 때만 준다 */
export function track(name: EventName, props?: Props, path?: string): void {
  if (disabled() || !EVENT_NAMES.includes(name)) return;
  QUEUE.push({ n: name, p: (path ?? location.pathname).slice(0, 200), t: Date.now(), v: clean(props) });
  if (QUEUE.length >= 20) flush();
  else timer ??= setTimeout(flush, 4000);
}

/** 카드·링크 줄에 다는 자리 표시 — 노출·클릭을 components/tracker.tsx가 적는다. imp=false면 클릭만 */
export function ev(at: string, id: string, imp = true): Record<string, string> {
  return { "data-ev": at, "data-ev-id": id.slice(0, 120), ...(imp ? {} : { "data-ev-imp": "0" }) };
}
