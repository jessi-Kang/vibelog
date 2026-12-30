/**
 * stage-plan.ts — 움직임 연출(무대)의 계약과 배치 계산. **타입과 순수 함수만** 둔다 (video/가 브라우저용으로 번들한다).
 *
 * 쇼츠가 화면 녹화나 그림 한 장을 띄워 두고 한 문장(4–6초)을 말해 심심했고, 녹화가 문장과 맞지 않는 화면을
 * 잡는 일이 잦았다. 12/20 편을 손으로 짠 움직임 연출판이 승인되어(12/22) 앞으로의 쇼츠도 같은 방식으로 만든다:
 *   - 대본이 문장마다 그릴 부품(문서·브라우저·서버…)과, 부품이 무엇을 할지(들어옴·보냄·확대…)를 **그 문장의 단어**에
 *     묶어 적는다 (`ShortsLine.stage`).
 *   - 배치·크기·가운데 맞춤·연결선 경로는 이 파일이 정한다. 대본은 좌표를 모른다.
 *   - 렌더(video/src/Stage.tsx)는 여기서 계산한 상태를 그리기만 한다.
 *   - 검사(`stageProblems`)는 같은 계산으로 잘림·가운데 어긋남·자막 자리 침범·겹침을 프레임마다 본다.
 *
 * 화면 규칙 (12/22 시안 검수에서 정한 것):
 *   물건이 화면 중간에서 잘려 보이지 않는다, 여러 물건은 묶음째 가운데, 자막 자리(STAGE.bottom 아래)를 덮지 않는다,
 *   키우고 줄여도 테두리·선 굵기는 그대로(치수를 곱하고 transform scale을 쓰지 않는다),
 *   연결선은 직각선 + 둥근 모서리 + 같은 굵기 실선.
 */
import type { ShortsLine, ShortsScript, ShortsTiming } from "./shorts-types";

/** 무대 부품 — 그리는 모양이 정해져 있다. 새 종류는 Stage.tsx 그림과 BASE 치수를 같이 더한다 */
export const STAGE_KINDS = [
  "doc", // 문서 한 장
  "browser", // 사이트 화면
  "phone", // 폰 화면 (영상·앱)
  "server", // 서버 랙
  "box", // 서랍·저장소 (잠글 수 있다)
  "cookie", // 브라우저 쿠키 — 창 안에 쿠키 그림과 담는 칸이 있다 (store로 담는다)
  "table", // 표 (헤더 + 줄)
  "clock", // 시계 고리 (숫자를 셀 수 있다)
  "question", // 물음표 원
  "user", // 사람
  "chart", // 막대그래프
  "code", // 코드 창
  "card", // 글자 카드 — label을 크게 쓴다
] as const;
/** shot은 실제 화면에서 오려 낸 조각이다 — 캡처를 찍은 쪽이 자리를 넣으므로 대본이 고르는 목록(STAGE_KINDS)에는 없다 */
export type StageKind = (typeof STAGE_KINDS)[number] | "shot";

/** 캡처에서 오려 낼 자리 — 단위는 캡처의 화면 폭(iw) 기준 px */
export interface StageCrop {
  img: string;
  iw: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** 조각 안에서 테두리를 두를 자리. row면 목록의 그 줄이라 처음부터 두르고, 글자면 문서가 닿거나 mark 동작이 있을 때 두른다 */
  spot?: { x: number; y: number; w: number; h: number; /** 켜질 때 커지며 차지할 자리 */ to?: { x: number; y: number; w: number; h: number }; row?: boolean; /** 글자 둘레 여백과 그 자리에 칠할 바탕색 */ pad?: number; bg?: string };
}

/** 그 언어의 조각 */
export const cropOf = (it: StageItem, lang: "ko" | "en"): StageCrop | undefined => (lang === "en" ? (it.cropEn ?? it.crop) : it.crop);

export const STAGE_ACTIONS = [
  "enter", // 들어온다 (다른 부품은 비켜서 묶음이 가운데에 다시 선다)
  "exit", // 나간다
  "send", // item에서 to로 작은 문서가 직각 연결선을 따라 날아간다 (선은 남는다)
  "reject", // item에서 to로 보낸 문서가 to 앞의 벽에 부딪혀 물러나며 사라진다 (받지 않음·막힘)
  "focus", // item이 화면을 채울 만큼 커지고 나머지는 물러난다
  "mark", // item 테두리가 강조색으로 바뀐다
  "count", // item(clock·card)의 숫자가 0에서 value까지 올라간다 — label의 #이 숫자 자리
  "lock", // item(box)에 자물쇠가 찍힌다
  "solve", // item(box)의 문제가 풀린다 — 체크가 그어지고 자물쇠가 열린다 (풀어야 한다·통과한다)
  "store", // item이 to 안으로 들어가 담긴다 (저장·보관) — 담긴 부품은 to와 함께 움직이고 함께 나간다
  "erase", // 담긴 item에 줄이 그어지고 지워진다 (지운다·지우라고 한다)
  "fill", // item 안이 채워진다 (문서 마지막 줄이 그어짐, 표 줄이 차오름, 차트 막대가 오름, 체크 표시)
  "scroll", // item(browser·table·phone) 안 내용이 위로 내려간다
] as const;
export type StageAction = (typeof STAGE_ACTIONS)[number];

export interface StageItem {
  /** 같은 id는 다음 문장으로 그대로 이어진다 — 같은 물건이 다시 들어오지 않는다 */
  id: string;
  kind: StageKind;
  /** 부품 아래(card는 안) 짧은 글자 — 6자 안팎. count면 #이 숫자 자리 ("#분") */
  label?: string;
  labelEn?: string;
  /** kind가 shot일 때 그릴 조각 */
  crop?: StageCrop;
  /** 영어 화면에서 오려 낸 조각 — 없으면 crop을 쓴다 */
  cropEn?: StageCrop;
  /** kind가 shot일 때 어느 화면의 어느 카드인지 — 카드에 보이는 글자로 적는다 (scripts/capture.ts가 찍는다) */
  src?: { path: string; find: string; findEn?: string; /** 카드 안에서 바뀌는 글자 */ mark?: string; markEn?: string };
  /** 처음부터 이 부품 안에 담겨 있다 — 그 부품이 들어올 때 같이 들어온다 */
  in?: string;
}

export interface StageBeat {
  /** 이 동작이 일어날 ko 문장의 단어 (문장에 있는 단어 그대로) */
  at: string;
  /** en 문장의 단어 — 없으면 ko 단어의 문장 안 위치 비율로 옮긴다 */
  atEn?: string;
  do: StageAction;
  item: string;
  /** send·reject의 도착 부품, store의 담길 부품, enter의 나오는 부품 */
  to?: string;
  /** count의 마지막 숫자 */
  value?: number;
}

export interface ShortsStage {
  items: StageItem[];
  beats?: StageBeat[];
  /** 부품을 늘어놓는 방향 — 없으면 블록 안에서 가로·세로를 번갈아 둔다(넷은 늘 2×2) */
  layout?: "row" | "column";
}

const SENDS = new Set<string>(["send", "reject"]);
/** to가 꼭 있어야 하는 동작 */
const NEEDS_TO = new Set<string>([...SENDS, "store"]);
/** 줄이 그어지는 시간 — 다 그어진 뒤 작아지며 사라진다 */
export const STRIKE_SEC = 0.35;
/** 담긴 부품의 자리 — 담은 부품의 윗줄과 쿠키 그림을 피해 가운데보다 아래 */
const SLOT_Y: Partial<Record<StageKind, number>> = { cookie: 0.17, browser: 0.14, code: 0.06, box: 0 };
export const slotRect = (h: Rect, kind: StageKind): Rect => ({ x: h.x, y: h.y + h.h * (SLOT_Y[kind] ?? 0.08), w: h.w * 0.7, h: (h.w * 0.7 * 150) / 360 });

/* ---------- 무대 치수 ---------- */

