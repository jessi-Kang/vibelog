/**
 * capture-types.ts — 쇼츠 캡처의 꼴. 영상 번들이 가져가므로 타입과 순수 함수만 둔다.
 */

/** 화면에서 가리킬 것 하나 — 선택자가 아니라 화면에 보이는 글자로 적는다 */
export interface CaptureMark {
  find: string;
  findEn?: string;
  /** 같은 글자가 여러 곳에 있을 때 어느 카드나 줄 안의 것인지 — 그 카드에 보이는 글자 */
  in?: string;
  inEn?: string;
  /** 글자가 아니라 그 글자가 든 카드나 줄 전체를 가리킨다 */
  box?: boolean;
  /** 글자가 제목인 구역 전체를 가리킨다 */
  section?: boolean;
  /** 여러 곳 중 몇 번째 (0부터) — 손으로 만든 샘플에서만 쓴다 */
  nth?: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 찍은 캡처 한 장 — 단위는 캡처의 화면 px(w 기준) */
export interface CaptureFrame {
  /** Blob 주소, 또는 public/ 밑 파일 이름 */
  img: string;
  w: number;
  h: number;
  /** to는 앞으로 나올 때 차지할 자리 — 옆 글자를 덮지 않는 크기로 찍을 때 정한다 */
  marks: (Box & { to: Box; r: number; text: boolean; /** 글자 둘레 여백 — 화면 대신 bg를 칠한다 */ pad?: number; bg?: string })[];
}

/** 문장이 보여 줄 캡처 — 대본이 화면과 가리킬 글자를 고르고, 캡처 단계가 shot을 채운다 */
export interface LineCapture {
  /** 사이트 경로 */
  path: string;
  marks: CaptureMark[];
  /** 두 칸으로 놓인 화면을 보여야 할 때 — 넓은 화면으로 찍는다 */
  wide?: boolean;
  /** 이 단어를 말할 때 가리킨다 */
  at?: string;
  atEn?: string;
  shot?: { ko: CaptureFrame; en: CaptureFrame };
}

/** 대본 모델이 낸 캡처를 꼴에 맞는 것만 남긴다. 사이트에 없는 경로면 버린다 */
export function validCapture(raw: unknown, resolve: (path: string) => string | null): LineCapture | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
  const path = resolve(str(r.path, 200) ?? "");
  if (!path) return undefined;
  const marks: CaptureMark[] = [];
  for (const x of Array.isArray(r.marks) ? r.marks : []) {
    const o = (x ?? {}) as Record<string, unknown>;
    const find = str(o.find, 80);
    if (!find) continue;
    const [findEn, home, inEn] = [str(o.findEn, 80), str(o.in, 80), str(o.inEn, 80)];
    marks.push({ find, ...(findEn ? { findEn } : {}), ...(home ? { in: home } : {}), ...(home && inEn ? { inEn } : {}), ...(o.box === true ? { box: true } : {}) });
  }
  if (!marks.length) return undefined;
  const [at, atEn] = [str(r.at, 30), str(r.atEn, 30)];
  return { path, marks: marks.slice(0, 3), ...(r.wide === true ? { wide: true } : {}), ...(at ? { at } : {}), ...(atEn ? { atEn } : {}) };
}

/** 캡처가 나타난 뒤 가리키기까지, 하나를 가리키는 시간, 여럿일 때 사이, 다 가리킨 뒤 보는 시간 (초) */
export const CAPTURE_PACE = { settle: 0.8, lift: 0.45, stagger: 0.28, read: 1.1 } as const;

/** 가리킨 것을 다 보여 주고 읽을 때까지 — 오디오 시각(초). word는 가리키기 시작할 단어의 시각 */
export function captureNeeds(start: number, word: number | undefined, marks: number): number {
  const P = CAPTURE_PACE;
  return Math.max(start + P.settle, (word ?? 0) - 0.1) + P.stagger * Math.max(0, marks - 1) + P.lift + P.read;
}

/** 캡처가 영상에서 차지하는 자리 — 세로 가운데(880)는 무대와 같고, 자막이 한 줄이면 조금 내린다 (Captions.tsx pictureShift) */
export const CAPTURE_AREA = { x: 80, y: 270, w: 920, h: 1220 };
