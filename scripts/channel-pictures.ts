/**
 * channel-pictures.ts — 세션이 쓰는 채널로그에 그림을 넣는다 (12/20). 채널로그에는 그림이 하나도 들어가지 않았다:
 * 데브로그는 밤 실행이 삽화를 그리고(scripts/figures.ts), 랩로그는 메모 캡처를 넣는데, 채널로그는 둘 다 없었다.
 *
 * 그림은 두 가지다. 글.json에 함께 적으면 `channel-source.ts post`가 검사해 글과 같이 쓴다.
 *  - images: 작업 기록·게시물에 딸린 캡처. 화면으로 보이는 일(모눈이 어긋난 자리, 붙은 간격)을 테두리(marks)로 짚는다.
 *    [{from: 기록 열쇠, pic?: 몇 번째 그림(1부터), section, after, caption, captionEn, width, height, marks 또는 whole: true}]
 *    from은 이 글에 넣는 게시물·작업 기록 열쇠여야 하고, 그 기록에 실제로 있는 그림만 쓴다 — 남의 주소를 걸지 않는다.
 *    marks는 그림을 보고 정한다(그림 크기에 대한 비율 x·y·w·h). 짐작해서 적으면 엉뚱한 곳이 강조되어 나간다.
 *    둘 중 하나는 꼭 적는다 — 캡처 전체를 말해 짚을 한 곳이 없을 때만 whole: true.
 *    split: 장 여러 개를 세로로 이어 붙인 캡처는 같은 높이로 n조각(2–4) 잘라 옆으로 나란히 둔 그림을 새로 만들어 올린다
 *    (splitStacked). 세로로 긴 그림을 그대로 넣으면 넓은 화면에서 칸 가운데 좁은 띠로만 보였다. 이때 width·height·marks는
 *    나란히 둔 새 그림 기준이다 — 먼저 `split` 명령으로 새 그림을 만들어 보고 marks를 정한다.
 *  - figures: 화면이 없는 일(렌더 순서, 판단 갈래)을 그린 다이어그램. 데브로그 삽화와 같은 검증기(scripts/figure-types.ts)를 지난다.
 *    [{section, after, alt, altEn, svg, svgEn, caption?, captionEn?}] — 라벨의 숫자는 그 섹션 본문에 있어야 한다.
 * caption은 scripts/flavor-rule.ts CAPTION_FLAVOR_RULE(그림 설명의 말맛)을 따른다.
 * 둘 다 API를 부르지 않는다. 그림이 이해를 돕는 자리에만 넣고, 넣을 자리가 없으면 넣지 않는다.
 */
import { parseSections } from "../lib/content";
import { isBlobMedia, type PostVideo } from "../lib/post-video";
import { captionEchoesBody, FigError, pictureSpot, splitParas, toFigure, type PostFigure } from "./figure-types";

/** 그림을 넣을 수 있는 섹션 — 반응 섹션은 판정 카드가 자리를 쓴다 */
const PIC_SECTIONS = ["did", "why", "next"] as const;
type PicSection = (typeof PIC_SECTIONS)[number];

export type DraftImage = { split?: unknown; from?: unknown; pic?: unknown; section?: unknown; after?: unknown; caption?: unknown; captionEn?: unknown; width?: unknown; height?: unknown; marks?: unknown; whole?: unknown };
export type DraftFigure = { section?: unknown; after?: unknown; alt?: unknown; altEn?: unknown; svg?: unknown; svgEn?: unknown; caption?: unknown; captionEn?: unknown };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function sectionParas(ko: string, en: string, section: unknown, after: unknown, what: string): { key: PicSection; koText: string; enText: string; after: number } {
  if (!PIC_SECTIONS.includes(section as PicSection)) throw new Error(`${what}: section은 ${PIC_SECTIONS.join("·")} 가운데 하나다`);
  const key = section as PicSection;
  const koText = parseSections(ko)[key] ?? "";
  const enText = parseSections(en)[key] ?? "";
  if (!koText) throw new Error(`${what}: 글에 ${key} 섹션이 없다`);
  const n = splitParas(koText).length;
  if (!Number.isInteger(after) || (after as number) < 0 || (after as number) >= n) throw new Error(`${what}: after는 0–${n - 1} (${key} 섹션의 문단 순번)`);
  // 소제목 줄 바로 뒤 자리는 그 소제목의 첫 문단 뒤로 적게 한다 (데브로그 그림과 같은 기준)
  if (pictureSpot(splitParas(koText), after as number) !== after) throw new Error(`${what}: after ${after}는 소제목 줄이다 — 소제목 아래 문단의 순번을 쓴다`);
  if (splitParas(enText).length !== n) throw new Error(`${what}: 영어판 ${key} 섹션의 문단 수가 한국어판(${n})과 다르다 — 그림 자리가 어긋난다`);
  return { key, koText, enText, after: after as number };
}