/** 무대가 쓰는 화면 칸 — 위는 헤더(88–150) 아래, 아래는 자막 자리 위 */
export const STAGE = { left: 60, right: 1020, top: 250, bottom: 1450, cx: 540, cy: 880 } as const;
/** 부품 기본 치수(배율 1) */
export const BASE: Record<StageKind, { w: number; h: number }> = {
  doc: { w: 220, h: 280 },
  browser: { w: 440, h: 340 },
  phone: { w: 200, h: 380 },
  server: { w: 230, h: 270 },
  box: { w: 300, h: 220 },
  cookie: { w: 420, h: 340 },
  table: { w: 440, h: 360 },
  clock: { w: 280, h: 280 },
  question: { w: 230, h: 230 },
  user: { w: 200, h: 230 },
  chart: { w: 360, h: 270 },
  code: { w: 420, h: 300 },
  card: { w: 360, h: 150 },
  shot: { w: 640, h: 280 },
};
export const LABEL_H = 48;
export const LABEL_GAP = 22;
/** 묶음 사이 간격 — 연결선이 지나갈 자리 */
export const GAP_ROW = 150;
export const GAP = GAP_ROW;
/** 둘만 있을 때는 사이를 넓혀 오가는 문서·X가 들어갈 자리를 둔다 */
const GAP_PAIR = 220;
const GAP_TIGHT = 90;
/** 개수마다 키울 수 있는 상한 — 하나면 크게, 넷이면 작게 */
const MAX_SCALE = [0, 1.9, 1.6, 1.25, 1.05];
/** 테두리가 머리카락처럼 보이지 않게 부품은 이보다 작아지지 않는다 */
export const MIN_SCALE = 0.55;
/** 움직임 길이(초) — 빠르게 붙고 천천히 멈춘다 */
export const MOVE_SEC = 0.55;
/** 보낸 문서가 도착하는 때(선 그리기 0.3초 + 가는 시간 1.1초) */
export const SEND_SEC = 1.4;
export const COUNT_SEC = 0.9;

export interface Rect {
  x: number; // 가운데
  y: number;
  w: number; // 부품 몸통
  h: number;
}

/**
 * 동작 하나를 알아보는 데 드는 시간(초). step은 다음 동작이 시작해도 되는 때, done은 다 끝나는 때.
 * 영어는 동사와 물건 이름이 문장 끝에 붙어 나와, 단어 시각대로만 움직이면 동작 셋이 1초 안에 겹쳐 지나가고
 * 마지막 동작이 끝나기도 전에 다음 문장으로 넘어갔다 (12/22)
 */
const PACE: Record<StageAction, { step: number; done: number }> = {
  enter: { step: 0.8, done: 0.65 },
  exit: { step: 0, done: 0.3 },
  send: { step: 1.2, done: SEND_SEC + 0.2 },
  reject: { step: 1.8, done: 1.9 },
  focus: { step: 0.8, done: 0.7 },
  mark: { step: 0.8, done: 0.5 },
  count: { step: 0.9, done: COUNT_SEC },
  lock: { step: 0.9, done: 0.6 },
  solve: { step: 1.3, done: 1.3 },
  store: { step: 1.0, done: 0.7 },
  erase: { step: 1.0, done: 0.7 },
  fill: { step: 0.8, done: 0.8 },
  scroll: { step: 0.8, done: 0.9 },
};
/** 마지막 동작이 끝난 뒤 그 모습을 보는 시간. 0.7초로는 다 본 순간 다음 문장이 시작해 급했다 (12/22) */
const SETTLE_SEC = 1.0;
/** 말보다 이만큼까지만 앞서 움직인다 — 더 앞서면 말과 화면이 따로 논다. 모자란 시간은 문장 뒤 쉼으로 채운다(holdGaps) */
const EARLY_MAX = 0.7;
/** 나가는 부품이 새 부품을 기다리는 시간의 상한 */
const SWAP_SEC = 1.5;

const c01 = (p: number) => Math.min(1, Math.max(0, p));
export const glide = (p: number) => 1 - Math.pow(1 - c01(p), 3.6);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const lerpRect = (a: Rect, b: Rect, p: number): Rect => ({
  x: lerp(a.x, b.x, p),
  y: lerp(a.y, b.y, p),
  w: lerp(a.w, b.w, p),
  h: lerp(a.h, b.h, p),
});

/** 글자 폭 어림(한글 1, 영문 0.55) — 라벨이 부품보다 넓으면 그 폭을 묶음 폭에 넣는다 */
export function labelWidth(text: string | undefined, px = 34): number {
  if (!text) return 0;
  let u = 0;
  for (const ch of text) u += /[\u3131-\uD79D]/.test(ch) ? 1 : /[A-Z0-9]/.test(ch) ? 0.66 : 0.55;
  return u * px + 8;
}

function itemLabel(it: StageItem, lang: "ko" | "en"): string | undefined {
  return lang === "en" ? it.labelEn ?? it.label : it.label;
}

/** 보이는 부품들을 한 줄(넷이면 2×2)로 놓고 묶음째 가운데에 둔다 */
/** 글자 카드 — 글자 크기는 카드 높이의 비율, 폭은 글자 폭에 양옆 여백을 더한다.
 * 폭을 정해 두던 때는 "갱신일 12/20"이 카드를 가득 채워 테두리에 닿을 듯했다 */
export const CARD_FONT = 0.34;
export const CARD_PAD = 0.5;
export function baseOf(it: StageItem, lang: "ko" | "en", value?: number): { w: number; h: number } {
  const b = BASE[it.kind];
  const crop = cropOf(it, lang);
  if (it.kind === "shot" && crop) return { w: b.w, h: (b.w * crop.h) / crop.w };
  if (it.kind !== "card") return b;
  const raw = itemLabel(it, lang) ?? "";
  // 숫자가 올라가는 카드는 끝 값의 자릿수로 잰다 — 올라가는 동안 폭이 바뀌지 않는다
  const text = raw.includes("#") ? raw.replace("#", value != null ? String(value) : "00") : raw;
  const font = b.h * CARD_FONT;
  const textW = labelWidth(text, font) - 8;
  return { w: Math.max(b.w, textW + 2 * CARD_PAD * b.h), h: b.h };
}

export function layoutRow(items: StageItem[], lang: "ko" | "en", wide = true): Map<string, Rect> {
  const out = new Map<string, Rect>();
  const n = items.length;
  if (!n) return out;
  // 문서가 오가지 않는 문장은 부품을 붙여 둔다 — 넓게 벌리면 함께 일하는 물건이 따로 떨어져 보였다
  const GAP = !wide ? GAP_TIGHT : n === 2 ? GAP_PAIR : GAP_ROW;
  const grid = n === 4;
  const cols = grid ? [items.slice(0, 2), items.slice(2)] : [items];
  const unitW = (row: StageItem[]) =>
    row.reduce((s, it) => s + Math.max(baseOf(it, lang).w, it.kind === "card" ? 0 : labelWidth(itemLabel(it, lang))), 0);
  const fullH = (it: StageItem) => baseOf(it, lang).h + (itemLabel(it, lang) && it.kind !== "card" ? LABEL_GAP + LABEL_H : 0);
  const avail = STAGE.right - STAGE.left;
  let s = MAX_SCALE[Math.min(4, n)];
  for (const row of cols) {
    const gaps = GAP * (row.length - 1);
    s = Math.min(s, (avail - gaps) / unitW(row));
  }
  const rowsH = cols.map((row) => Math.max(...row.map(fullH)));
  const availH = STAGE.bottom - STAGE.top - (grid ? GAP : 0);
  s = Math.min(s, availH / rowsH.reduce((a, b) => a + b, 0));
  s = Math.max(MIN_SCALE, s);
  const totalH = rowsH.reduce((a, b) => a + b * s, 0) + (grid ? GAP : 0);
  let top = STAGE.cy - totalH / 2;
  cols.forEach((row, ri) => {
    const slot = (it: StageItem) =>
      Math.max(baseOf(it, lang).w * s, it.kind === "card" ? 0 : labelWidth(itemLabel(it, lang)));
    const rowW = row.reduce((a, it) => a + slot(it), 0) + GAP * (row.length - 1);
    let left = STAGE.cx - rowW / 2;
    const rh = rowsH[ri] * s;
    for (const it of row) {
      const w = baseOf(it, lang).w * s;
      const h = baseOf(it, lang).h * s;
      const sw = slot(it);
      const lab = itemLabel(it, lang) && it.kind !== "card" ? LABEL_GAP + LABEL_H : 0;
      // 부품과 라벨을 한 덩어리로 줄 높이 가운데에
      const blockH = h + lab;
      out.set(it.id, { x: left + sw / 2, y: top + (rh - blockH) / 2 + h / 2, w, h });
      left += sw + GAP;
    }
    top += rh + GAP;
  });
  return out;
}

