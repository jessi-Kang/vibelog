/**
 * 글에 끼우는 영상·사진 — `content/devlog/<repo>/<date>.videos.json` (사람이 넣는 사이드카).
 *
 * 글은 파이프라인이 쓰지만, 프로젝트에서 따로 만든 영상(게임 인트로 등)을 그날 글에
 * 붙이고 싶을 때가 있다. 글 파일(md)에 넣으면 재생성·다시 쓰기가 덮어쓰므로 옆 파일에 둔다.
 * 파일은 이 사이트의 `public/media/` 아래에만 둔다 — 다른 주소를 그대로 걸면 남의 서버가
 * 방문자를 추적하는 길이 된다 (글 본문 그림을 막은 것과 같은 이유, lib/md-links.ts).
 */
export interface PostVideo {
  /** 영상이 기본. "image"면 사진 한 장 — 랩로그가 메모에 붙은 캡처를 본문 사이에 넣는다 (scripts/lab-log.ts) */
  kind?: "image";
  section: "did" | "why" | "built" | "fail" | "next";
  /** 이 섹션의 몇 번째 문단 뒤에 놓을지 (0부터) — 삽화와 같다 */
  after: number;
  /** /media/로 시작하는 이 사이트 안 주소 */
  src: string;
  /** 영어 화면에 대신 그릴 사진 — 영문판이 따로 있는 화면의 캡처. src와 크기가 같아야 한다. 없으면 src를 그린다 */
  srcEn?: string;
  poster?: string;
  caption: string;
  captionEn?: string;
  /** 사진을 못 보는 사람에게 읽어 줄 문장 — 데브로그 사진(photos.json)에 있다. 없으면 캡션을 읽는다 */
  alt?: string;
  altEn?: string;
  width: number;
  height: number;
  /** 글이 가리키는 자리 — 그림 크기에 대한 비율(0–1). 영상은 from–to초 사이에만 (components/marked-media.tsx) */
  marks?: PostMark[];
  /** 영어 캡처(srcEn)에서 그 자리가 다를 때 — 글자 폭이 달라 같은 버튼도 옆으로 밀린다. 없으면 marks를 그린다 */
  marksEn?: PostMark[];
  /** 글이 캡처 전체를 말해 가리킬 한 곳이 없다 — 화면에는 쓰지 않고 표시가 빠졌는지 검사할 때만 본다 (scripts/title-shot.ts) */
  whole?: boolean;
  /** 웹에서 찾아 넣은 그림의 출처 — 캡션 끝에 "출처 이름"으로 링크한다. 내 캡처에는 없다 */
  credit?: PostCredit;
  /** 글 제목이 가리키는 화면의 캡처 — 화면에는 쓰지 않고 빠졌는지 검사할 때만 본다 (scripts/title-shot.ts) */
  titleShot?: boolean;
}

export interface PostCredit {
  name: string;
  /** https 주소만 */
  url?: string;
}

export function cleanCredit(v: unknown): PostCredit | undefined {
  if (!v || typeof v !== "object") return undefined;
  const c = v as Record<string, unknown>;
  const name = typeof c.name === "string" ? c.name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 60) : "";
  if (!name) return undefined;
  let url: string | undefined;
  if (typeof c.url === "string") {
    try {
      const u = new URL(c.url);
      if (u.protocol === "https:" && !u.username && !u.password) url = u.toString();
    } catch {
      // 주소가 아니면 이름만 쓴다
    }
  }
  return { name, ...(url ? { url } : {}) };
}

export interface PostMark {
  x: number;
  y: number;
  w: number;
  h: number;
  from?: number;
  to?: number;
}

const unit = (n: unknown) => typeof n === "number" && n >= 0 && n <= 1;
export function cleanMarks(v: unknown): PostMark[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const ok = v
    .filter((m) => m && typeof m === "object" && unit(m.x) && unit(m.y) && unit(m.w) && unit(m.h) && m.x + m.w <= 1.001 && m.y + m.h <= 1.001)
    .slice(0, 4)
    .map((m) => ({
      x: m.x, y: m.y, w: m.w, h: m.h,
      ...(typeof m.from === "number" && m.from >= 0 ? { from: m.from } : {}),
      ...(typeof m.to === "number" && m.to >= 0 ? { to: m.to } : {}),
    }));
  return ok.length ? ok : undefined;
}

const LOCAL = /^\/media\/[\w./-]+$/;

/** 우리 Blob 저장소의 그림 — 공개 전 실험실 소스와 검수 중인 랩로그만 쓴다 (lib/lab-blob.ts). 관리자에게만 그려진다 */
export function isBlobMedia(v: unknown): v is string {
  if (typeof v !== "string") return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.endsWith(".public.blob.vercel-storage.com") && !u.username && !u.password;
  } catch {
    return false;
  }
}

/**
 * 이 사이트 안 파일만 남긴다 — 손으로 쓰는 파일이라 형식이 틀려도 화면은 안전해야 한다.
 * blob이면 우리 Blob 저장소 그림도 받는다 — 검수 중인 랩로그는 공개 전이라 그림이 아직 레포에 없다 (12/13)
 */
export function cleanVideos(v: unknown, opts: { blob?: boolean } = {}): PostVideo[] {
  const okSrc = (s: unknown) => typeof s === "string" && ((LOCAL.test(s) && !s.includes("..")) || (opts.blob === true && isBlobMedia(s)));
  if (!Array.isArray(v)) return [];
  return v
    .filter(
    (x): x is PostVideo =>
      x &&
      typeof x === "object" &&
      okSrc(x.src) &&
      (x.srcEn === undefined || okSrc(x.srcEn)) &&
      (x.poster === undefined || (typeof x.poster === "string" && LOCAL.test(x.poster) && !x.poster.includes(".."))) &&
      typeof x.section === "string" &&
      Number.isInteger(x.after) &&
      typeof x.caption === "string" &&
      [x.captionEn, x.alt, x.altEn].every((t) => t === undefined || typeof t === "string") &&
      (x.kind === undefined || x.kind === "image") &&
      x.width > 0 &&
      x.height > 0,
    )
    .map((x) => {
      const marks = cleanMarks(x.marks);
      const marksEn = cleanMarks(x.marksEn);
      const credit = cleanCredit(x.credit);
      const { marks: _drop, marksEn: _dropEn, credit: _dropC, ...rest } = x;
      void _drop;
      void _dropEn;
      void _dropC;
      return { ...rest, ...(marks ? { marks } : {}), ...(marksEn ? { marksEn } : {}), ...(credit ? { credit } : {}) };
    });
}

/** 파이프라인이 고른 사진(<date>.photos.json) — 우리 Blob의 그림만 받는다. 사람이 쓰는 videos.json은 /media/만 받아 둘이 섞이지 않는다 */
export function cleanPhotos(v: unknown): PostVideo[] {
  return cleanVideos(v, { blob: true }).filter((x) => x.kind === "image" && isBlobMedia(x.src));
}