function cleanMarksStrict(v: unknown, what: string) {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || !v.length) throw new Error(`${what}: marks는 [{x,y,w,h}] 꼴이다`);
  return v.map((m, i) => {
    const r = m as Record<string, unknown>;
    const [x, y, w, h] = [r?.x, r?.y, r?.w, r?.h].map(Number);
    if (![x, y, w, h].every((n) => Number.isFinite(n)) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.0001 || y + h > 1.0001) throw new Error(`${what}: marks[${i}]는 그림 안의 비율(0–1)이다`);
    return { x, y, w, h };
  });
}

/** 나란히 둘 때 조각 사이 간격(px) — 캡처 왼쪽 위 픽셀 색으로 채운다 */
const SPLIT_GAP = 24;

/** 세로로 이어 붙은 캡처를 같은 높이 n조각으로 잘라 옆으로 나란히 둔 그림(JPEG)을 만든다 */
export async function splitStacked(src: string, n: number): Promise<{ bytes: Buffer; width: number; height: number }> {
  const { default: sharp } = await import("sharp");
  const res = await fetch(src);
  if (!res.ok) throw new Error(`그림을 받지 못했다 (${res.status}): ${src}`);
  const input = Buffer.from(await res.arrayBuffer());
  const meta = await sharp(input).metadata();
  const w = meta.width ?? 0;
  const h = Math.floor((meta.height ?? 0) / n);
  if (!w || h < 50) throw new Error(`그림이 ${n}조각으로 자르기에 작다`);
  const { data } = await sharp(input).extract({ left: 0, top: 0, width: 1, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const background = { r: data[0], g: data[1], b: data[2] };
  const pieces = await Promise.all(Array.from({ length: n }, (_, i) => sharp(input).extract({ left: 0, top: i * h, width: w, height: h }).toBuffer()));
  const width = w * n + SPLIT_GAP * (n - 1);
  const bytes = await sharp({ create: { width, height: h, channels: 3, background } })
    .composite(pieces.map((input, i) => ({ input, left: i * (w + SPLIT_GAP), top: 0 })))
    .jpeg({ quality: 88 })
    .toBuffer();
  return { bytes, width, height: h };
}

/** split 그림을 Blob에 올린다 — 이름은 원본과 조각 수로 정해 같은 글.json을 다시 올려도 한 장이다 */
async function uploadSplit(slug: string, src: string, n: number): Promise<{ url: string; width: number; height: number }> {
  const { put } = await import("@vercel/blob");
  const { createHash } = await import("node:crypto");
  const made = await splitStacked(src, n);
  const name = createHash("sha256").update(`${src}#${n}`).digest("hex").slice(0, 12);
  const b = await put(`channels/${slug}/media/split-${name}.jpg`, made.bytes, { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "image/jpeg" });
  return { url: b.url, width: made.width, height: made.height };
}

/** 글.json의 images를 frontmatter images로 바꾼다. records는 이 글에 넣는 게시물·작업 기록 */
export async function channelImages(draft: unknown, records: { key: string; images: string[] }[], ko: string, en: string, slug = ""): Promise<PostVideo[]> {
  if (draft === undefined) return [];
  if (!Array.isArray(draft)) throw new Error("images는 배열이다");
  const byKey = new Map(records.map((r) => [r.key, r]));
  const seen = new Set<string>();
  const out: PostVideo[] = [];
  for (const [i, x] of (draft as DraftImage[]).entries()) {
    const what = `images[${i}]`;
    const rec = byKey.get(str(x?.from));
    if (!rec) throw new Error(`${what}: from은 이 글에 넣는 게시물·작업 기록 열쇠다`);
    const pic = x.pic === undefined ? 1 : Number(x.pic);
    const src = Number.isInteger(pic) && pic >= 1 ? rec.images[pic - 1] : undefined;
    if (!src || !isBlobMedia(src)) throw new Error(`${what}: ${rec.key}에 ${pic}번째 그림이 없다 (그림 ${rec.images.length}장)`);
    if (seen.has(src)) throw new Error(`${what}: 같은 그림을 두 번 넣었다`);
    seen.add(src);
    const { key, koText, enText, after } = sectionParas(ko, en, x.section, x.after, what);
    const caption = str(x.caption);
    const captionEn = str(x.captionEn);
    if (!caption || !captionEn) throw new Error(`${what}: caption·captionEn을 쓴다`);
    if (captionEchoesBody(caption, koText) || captionEchoesBody(captionEn, enText)) throw new Error(`${what}: 설명이 본문 문장을 되풀이한다 — 그림에서 보이는 것을 쓴다`);
    let width = Number(x.width);
    let height = Number(x.height);
    let url = src;
    if (x.split !== undefined) {
      const n = Number(x.split);
      if (!Number.isInteger(n) || n < 2 || n > 4) throw new Error(`${what}: split은 2–4다`);
      if (!slug) throw new Error(`${what}: split 그림을 올릴 채널이 없다`);
      const up = await uploadSplit(slug, src, n);
      if (x.width !== undefined && (width !== up.width || height !== up.height)) throw new Error(`${what}: 나란히 둔 그림은 ${up.width}×${up.height}다 — width·height를 맞춘다`);
      ({ url, width, height } = up);
    }
    if (!(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0)) throw new Error(`${what}: width·height는 그림의 실제 픽셀 크기다`);
    const marks = cleanMarksStrict(x.marks, what);
    if (!marks && x.whole !== true) throw new Error(`${what}: 글이 말하는 자리를 marks로 짚는다 — 캡처 전체를 말하면 whole: true`);
    out.push({ section: key, after, src: url, caption, captionEn, width, height, kind: "image" as const, ...(marks ? { marks } : { whole: true }) } as PostVideo);
  }
  return out;
}

/** 글.json의 figures를 <날짜>.figures.json 꼴로 바꾼다 — 데브로그 삽화와 같은 검증기를 지난다 */
export function channelFigures(draft: unknown, ko: string, en: string): PostFigure[] {
  if (draft === undefined) return [];
  if (!Array.isArray(draft)) throw new Error("figures는 배열이다");
  return (draft as DraftFigure[]).map((x, i) => {
    const what = `figures[${i}]`;
    const { key, koText, enText, after } = sectionParas(ko, en, x.section, x.after, what);
    const alt = str(x.alt);
    const altEn = str(x.altEn);
    if (!alt || !altEn) throw new Error(`${what}: alt·altEn(그림을 못 보는 사람이 읽을 설명)을 쓴다`);
    const caption = str(x.caption);
    const captionEn = str(x.captionEn);
    if ((caption && captionEchoesBody(caption, koText)) || (captionEn && captionEchoesBody(captionEn, enText))) throw new Error(`${what}: 설명이 본문 문장을 되풀이한다 — 비워 두거나 그림에서 보이는 것을 쓴다`);
    try {
      const node = toFigure(str(x.svg), koText);
      const nodeEn = toFigure(str(x.svgEn), enText);
      return { section: key, after, alt, altEn, caption, captionEn, node, nodeEn } as PostFigure;
    } catch (e) {
      if (e instanceof FigError) throw new Error(`${what}: ${e.message}`);
      throw e;
    }
  });
}