/** 세로로 늘어놓기 — 같은 구성이 가로로만 되풀이되지 않게 문장마다 방향을 바꾼다 */
const MAX_SCALE_COL = [0, 1.9, 1.5, 1.0, 1.05];
const COL_GAP_WIDE = 240;
export function layoutColumn(items: StageItem[], lang: "ko" | "en", wide = true): Map<string, Rect> {
  const n = items.length;
  // 화면 조각은 글자를 읽어야 해서 다른 부품과 함께 작아지지 않게 한다 — 나머지 부품을 먼저 줄이고 셋이면 사이도 좁힌다
  const mixed = items.some((i) => i.kind === "shot") && items.some((i) => i.kind !== "shot");
  const COL_GAP = !wide ? GAP_TIGHT : mixed && n === 3 ? GAP_ROW : COL_GAP_WIDE;
  if (n < 2 || n > 3) return layoutRow(items, lang);
  const out = new Map<string, Rect>();
  const lab = (it: StageItem) => (itemLabel(it, lang) && it.kind !== "card" ? LABEL_GAP + LABEL_H : 0);
  const avail = STAGE.right - STAGE.left;
  const availH = STAGE.bottom - STAGE.top - COL_GAP * (n - 1);
  let s = MAX_SCALE_COL[n];
  for (const it of items) s = Math.min(s, avail / Math.max(baseOf(it, lang).w, it.kind === "card" ? 0 : labelWidth(itemLabel(it, lang))));
  s = Math.min(s, (availH - items.reduce((a, it) => a + lab(it), 0)) / items.reduce((a, it) => a + baseOf(it, lang).h, 0));
  s = Math.max(MIN_SCALE, s);
  let shot = s;
  if (mixed) {
    const room = availH - items.reduce((a, it) => a + lab(it), 0);
    const sum = (on: boolean) => items.filter((i) => (i.kind === "shot") === on).reduce((a, it) => a + baseOf(it, lang).h, 0);
    const rest = 0.75;
    shot = Math.max(s, Math.min(n === 3 ? 1.15 : avail / BASE.shot.w, (room - sum(false) * rest) / sum(true)));
    s = Math.max(MIN_SCALE, Math.min(MAX_SCALE_COL[n], (room - sum(true) * shot) / sum(false)));
  }
  const scale = (it: StageItem) => (it.kind === "shot" ? shot : s);
  const totalH = items.reduce((a, it) => a + baseOf(it, lang).h * scale(it) + lab(it), 0) + COL_GAP * (n - 1);
  // 키가 크면 가운데보다 헤더 쪽으로 올려 자막 자리를 비운다
  let top = Math.max(STAGE.top, Math.min(STAGE.cy - totalH / 2, STAGE.bottom - totalH));
  for (const it of items) {
    const b = baseOf(it, lang);
    const h = b.h * scale(it);
    out.set(it.id, { x: STAGE.cx, y: top + h / 2, w: b.w * scale(it), h });
    top += h + lab(it) + COL_GAP;
  }
  return out;
}

/** 확대한 부품 — 무대를 거의 채운다 */
export function focusRect(it: StageItem, lang: "ko" | "en" = "ko"): Rect {
  const b = baseOf(it, lang);
  const s = Math.min((STAGE.right - STAGE.left - 40) / b.w, (STAGE.bottom - STAGE.top - 60) / b.h, 2.6);
  return { x: STAGE.cx, y: STAGE.cy, w: b.w * s, h: b.h * s };
}

/* ---------- 시각 ---------- */

export interface WordClock {
  start: number;
  end: number;
  words: { text: string; start: number }[];
}

