/**
 * channel-pictures.ts — 세션이 쓰는 채널로그에 그림을 넣는다 (12/20). 채널로그에는 그림이 하나도 들어가지 않았다:
 * 데브로그는 밤 실행이 삽화를 그리고(scripts/figures.ts), 랩로그는 메모 캡처를 넣는데, 채널로그는 둘 다 없었다.
 *
 * 그림은 두 가지다. 글.json에 함께 적으면 `channel-source.ts post`가 검사해 글과 같이 쓴다.
 *  - images: 작업 기록·게시물에 딸린 캡처. 화면으로 보이는 일(모눈이 어긋난 자리, 붙은 간격)을 테두리(marks)로 짚는다.
 *    [{from: 기록 열쇠, pic?: 몇 번째 그림(1부터), section, after, caption, captionEn, width, height, marks?}]
 *    from은 이 글에 넣는 게시물·작업 기록 열쇠여야 하고, 그 기록에 실제로 있는 그림만 쓴다 — 남의 주소를 걸지 않는다.
 *    marks는 그림을 보고 정한다(그림 크기에 대한 비율 x·y·w·h). 짐작해서 적으면 엉뚱한 곳이 강조되어 나간다.
 *  - figures: 화면이 없는 일(렌더 순서, 판단 갈래)을 그린 다이어그램. 데브로그 삽화와 같은 검증기(scripts/figure-types.ts)를 지난다.
 *    [{section, after, alt, altEn, svg, svgEn, caption?, captionEn?}] — 라벨의 숫자는 그 섹션 본문에 있어야 한다.
 * 둘 다 API를 부르지 않는다. 그림이 이해를 돕는 자리에만 넣고, 넣을 자리가 없으면 넣지 않는다.
 */
import { parseSections } from "../lib/content";
import { isBlobMedia, type PostVideo } from "../lib/post-video";
import { captionEchoesBody, FigError, splitParas, toFigure, type PostFigure } from "./figure-types";

/** 그림을 넣을 수 있는 섹션 — 반응 섹션은 판정 카드가 자리를 쓴다 */
const PIC_SECTIONS = ["did", "why", "next"] as const;
type PicSection = (typeof PIC_SECTIONS)[number];

export type DraftImage = { from?: unknown; pic?: unknown; section?: unknown; after?: unknown; caption?: unknown; captionEn?: unknown; width?: unknown; height?: unknown; marks?: unknown };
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

/** 글.json의 images를 frontmatter images로 바꾼다. records는 이 글에 넣는 게시물·작업 기록 */
export function channelImages(draft: unknown, records: { key: string; images: string[] }[], ko: string, en: string): PostVideo[] {
  if (draft === undefined) return [];
  if (!Array.isArray(draft)) throw new Error("images는 배열이다");
  const byKey = new Map(records.map((r) => [r.key, r]));
  const seen = new Set<string>();
  return (draft as DraftImage[]).map((x, i) => {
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
    const width = Number(x.width);
    const height = Number(x.height);
    if (!(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0)) throw new Error(`${what}: width·height는 그림의 실제 픽셀 크기다`);
    const marks = cleanMarksStrict(x.marks, what);
    return { section: key, after, src, caption, captionEn, width, height, kind: "image" as const, ...(marks ? { marks } : {}) } as PostVideo;
  });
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