const norm = (w: string) => w.replace(/[.,!?…:;"'“”‘’()[\]]/g, "").toLowerCase();

/** 문장에서 단어가 처음 나오는 자리 — 못 찾으면 -1 */
export function wordIndex(words: { text: string }[], at: string): number {
  const want = norm(at);
  if (!want) return -1;
  const first = want.split(/\s+/)[0];
  let i = words.findIndex((w) => norm(w.text) === first);
  if (i < 0) i = words.findIndex((w) => norm(w.text).startsWith(first) || (first.length >= 2 && norm(w.text).includes(first)));
  return i;
}

/**
 * 동작 시각(오디오 초). 영어판은 atEn을 찾고, 없거나 못 찾으면 ko 단어의 문장 안 위치 비율을 옮긴다.
 * 그래도 없으면 문장 시작.
 */
export function beatTime(beat: StageBeat, lang: "ko" | "en", sent: WordClock, koSent?: WordClock): number {
  const want = lang === "en" ? beat.atEn : beat.at;
  if (want) {
    const i = wordIndex(sent.words, want);
    if (i >= 0) return sent.words[i].start;
  }
  if (lang === "en" && koSent) {
    const k = wordIndex(koSent.words, beat.at);
    if (k >= 0) {
      const f = (koSent.words[k].start - koSent.start) / Math.max(0.01, koSent.end - koSent.start);
      return sent.start + f * (sent.end - sent.start);
    }
  }
  return sent.start;
}

/* ---------- 계획 ---------- */

export interface StageEvent {
  t: number;
  line: number;
  beat: StageBeat;
}

export interface StagePlan {
  lang: "ko" | "en";
  /** 무대가 시작·끝나는 오디오 시각 */
  from: number;
  to: number;
  items: Map<string, StageItem>;
  /** 배치가 바뀌는 때와 그때의 목표 자리 */
  layouts: { t: number; rects: Map<string, Rect>; visible: Set<string>; focus?: string; held?: Set<string>; holds: Map<string, string> }[];
  /** 부품의 모습(라벨·종류)이 문장마다 바뀌는 때 — 뒤 문장의 라벨이 앞 문장에 나오지 않게 한다 */
  looks: Map<string, { t: number; item: StageItem }[]>;
  /** 문장마다 무대가 바뀌기 시작하는 때 — 연결선은 그 문장이 끝나면 사라진다 */
  lineStarts: number[];
  /** 부품마다 들어온 때·나간 때 (보이는 구간이 여러 번일 수 있다) */
  spans: Map<string, [number, number][]>;
  events: StageEvent[];
  /** 다른 부품에서 나온 등장(부품 id@들어온 시각) — 이것만 바로 보이고, 나머지 등장은 비켜서는 부품과 겹치지 않게 조금 늦게 나타난다 */
  emerged?: Set<string>;
  /** 지워진 부품과 그것을 담고 있던 부품 — 담은 부품으로 가는 문서를 지우기 요청 모양으로 그린다 */
  erased: { id: string; holder?: string; t: number }[];
  /** 부품이 담겨 있던 적이 있는 부품들 (겹쳐도 되는 짝) */
  heldIn: Map<string, Set<string>>;
  /** 문장마다 동작이 다 끝나고 볼 시간까지 지난 때(초) — 다음 문장은 이보다 먼저 시작하지 않는 것이 좋다 */
  needs: Map<number, number>;
}

/**
 * 동작 시각을 고른다 — 앞 동작을 알아본 뒤에 다음 동작이 시작하고, 마지막 동작이 끝난 모습을 볼 시간이 남게 한다.
 * 시간이 모자라면 말보다 EARLY_MAX까지 앞당긴다. 돌려주는 값은 다음 문장으로 넘어가도 되는 때.
 */
export function paceBeats(beats: StageEvent[], t0: number, limit: number): number {
  const n = beats.length;
  if (!n) return t0;
  // 지우기는 지우기 문서가 닿은 뒤라야 한다
  const step = (i: number) => (beats[i].beat.do === "send" && beats[i + 1]?.beat.do === "erase" ? SEND_SEC : PACE[beats[i].beat.do].step);
  const said = beats.map((b) => b.t);
  let by = Infinity;
  for (let i = n - 1; i >= 0; i--) {
    by = Math.min(i < n - 1 ? by - step(i) : Infinity, limit - SETTLE_SEC - PACE[beats[i].beat.do].done);
    beats[i].t = Math.max(t0, said[i] - EARLY_MAX, Math.min(said[i], by));
  }
  for (let i = 1; i < n; i++) beats[i].t = Math.max(beats[i].t, beats[i - 1].t + step(i - 1));
  return Math.max(...beats.map((b) => b.t + PACE[b.beat.do].done)) + SETTLE_SEC + 0.15;
}

/**
 * 이어진 무대 문장들(한 블록)을 계획으로 바꾼다.
 * lines: [문장 번호, stage]. clocks: 그 언어의 문장 시각, koClocks: 영어판이 단어를 옮길 한국어 시각.
 */
export function planStage(
  lines: { index: number; stage: ShortsStage }[],
  lang: "ko" | "en",
  clocks: Map<number, WordClock>,
  koClocks?: Map<number, WordClock>,
  blockEnd?: number,
): StagePlan {
  const items = new Map<string, StageItem>();
  const events: StageEvent[] = [];
  const layouts: StagePlan["layouts"] = [];
  const emerged = new Set<string>();
  const spans = new Map<string, [number, number][]>();
  let order: string[] = []; // 보이는 부품, 들어온 순서
  let focus: string | undefined;
  let dir: "row" | "column" = "row";
  let pairs: [string, string][] = [];
  const held = new Map<string, string>(); // 담긴 부품 → 담은 부품
  const heldIn = new Map<string, Set<string>>();
  const erased: StagePlan["erased"] = [];
  const looks: StagePlan["looks"] = new Map();
  const hold = (id: string, holder: string) => {
    held.set(id, holder);
    heldIn.set(id, (heldIn.get(id) ?? new Set()).add(holder));
  };
  // 나가는 부품과 그 안에 담긴 부품의 담김을 푼다 — 풀지 않으면 담겼던 부품이 배치에서 빠진 채 옛 자리에 남아
  // 다음 부품 위에 겹쳤다 (12/27, duskgate 12/25)
  const release = (ids: string[]) => {
    for (const [id, h] of [...held]) if (ids.includes(id) || ids.includes(h)) held.delete(id);
  };
  const push = (t: number) => {
    const vis = adjacentFirst(order.filter((id) => !held.has(id)), pairs).map((id) => items.get(id)!);
    const wide = pairs.length > 0;
    const rects = dir === "column" ? layoutColumn(vis, lang, wide) : layoutRow(vis, lang, wide);
    for (const id of order) {
      const h = held.get(id) && rects.get(held.get(id)!);
      if (h) rects.set(id, slotRect(h, items.get(held.get(id)!)!.kind));
    }
    layouts.push({ t, rects, visible: new Set(order), focus, held: new Set(order.filter((id) => held.has(id)).map((id) => held.get(id)!)), holds: new Map(held) });
  };
  // enter에 to가 있으면 그 부품에서 나온다 — 첫 자리를 to 부품 가운데의 작은 상자로 두고 제자리로 미끄러진다
  const emerge = (id: string, src: string, t: number) => {
    const last = layouts[layouts.length - 1];
    const s = last?.rects.get(src);
    if (!s) return false;
    const it = items.get(id)!;
    const b = baseOf(it, lang);
    const rects = new Map(last.rects);
    rects.set(id, { x: s.x, y: s.y, w: b.w * 0.5, h: b.h * 0.5 });
    layouts.push({ t, rects, visible: new Set([...last.visible, id].filter((x) => order.includes(x))), focus, held: last.held, holds: last.holds });
    return true;
  };
  const open = (id: string, t: number) => {
    const s = spans.get(id) ?? [];
    if (!s.length || s[s.length - 1][1] < Infinity) s.push([t, Infinity]);
    spans.set(id, s);
  };
  const close = (id: string, t: number) => {
    const s = spans.get(id);
    if (s?.length && s[s.length - 1][1] === Infinity) s[s.length - 1][1] = t;
  };
  // 보내는 부품은 받는 부품의 앞(왼쪽·위)에 둔다 — 원인이 아래, 결과가 위에 놓여 화살표가 거꾸로 올라가 보였다 (12/31).
  // 이미 놓인 둘의 자리는 바꾸지 않는다. 서로 지나쳐 겹치기 때문이다
  const place = (id: string) => {
    const to = pairs.filter(([a, b]) => a === id && !pairs.some(([x, y]) => x === b && y === a)).map(([, b]) => order.indexOf(b)).filter((i) => i >= 0);
    if (to.length) order.splice(Math.min(...to), 0, id);
    else order.push(id);
  };
  const lineStarts: number[] = [];
  const needs = new Map<number, number>();
  let from = Infinity;
  let lineNo = 0;
  for (const { index, stage } of lines) {
    const clk = clocks.get(index);
    if (!clk) continue;
    const prevDir: "row" | "column" = dir;
    // 이 문장에서 문서를 주고받는 두 부품은 이웃하게 둔다 — 사이에 다른 부품이 끼면 선과 문서가 그 부품을 지나간다
    pairs = (stage.beats ?? []).filter((b) => SENDS.has(b.do) && b.to).map((b) => [b.item, b.to!] as [string, string]);
    // 앞 문장의 부품이 둘 이상 이어지면 방향을 그대로 둔다 — 돌아서며 서로 겹쳐 지나갔다
    const carried = stage.items.filter((i) => order.includes(i.id) && !held.has(i.id)).length;
    dir = stage.layout ?? (!lineNo++ || carried > 1 ? dir : dir === "row" ? "column" : "row");
    const t0 = Math.max(0, clk.start - 0.15);
    from = Math.min(from, t0);
    lineStarts.push(t0);
    // 이어지는 부품의 글자가 바뀌면 카드 폭도 달라져 자리를 다시 잡는다
    let relabeled = false;
    for (const it of stage.items) {
      const old = items.get(it.id);
      const now = { ...old, ...it };
      items.set(it.id, now);
      if (old && order.includes(it.id) && (itemLabel(old, lang) !== itemLabel(now, lang) || old.kind !== now.kind || old.crop !== now.crop)) relabeled = true;
    }
    const beats = (stage.beats ?? [])
      .filter((b) => items.has(b.item) && (!NEEDS_TO.has(b.do) || (b.to && items.has(b.to))))
      .map((b) => ({ t: beatTime(b, lang, clk, koClocks?.get(index)), line: index, beat: b }))
      .sort((a, b) => a.t - b.t);
    const want = stage.items.map((i) => i.id);
    for (const it of stage.items) if (it.in && want.includes(it.in)) hold(it.id, it.in);
    // 무대가 빈 채로 문장이 시작하면 첫 부품을 바로 둔다 — 영어는 물건 이름이 문장 뒤쪽에 나와 말만 나오고 화면이 멈춘 듯 보였다
    const lateIds = new Set(beats.filter((e) => e.beat.do === "enter").map((e) => e.beat.item));
    if (!want.some((id) => !held.has(id) && (order.includes(id) || !lateIds.has(id)))) {
      const first = beats.find((e) => e.beat.do === "enter" && !held.has(e.beat.item));
      if (first) first.t = t0;
    }
    // 말 순서가 언어마다 달라 동작 단어가 등장 단어보다 앞에 올 수 있다("solve a CAPTCHA") — 그 동작은 부품이 들어온 뒤로 미룬다
    for (const e of beats) {
      if (e.beat.do === "enter") continue;
      const ent = beats.find((x) => x.beat.do === "enter" && x.beat.item === e.beat.item);
      if (ent && ent.t > e.t) e.t = ent.t + 0.45;
      const dest = e.beat.do === "store" && beats.find((x) => x.beat.do === "enter" && x.beat.item === e.beat.to);
      if (dest && dest.t + 0.45 > e.t) e.t = dest.t + 0.45;
    }
    // 지우기 문서가 도착한 다음에 지워진다
    for (const e of beats) {
      if (e.beat.do !== "erase") continue;
      const holder = beats.find((x) => x.beat.do === "store" && x.beat.item === e.beat.item)?.beat.to ?? held.get(e.beat.item);
      const ask = beats.find((x) => x.beat.do === "send" && x.beat.to === holder);
      if (ask) e.t = Math.max(e.t, ask.t + SEND_SEC);
    }
    beats.sort((a, b) => a.t - b.t);
    // 나간 자리에 곧 다른 부품이 들어오면 같은 때에 바꾼다
    beats.forEach((e, i) => {
      const n = beats[i + 1];
      if (e.beat.do === "exit" && n?.beat.do === "enter" && n.t - e.t <= SWAP_SEC) e.t = n.t;
    });
    const nextStart = Math.min(...[...clocks.values()].map((c) => c.start).filter((x) => x > clk.start + 0.01), blockEnd ?? Infinity);
    needs.set(index, paceBeats(beats, t0, nextStart - 0.15));
    const enteringLater = new Set(beats.filter((e) => e.beat.do === "enter").map((e) => e.beat.item));
    // 문장 시작: 이 문장에 없는 부품은 나가고, 이 문장 부품 중 enter 동작이 없는 것은 바로 들어온다
    // 담긴 부품은 담은 부품이 나중에 들어오면 그때 같이 들어온다
    for (const id of want) if (held.has(id) && enteringLater.has(held.get(id)!) && !order.includes(held.get(id)!)) enteringLater.add(id);
    const before = order.join();
    const leaving = order.filter((id) => !want.includes(id));
    const leave = (t: number) => {
      for (const id of leaving) close(id, t);
      release(leaving);
      order = order.filter((id) => want.includes(id));
    };
    // 새 부품이 곧 들어오는 문장은 그때 한 번에 바꾼다 — 문장 시작에 먼저 빼면 남은 부품이 커졌다가 곧바로 다시 작아졌다 (12/22)
    const first = beats[0];
    const swapAt =
      leaving.length &&
      leaving.length < order.length &&
      !focus &&
      first?.beat.do === "enter" &&
      !order.includes(first.beat.item) &&
      first.t - t0 <= SWAP_SEC &&
      want.every((id) => order.includes(id) || enteringLater.has(id)) &&
      stage.items.every((it) => !it.in || order.includes(it.in) || !order.includes(it.id))
        ? first.t
        : undefined;
    for (const id of want) looks.set(id, [...(looks.get(id) ?? []), { t: swapAt ?? t0, item: items.get(id)! }]);
    if (swapAt === undefined) leave(t0);
    // 확대는 그 부품만 이야기하는 동안이다 — 다른 부품이 나오는 문장까지 이어지면 새 부품이 확대된 부품 뒤에 숨는다 (12/27)
    const unfocus = !!focus && (!order.includes(focus) || want.some((id) => id !== focus));
    if (unfocus) focus = undefined;
    for (const id of want) if (!order.includes(id) && !enteringLater.has(id)) (place(id), open(id, t0));
    if (swapAt === undefined && (order.join() !== before || dir !== prevDir || relabeled || unfocus || !layouts.length)) push(t0);
    for (const e of beats) {
      if (e === first && swapAt !== undefined) leave(e.t);
      events.push(e);
      const id = e.beat.item;
      if (focus && focus !== id && (e.beat.do === "enter" || e.beat.do === "store" || SENDS.has(e.beat.do))) {
        focus = undefined;
        if (order.includes(id) && e.beat.do !== "store") push(e.t);
      }
      if (e.beat.do === "enter" && !order.includes(id)) {
        const src = e.beat.to && order.includes(e.beat.to) ? e.beat.to : undefined;
        // 다른 부품에서 나오는 것은 그 부품 바로 옆에 — 사이에 다른 부품이 있으면 그 위를 지나간다
        if (src) order.splice(order.indexOf(src) + 1, 0, id);
        else place(id);
        open(id, e.t);
        for (const x of want) if (held.get(x) === id && !order.includes(x)) (order.push(x), open(x, e.t));
        if (src && emerge(id, src, e.t)) (emerged.add(`${id}@${e.t}`), push(e.t + 0.05));
        else push(e.t);
      } else if (e.beat.do === "exit" && order.includes(id)) {
        for (const x of order) if (x === id || held.get(x) === id) close(x, e.t);
        order = order.filter((x) => x !== id && held.get(x) !== id);
        release([id]);
        if (focus === id) focus = undefined;
        push(e.t);
      } else if (e.beat.do === "store") {
        focus = undefined;
        if (!order.includes(id)) (order.push(id), open(id, e.t));
        hold(id, e.beat.to!);
        push(e.t);
      } else if (e.beat.do === "erase" && order.includes(id)) {
        erased.push({ id, holder: held.get(id), t: e.t });
        close(id, e.t + STRIKE_SEC);
        const wasHeld = held.has(id);
        for (const x of order) if (held.get(x) === id) close(x, e.t + STRIKE_SEC);
        order = order.filter((x) => x !== id && held.get(x) !== id);
        release([id]);
        if (!wasHeld) push(e.t + STRIKE_SEC);
      } else if (e.beat.do === "focus") {
        if (!order.includes(id)) (order.push(id), open(id, e.t));
        focus = id;
        push(e.t);
      }
    }
  }
  const to = blockEnd ?? Math.max(...[...clocks.values()].map((c) => c.end));
  for (const id of order) close(id, to);
  return { lang, from: from === Infinity ? 0 : from, to, items, layouts, spans, events, emerged, erased, heldIn, looks, lineStarts, needs };
}

/** 시각 t에 그릴 부품의 모습 — 그 문장의 라벨이다. 아직 나오지 않은 부품은 처음 모습 */
export function itemAt(plan: StagePlan, id: string, t: number): StageItem {
  const ls = plan.looks.get(id) ?? [];
  return ([...ls].reverse().find((l) => l.t <= t) ?? ls[0])?.item ?? plan.items.get(id)!;
}

/**
 * 시각 t에 부품에 적을 글자. #은 숫자를 세기 시작한 뒤에만 숫자가 된다 — 세기 전부터 0을 적던 때는
 * "보스 0"처럼 틀린 말이 먼저 떴다. 세기 전에는 숫자 앞의 이름만 적고, 숫자로 시작하는 라벨은 비워 둔다
 */
export function labelAt(plan: StagePlan, id: string, t: number): string | undefined {
  const label = itemLabel(itemAt(plan, id, t), plan.lang);
  if (!label?.includes("#")) return label;
  const evs = plan.events.filter((e) => e.beat.item === id && e.beat.do === "count" && e.t <= t);
  const ev = evs[evs.length - 1];
  if (!ev) return label.slice(0, label.indexOf("#")).trim() || undefined;
  const value = ev.beat.value ?? 0;
  const from = evs[evs.length - 2]?.beat.value ?? 0;
  const n = from + (value - from) * c01((t - ev.t) / COUNT_SEC);
  return label.replace("#", n.toFixed(Number.isInteger(value) ? 0 : 1));
}

/** 주고받는 두 부품이 이웃하도록 순서를 바꾼다(배치에만 쓰고 들어온 순서는 그대로) */
export function adjacentFirst(order: string[], pairs: [string, string][]): string[] {
  const out = [...order];
  for (const [a, b] of pairs) {
    const ia = out.indexOf(a);
    const ib = out.indexOf(b);
    if (ia < 0 || ib < 0 || Math.abs(ia - ib) === 1) continue;
    // 4개(2×2)에서는 대각선만 아니면 이웃이다
    if (out.length === 4 && (ia % 2 === ib % 2 || Math.floor(ia / 2) === Math.floor(ib / 2))) continue;
    const [m] = out.splice(ib, 1);
    out.splice(out.indexOf(a) + (ib > ia ? 1 : 0), 0, m);
  }
  return out;
}

/** 계획의 시각 t에서 부품 자리 — 배치가 바뀔 때마다 그 순간의 자리에서 새 목표로 미끄러진다 */
export function rectAt(plan: StagePlan, id: string, t: number): Rect | undefined {
  let start: Rect | undefined;
  let tgt: Rect | undefined;
  let t0 = 0;
  for (const L of plan.layouts) {
    if (L.t > t) break;
    const r = L.focus === id ? focusRect(itemAt(plan, id, L.t), plan.lang) : L.visible.has(id) ? L.rects.get(id) : undefined;
    if (!r) continue; // 나간 뒤에는 마지막 자리에서 흐려진다
    // 사라졌다가 다시 들어오는 부품은 새 자리에서 나타난다 — 앞서 있던 자리에서 미끄러져 오면 그 사이에 놓인 부품 위를 지나갔다 (12/28)
    const back = plan.spans.get(id)?.some(([a], i, all) => i > 0 && a > t0 && a <= L.t && a - all[i - 1][1] >= 0.24);
    if (!tgt || back) {
      start = r;
      tgt = r;
    } else {
      start = lerpRect(start!, tgt, glide((L.t - t0) / MOVE_SEC));
      tgt = r;
    }
    t0 = L.t;
  }
  if (!tgt) return undefined;
  return lerpRect(start!, tgt, glide((t - t0) / MOVE_SEC));
}

/** 동작 e가 든 문장이 아직 이어지는 정도 1→0 (다음 문장이 시작하면 사라진다) */
export function inLine(plan: StagePlan, e: StageEvent, t: number): number {
  const next = plan.lineStarts.find((x) => x > e.t + 0.01);
  return next === undefined ? 1 : 1 - glide((t - next) / 0.3);
}
/** 문서가 닿아 카드 안 글자를 켜는 정도 0→1. 닿자마자 문장이 끝나면 켜지다 바로 꺼져 깜빡이므로 켜지 않는다 */
export function arrivalAt(plan: StagePlan, id: string, t: number): number {
  const lit = (e: StageEvent) => {
    const at = e.t + SEND_SEC;
    const next = plan.lineStarts.find((x) => x > e.t + 0.01) ?? plan.to;
    return next - at < 0.8 ? 0 : c01((t - at) / 0.3) * inLine(plan, e, t);
  };
  return Math.max(0, ...plan.events.filter((e) => e.beat.do === "send" && e.beat.to === id).map(lit));
}
/** 이 부품이 지금 무엇을 담고 있나 */
export const holdsAt = (plan: StagePlan, id: string, t: number) => !![...plan.layouts].reverse().find((l) => l.t <= t && l.visible.has(id))?.held?.has(id);
const goneAt = (plan: StagePlan, id: string, end: number) => plan.erased.some((x) => x.id === id && Math.abs(x.t + STRIKE_SEC - end) < 0.01);
/** 지워지는 진행 — strike 줄 0→1, shrink 작아짐 0→1 */
export function eraseAt(plan: StagePlan, id: string, t: number): { strike: number; shrink: number } | undefined {
  const x = plan.erased.find((e) => e.id === id && t >= e.t && t < e.t + STRIKE_SEC + 0.3);
  return x && { strike: glide((t - x.t) / STRIKE_SEC), shrink: c01((t - x.t - STRIKE_SEC) / 0.24) };
}

/** 부품이 보이는 정도 (들고 날 때 0↔1) */
export function opacityAt(plan: StagePlan, id: string, t: number): number {
  const s = plan.spans.get(id);
  if (!s) return 0;
  let o = 0;
  for (const [a, b] of s) {
    if (t < a) continue;
    // 비켜서는 부품이 반쯤 물러난 뒤에 나타난다 — 같이 나타나면 새 부품이 옆 부품 위에 겹쳐 보였다
    const came = plan.emerged?.has(`${id}@${a}`);
    const wait = came || a <= plan.from + 0.01 ? 0 : MOVE_SEC * 0.4;
    // 다른 부품에서 나오는 것은 커지는 동안 빠르게 또렷해지고, 지워지는 것은 작아지는 동안 빠르게 옅어진다
    const inP = came ? c01((t - a) / 0.24) : glide((t - a - wait) / 0.45);
    const outP = t >= b ? (goneAt(plan, id, b) ? c01((t - b) / 0.24) : glide((t - b) / 0.24)) : 0;
    o = Math.max(o, inP * (1 - outP));
  }
  // 확대된 다른 부품이 있으면 물러난다
  const L = [...plan.layouts].reverse().find((x) => x.t <= t);
  if (L?.focus && L.focus !== id) o *= 1 - glide((t - L.t) / 0.4);
  return o;
}

/** 동작별 진행 0→1 (그 부품에 그 동작이 없으면 0) */
export function actionAt(plan: StagePlan, id: string, act: StageAction, t: number, dur = 0.5): number {
  let v = 0;
  for (const e of plan.events) if (e.beat.item === id && e.beat.do === act && t >= e.t) v = glide((t - e.t) / dur);
  return v;
}

/** 보냄 연결선 — 직각선 경로(점 목록)와 그리는 시각 */
export interface StageLink {
  from: string;
  to: string;
  t: number;
  pts: [number, number][];
}

/** 두 부품 사이 직각 경로 — 같은 줄이면 곧은 선, 다르면 가운데에서 한 번 꺾는다 */
export function linkPath(a: Rect, b: Rect, aBelow = 0, bBelow = 0): [number, number][] {
  const pad = 18;
  // 두 부품이 겹치는 높이(또는 폭)가 있으면 그 가운데로 곧게 잇는다 — 곧게 이을 수 있는데 꺾으면 어설퍼 보인다
  const ovY: [number, number] = [Math.max(a.y - a.h / 2, b.y - b.h / 2) + 24, Math.min(a.y + a.h / 2, b.y + b.h / 2) - 24];
  const ovX: [number, number] = [Math.max(a.x - a.w / 2, b.x - b.w / 2) + 24, Math.min(a.x + a.w / 2, b.x + b.w / 2) - 24];
  const apartX = Math.abs(a.x - b.x) > (a.w + b.w) / 2;
  if (apartX && ovY[0] <= ovY[1]) {
    const y = (ovY[0] + ovY[1]) / 2;
    const dir = b.x > a.x ? 1 : -1;
    return [[a.x + (dir * a.w) / 2 + dir * pad, y], [b.x - (dir * b.w) / 2 - dir * pad, y]];
  }
  if (!apartX && ovX[0] <= ovX[1]) {
    const x = (ovX[0] + ovX[1]) / 2;
    const dir = b.y > a.y ? 1 : -1;
    return [[x, a.y + (dir * a.h) / 2 + dir * pad + (dir > 0 ? aBelow : 0)], [x, b.y - (dir * b.h) / 2 - dir * pad + (dir < 0 ? bBelow : 0)]];
  }
  if (Math.abs(a.y - b.y) < 4 || Math.abs(a.x - b.x) > (a.w + b.w) / 2) {
    const dir = b.x > a.x ? 1 : -1;
    const x1 = a.x + (dir * a.w) / 2 + dir * pad;
    const x2 = b.x - (dir * b.w) / 2 - dir * pad;
    if (Math.abs(a.y - b.y) < 4) return [[x1, a.y], [x2, b.y]];
    const mx = (x1 + x2) / 2;
    return [[x1, a.y], [mx, a.y], [mx, b.y], [x2, b.y]];
  }
  // 세로로 이을 때는 아래쪽 부품의 라벨을 건너뛴다
  const dir = b.y > a.y ? 1 : -1;
  const y1 = a.y + (dir * a.h) / 2 + dir * pad + (dir > 0 ? aBelow : 0);
  const y2 = b.y - (dir * b.h) / 2 - dir * pad + (dir < 0 ? bBelow : 0);
  const my = (y1 + y2) / 2;
  return [[a.x, y1], [a.x, my], [b.x, my], [b.x, y2]];
}

export function linksAt(plan: StagePlan, t: number): (StageLink & { draw: number; o: number; reject: boolean; erase: boolean; count: number })[] {
  const out: (StageLink & { draw: number; o: number; reject: boolean; erase: boolean; count: number })[] = [];
  const below = (id: string) => {
    const it = itemAt(plan, id, t);
    return it.kind !== "card" && itemLabel(it, plan.lang) ? LABEL_GAP + LABEL_H : 0;
  };
  for (const e of plan.events) {
    if (!SENDS.has(e.beat.do) || t < e.t || !e.beat.to) continue;
    const a = rectAt(plan, e.beat.item, t);
    const b = rectAt(plan, e.beat.to, t);
    if (!a || !b) continue;
    const o = Math.min(opacityAt(plan, e.beat.item, t), opacityAt(plan, e.beat.to, t), inLine(plan, e, t));
    if (o <= 0.01) continue;
    out.push({ from: e.beat.item, to: e.beat.to, t: e.t, pts: linkPath(a, b, below(e.beat.item), below(e.beat.to)), draw: glide((t - e.t) / 0.4), o, reject: e.beat.do === "reject", erase: plan.erased.some((x) => x.holder === e.beat.to && x.t >= e.t && x.t < e.t + SEND_SEC + 3), count: e.beat.value ?? 1 });
  }
  return out;
}

/** 점 목록 위 비율 p 자리 */
export function along(pts: [number, number][], p: number): [number, number] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let want = c01(p) * total;
  for (let i = 1; i < pts.length; i++) {
    if (want <= seg[i - 1] || i === pts.length - 1) {
      const q = seg[i - 1] ? want / seg[i - 1] : 0;
      return [lerp(pts[i - 1][0], pts[i][0], c01(q)), lerp(pts[i - 1][1], pts[i][1], c01(q))];
    }
    want -= seg[i - 1];
  }
  return pts[pts.length - 1];
}

/* ---------- 검사 ---------- */

/**
 * 무대가 화면 규칙을 어기는 자리 — 대본 검사(목소리 전)와 렌더 전 검사가 같이 쓴다.
 * 0.1초마다 보이는 부품(라벨 포함)의 테두리를 보고, 걸린 시각을 함께 돌려준다 — 어느 문장에서 걸렸는지 찾는 데 쓴다.
 */
export function stageProblems(plan: StagePlan, lang: "ko" | "en"): { t: number; text: string }[] {
  const out: { t: number; text: string }[] = [];
  const labelOf = (id: string, at: number) => {
    const it = itemAt(plan, id, at);
    return it.kind === "card" ? undefined : lang === "en" ? it.labelEn ?? it.label : it.label;
  };
  for (let t = plan.from; t <= plan.to; t += 0.1) {
    const boxes: { id: string; l: number; r: number; t: number; b: number }[] = [];
    for (const id of plan.items.keys()) {
      if (opacityAt(plan, id, t) < 0.5) continue;
      const r = rectAt(plan, id, t);
      if (!r) continue;
      const lw = labelWidth(labelOf(id, t));
      const half = Math.max(r.w, lw) / 2;
      const bottom = r.y + r.h / 2 + (labelOf(id, t) ? LABEL_GAP + LABEL_H : 0);
      boxes.push({ id, l: r.x - half, r: r.x + half, t: r.y - r.h / 2, b: bottom });
    }
    for (const b of boxes) {
      if (b.l < 20 || b.r > 1060) out.push({ t, text: `${b.id}: 화면 옆으로 잘림` });
      if (b.t < STAGE.top - 20) out.push({ t, text: `${b.id}: 헤더 자리를 덮음` });
      if (b.b > STAGE.bottom + 10) out.push({ t, text: `${b.id}: 자막 자리를 덮음` });
    }
    // 움직이는 중이 아닐 때 묶음 가운데
    const moving = plan.layouts.some((L) => t >= L.t && t < L.t + MOVE_SEC + 0.1);
    if (!moving && boxes.length) {
      const holds = [...plan.layouts].reverse().find((L) => L.t <= t)?.holds;
      const l = Math.min(...boxes.map((b) => b.l));
      const r = Math.max(...boxes.map((b) => b.r));
      if (Math.abs((l + r) / 2 - STAGE.cx) > 16) out.push({ t, text: `묶음이 가운데에서 ${Math.round((l + r) / 2 - STAGE.cx)}px 벗어남` });
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const A = boxes[i], B = boxes[j];
          // 담은 부품과 담긴 부품은 담겨 있는 동안에만 겹쳐도 된다
          if (holds?.get(A.id) === B.id || holds?.get(B.id) === A.id) continue;
          if (A.l < B.r - 4 && B.l < A.r - 4 && A.t < B.b - 4 && B.t < A.b - 4) out.push({ t, text: `${A.id}·${B.id}: 겹침` });
        }
    }
    if (boxes.length > 4) out.push({ t, text: "부품이 한 번에 다섯 개 넘게 보임" });
  }
  return out;
}

/** 대본 무대의 계약 검사 — 모르는 종류·동작, 문장에 없는 단어, 없는 부품을 가리킨 동작 */
export function stageContractProblems(stage: ShortsStage, ko: string, en: string): string[] {
  const out: string[] = [];
  const ids = new Set(stage.items.map((i) => i.id));
  if (!stage.items.length) out.push("부품이 없음");
  if (stage.items.length > 4) out.push("부품이 넷보다 많음");
  for (const it of stage.items) {
    if (it.kind !== "shot" && !(STAGE_KINDS as readonly string[]).includes(it.kind)) out.push(`모르는 부품 ${it.kind}`);
    if ((it.label?.length ?? 0) > 10) out.push(`라벨이 김: ${it.label}`);
  }
  const koW = ko.split(/\s+/).map((text) => ({ text }));
  const enW = en.split(/\s+/).map((text) => ({ text }));
  for (const b of stage.beats ?? []) {
    if (!(STAGE_ACTIONS as readonly string[]).includes(b.do)) out.push(`모르는 동작 ${b.do}`);
    if (!ids.has(b.item)) out.push(`없는 부품 ${b.item}`);
    if (NEEDS_TO.has(b.do) && (!b.to || !ids.has(b.to))) out.push(`보낼 곳이 없음 ${b.item}`);
    if (wordIndex(koW, b.at) < 0) out.push(`문장에 없는 단어 "${b.at}"`);
    if (b.atEn && wordIndex(enW, b.atEn) < 0) out.push(`영어 문장에 없는 단어 "${b.atEn}"`);
  }
  return out;
}

/**
 * 대본 모델이 낸 무대를 계약에 맞는 것만 남긴다 — 모르는 종류·동작, 없는 부품을 가리킨 동작은 뺀다.
 * resolve는 화면 조각(shot)의 경로를 사이트에 있는 경로로 맞춘다 — 없으면 조각을 받지 않는다
 */
export function validStage(raw: unknown, resolve: (path: string) => string | null = () => null): ShortsStage | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as { items?: unknown; beats?: unknown; layout?: unknown };
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
  const items: StageItem[] = [];
  for (const x of Array.isArray(r.items) ? r.items : []) {
    const o = x as Record<string, unknown>;
    const id = str(o?.id, 24);
    let kind = o?.kind as StageKind;
    let src: StageItem["src"];
    if (kind === "shot") {
      const path = resolve(str(o.path, 200) ?? "");
      const find = str(o.find, 80);
      const findEn = str(o.findEn, 80);
      const [mark, markEn] = [str(o.mark, 40), str(o.markEn, 40)];
      if (path && find) src = { path, find, ...(findEn ? { findEn } : {}), ...(mark ? { mark } : {}), ...(mark && markEn ? { markEn } : {}) };
      // 찍을 곳을 모르면 이름만 적은 글자 카드로 둔다
      else kind = "card";
    }
    if (!id || (kind !== "shot" && !(STAGE_KINDS as readonly string[]).includes(kind)) || items.some((i) => i.id === id)) continue;
    const label = str(o.label, 14);
    const labelEn = str(o.labelEn, 22);
    const inside = str(o.in, 24);
    items.push({ id, kind, ...(label ? { label } : {}), ...(labelEn ? { labelEn } : {}), ...(inside && inside !== id ? { in: inside } : {}), ...(src ? { src } : {}) });
  }
  if (!items.length) return undefined;
  const ids = new Set(items.slice(0, 4).map((i) => i.id));
  const beats: StageBeat[] = [];
  for (const x of Array.isArray(r.beats) ? r.beats : []) {
    const o = x as Record<string, unknown>;
    const at = str(o?.at, 30);
    const act = o?.do as StageAction;
    const item = str(o?.item, 24);
    if (!at || !item || !ids.has(item) || !(STAGE_ACTIONS as readonly string[]).includes(act)) continue;
    const to = str(o.to, 24);
    if (NEEDS_TO.has(act) && (!to || !ids.has(to) || to === item)) continue;
    const atEn = str(o.atEn, 30);
    const value = typeof o.value === "number" && Number.isFinite(o.value) ? (act === "count" ? Math.round(o.value * 10) / 10 : Math.round(o.value)) : undefined;
    beats.push({ at, do: act, item, ...(atEn ? { atEn } : {}), ...(to ? { to } : {}), ...(value != null ? { value } : {}) });
  }
  const layout = r.layout === "row" || r.layout === "column" ? r.layout : undefined;
  return { items: items.slice(0, 4), ...(beats.length ? { beats } : {}), ...(layout ? { layout } : {}) };
}

/* ---------- 한 편의 무대 블록 ---------- */

export interface StageBlock {
  /** 이 블록에 든 문장 번호들 */
  lines: number[];
  /** 블록이 끝나는 오디오 시각 */
  end: number;
}

/** 무대 계획 — 렌더(Stage.tsx)와 렌더 전 검사가 같은 계산을 쓴다 */
export function stagePlanFor(script: Pick<ShortsScript, "lines">, timing: ShortsTiming, lang: "ko" | "en", block: StageBlock): StagePlan {
  const clocks = new Map<number, WordClock>();
  const koClocks = new Map<number, WordClock>();
  for (const s of timing.sentences) clocks.set(s.index, { start: s.start, end: s.end, words: s.words });
  // 영어판은 ko 단어의 문장 안 위치로 옮길 때 쓴다 — 영어 렌더에는 ko 단어 시각이 없어 고르게 놓는다
  for (const i of block.lines) {
    const ko = script.lines[i]?.ko.split(/\s+/) ?? [];
    koClocks.set(i, { start: 0, end: 1, words: ko.map((text, j) => ({ text, start: j / Math.max(1, ko.length) })) });
  }
  const lines = block.lines.filter((i) => script.lines[i]?.stage).map((i) => ({ index: i, stage: script.lines[i].stage! }));
  return planStage(lines, lang, clocks, lang === "en" ? koClocks : undefined, block.end);
}

/** 이어진 무대 문장 묶음 — ShipIt buildSegments와 같은 묶음(훅·끝 문장은 무대가 아니다) */
export function stageBlocks(script: Pick<ShortsScript, "lines">, timing: ShortsTiming): StageBlock[] {
  const out: StageBlock[] = [];
  let cur: StageBlock | null = null;
  for (const s of timing.sentences) {
    const l = script.lines[s.index];
    const on = !!l?.stage?.items?.length && l.scene !== "hook" && l.scene !== "end";
    if (on) {
      if (!cur) out.push((cur = { lines: [], end: s.end }));
      cur.lines.push(s.index);
      cur.end = s.end;
    } else if (cur) {
      cur.end = s.start;
      cur = null;
    }
  }
  if (cur) cur.end = timing.duration;
  return out;
}

/** 무대 문장마다 다음 문장이 시작해도 되는 때(초) — 내레이션 사이 쉼을 정할 때 쓴다 */
export function stageNeeds(script: Pick<ShortsScript, "lines">, timing: ShortsTiming): Map<number, number> {
  const out = new Map<number, number>();
  for (const b of stageBlocks(script, timing)) for (const [i, t] of stagePlanFor(script, timing, timing.lang, b).needs) out.set(i, t);
  return out;
}

/** 렌더 전 검사 — 문장 번호마다 그 문장이 나오는 동안 걸린 것 */
export function renderStageProblems(script: Pick<ShortsScript, "lines">, timing: ShortsTiming, lang: "ko" | "en"): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const b of stageBlocks(script, timing)) {
    const plan = stagePlanFor(script, timing, lang, b);
    for (const p of stageProblems(plan, lang)) {
      const at = b.lines[Math.max(0, plan.lineStarts.filter((x) => x <= p.t + 1e-6).length - 1)];
      const had = out.get(at) ?? [];
      if (!had.includes(p.text)) out.set(at, [...had, p.text]);
    }
  }
  return out;
}

/** 무대 말고 대신 그릴 것이 있는 문장인가 */
export const hasStageAlt = (l: ShortsLine): boolean => !!(l.capture?.shot || l.screen || l.find || l.diagram || l.art || l.icon || l.motif);

/**
 * 걸린 문장의 무대를 빼서 대본이 같이 낸 다른 그림으로 그리게 한다(lines를 고친다). 한 문장을 빼면 앞뒤 문장의
 * 배치가 달라지므로 걸리는 것이 없을 때까지 다시 본다. left는 대신 그릴 것이 없어 고치지 못한 문장이다 —
 * 부르는 쪽은 left가 있으면 영상을 만들지 않는다 (12/27, 경고만 남기고 겹친 화면이 그대로 발행됐다).
 */
export function dropBadStages(lines: ShortsLine[], check: () => Map<number, string[]>): { dropped: Map<number, string[]>; left: Map<number, string[]> } {
  const dropped = new Map<number, string[]>();
  for (;;) {
    const bad = check();
    const swap = [...bad].filter(([i]) => lines[i].stage && hasStageAlt(lines[i]));
    if (!swap.length) return { dropped, left: bad };
    for (const [i, probs] of swap) {
      dropped.set(i, probs);
      delete lines[i].stage;
    }
  }
}

/**
 * 목소리를 만들기 전 검사 — 단어를 고르게 놓은 가짜 시각으로 한 편을 처음부터 끝까지 배치해 본다.
 * 문장을 하나씩 따로 보던 때는 앞 문장의 부품이 이어지면서 생기는 겹침을 찾지 못했다 (12/27).
 */
export function previewStageProblems(lines: ShortsLine[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const add = (i: number, probs: string[]) => {
    if (probs.length) out.set(i, [...new Set([...(out.get(i) ?? []), ...probs])]);
  };
  lines.forEach((l, i) => l.stage && add(i, stageContractProblems(l.stage, l.ko, l.en)));
  for (const lang of ["ko", "en"] as const) {
    let t = 0;
    const sentences = lines.map((l, index) => {
      const words = l[lang].split(/\s+/).filter(Boolean);
      const dur = Math.max(2, words.length * 0.35);
      const start = t;
      t += dur + 0.9;
      return { index, start, end: start + dur, words: words.map((text, k) => ({ text, start: start + (k / words.length) * dur, end: start + ((k + 1) / words.length) * dur })) };
    });
    for (const [i, probs] of renderStageProblems({ lines }, { lang, duration: t, sentences }, lang)) add(i, probs.map((p) => (lang === "en" ? `영어판 ${p}` : p)));
  }
  return out;
}
