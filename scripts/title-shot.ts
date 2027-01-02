/**
 * 글이 말하는 화면의 캡처가 글에 있는지 본다 — 제목(12/28)과 본문(12/31).
 *
 * 제목이 "등불 화면"을 말하는 글에 그 화면이 한 장도 없었다. 그날 커밋에 캡처가 없으면 사진 단계(scripts/photos.ts)가
 * 고를 것이 없는데, 빠졌다고 알리는 곳도 없었다. 글 모델이 제목이 가리키는 화면을 frontmatter `titleScreen`에
 * 적고(없으면 빈 문자열), 그 화면의 캡처에는 videos.json·photos.json에서 `titleShot: true`를 단다.
 *
 * 제목 화면 한 장만 챙기자 본문은 글만 이어졌다. 그래서 본문 대목(뭘 했나, 왜, 삽질 포인트, `### ` 이야기)마다 그 대목이
 * 말하는 화면을 `bodyScreens: [["소제목", "화면 이름"], …]`에 적고, 화면이 있는 대목에는 캡처를 넣는다. 장수로 정하지
 * 않는다 — 화면에 보이지 않는 일을 말하는 대목은 ""로 둔다. 캡처가 그 대목의 문단 뒤에 있으면 채운 것으로 본다.
 *
 * 대목마다 한 장이면 문단이 여럿인 대목에서 첫 문단만 그림이 있고 나머지는 글로만 읽어야 했다 (2027-01-02). 새 글은
 * 화면 이름을 문단마다 적는다: `["소제목", ["화면 이름", ""]]`. 이름을 적은 문단마다 그 문단 바로 뒤에 캡처가 있어야 한다.
 * 그날 인사 문단은 세지 않는다.
 *
 * 캡처만 있으면 그 안의 어디를 말하는지 읽는 사람이 찾아야 한다 (12/31). 그림마다 글이 말하는 자리를 `marks`로 적고(영어 캡처에서
 * 자리가 다르면 `marksEn`), 캡처 전체를 말하는 그림에는 `whole: true`를 적는다. 자리는 그림을 열어 보고 정한다.
 *
 *   npx tsx scripts/title-shot.ts list           캡처나 표시가 빠진 글 — 아침 세션이 채운다
 *   npx tsx scripts/title-shot.ts <글.md> …       pre-commit 검사
 *
 * 넣을 수 없는 화면이면 이유를 적는다. 제목은 frontmatter `noTitleShot`, 본문은 그 대목의 셋째 칸:
 *   "private" 공개 전 프로젝트나 관리자만 보는 화면, "gone" 지금은 없어져 다시 볼 수 없는 화면.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { parseHeadings, parseSections } from "../lib/content";
import { cleanPhotos, cleanVideos, type PostVideo } from "../lib/post-video";
import { splitParas, type FigSection } from "./figure-types";
import { GREETING_HAS } from "./greeting";

const DIR = "content/devlog";
/** 이 날짜 글부터 titleScreen 칸이 있어야 한다 — 지난 글에는 칸이 없다 */
const SINCE = "2026-12-28";
/** 이 날짜 글부터 bodyScreens 칸이 있어야 한다. 그 전 글은 칸이 있을 때만 본다 */
const BODY_SINCE = "2026-12-30";
/** 이 날짜 글부터 화면 이름을 문단마다 적는다 */
const PARA_SINCE = "2027-01-01";
/** 화면을 볼 대목 — "다음 할 것"은 아직 없는 화면이고, 소식은 그림을 두지 않는다 */
const BODY_SECTIONS = ["did", "why", "fail"] as const;
export const NO_SHOT_REASONS = ["private", "gone"];

/** 글 하나의 문제. 없으면 null. 순수 함수 */
export function titleShotProblem(date: string, data: Record<string, unknown>, hasShot: boolean): string | null {
  const screen = data.titleScreen;
  if (data.intro === true) return null;
  if (screen === undefined) return date >= SINCE ? 'titleScreen 칸이 없습니다 — 제목이 가리키는 화면의 이름을, 화면에 보이지 않는 일이면 ""를 적습니다' : null;
  if (typeof screen !== "string") return "titleScreen은 글자여야 합니다";
  if (!screen.trim() || hasShot) return null;
  if (data.noTitleShot === undefined) return `제목이 가리키는 화면("${screen}")의 캡처가 없습니다 — 캡처를 넣고 titleShot: true를 달거나, 넣을 수 없으면 noTitleShot에 이유(${NO_SHOT_REASONS.join(", ")})를 적습니다`;
  return NO_SHOT_REASONS.includes(String(data.noTitleShot)) ? null : `noTitleShot은 ${NO_SHOT_REASONS.join(", ")} 중 하나입니다`;
}

export interface BodyBlock {
  heading: string;
  section: FigSection;
  /** 이 대목의 첫 문단과 끝 문단 — 그림 자리(after)와 같은 번호, 소제목 줄은 뺀다 */
  from: number;
  to: number;
  /** 이 대목이 말하는 화면. 적지 않았으면 undefined, 화면이 없으면 "" */
  screen?: string;
  reason?: string;
  /** 화면을 문단마다 적었다 — 이 칸은 문단 하나다 */
  para?: boolean;
}

/** bodyScreens의 한 줄. 둘째 칸은 대목 하나의 화면(지난 글)이거나 문단마다의 화면이다 */
export type BodyRow = [string, string | string[]];

const same = (t: string) => t.replace(/\[\[([^|\]]+)\|[^\]]*\]\]/g, "$1").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** 그날 인사("새해 복 많이 받으세요")만 있는 문단 — scripts/greeting.ts가 붙이므로 글 모델은 세지 못한다 */
const isGreeting = (p: string) => p.length < 80 && GREETING_HAS.some((re) => re.test(p));

/** 모델 답의 bodyScreens에서 [소제목, 화면 이름(문단마다면 목록)] 꼴만 남긴다 */
export function cleanBodyScreens(v: unknown): BodyRow[] {
  if (!Array.isArray(v)) return [];
  const text = (x: unknown) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, 80) : "");
  return v.flatMap((x): BodyRow[] => {
    if (!Array.isArray(x) || !text(x[0])) return [];
    if (Array.isArray(x[1])) return [[text(x[0]), x[1].map(text)]];
    return typeof x[1] === "string" ? [[text(x[0]), text(x[1])]] : [];
  });
}

/** 본문을 대목으로 나누고 bodyScreens에 적힌 화면을 잇는다. 순수 함수 */
export function bodyBlocks(ko: string, screens: unknown): BodyBlock[] {
  const sections = parseSections(ko);
  const headings = parseHeadings(ko);
  const rows = Array.isArray(screens) ? screens.filter((r): r is unknown[] => Array.isArray(r)) : [];
  return BODY_SECTIONS.flatMap((section) => {
    const text = sections[section];
    // 소제목이 없는 섹션은 "특별한 삽질은 없었습니다"처럼 말할 화면이 없다
    if (typeof text !== "string") return [];
    const paras = splitParas(text);
    const starts = paras.flatMap((p, i) => (p.startsWith("### ") ? [i] : []));
    const blocks: BodyBlock[] = [];
    const title = headings[section];
    if (title && starts[0] !== 0) blocks.push({ heading: title, section, from: 0, to: (starts[0] ?? paras.length) - 1 });
    starts.forEach((s, i) => blocks.push({ heading: paras[s].slice(4).trim(), section, from: s + 1, to: (starts[i + 1] ?? paras.length) - 1 }));
    return blocks.flatMap((b): BodyBlock | BodyBlock[] => {
      const row = rows.find((r) => typeof r[0] === "string" && same(r[0]) === same(b.heading));
      const list = row?.[1];
      if (Array.isArray(list)) {
        const at = paras.flatMap((p, i) => (i >= b.from && i <= b.to && !isGreeting(p) ? [i] : []));
        return at.map((i, n) => ({ ...b, from: i, to: i, para: true, screen: typeof list[n] === "string" ? list[n].trim() : undefined, ...(row?.[2] !== undefined ? { reason: String(row[2]) } : {}) }));
      }
      return row ? { ...b, screen: typeof row[1] === "string" ? row[1].trim() : undefined, ...(row[2] !== undefined ? { reason: String(row[2]) } : {}) } : b;
    });
  });
}

/** 캡처가 빠졌거나 판단을 적지 않은 대목. 순수 함수 */
export function bodyShotProblems(date: string, data: Record<string, unknown>, ko: string, pics: { section: string; after: number }[]): string[] {
  if (data.intro === true || (data.bodyScreens === undefined && date < BODY_SINCE)) return [];
  return bodyBlocks(ko, data.bodyScreens).flatMap((b) => {
    if (date >= PARA_SINCE && !b.para) return [`"${b.heading}" 대목의 화면을 문단마다 적지 않았습니다 — ["소제목", ["첫 문단의 화면", "둘째 문단의 화면"]], 화면에 보이지 않는 문단은 ""로 적습니다`];
    if (b.para && b.screen === undefined) return [`"${b.heading}" 대목의 문단 ${b.from}이 bodyScreens에 없습니다 — 화면 이름을, 화면에 보이지 않는 문단이면 ""를 적습니다`];
    if (b.screen === undefined) return [`"${b.heading}" 대목이 bodyScreens에 없습니다 — ["소제목", "화면 이름"]을, 화면에 보이지 않는 일이면 ["소제목", ""]를 적습니다`];
    if (!b.screen || pics.some((p) => p.section === b.section && p.after >= b.from && p.after <= b.to)) return [];
    if (b.reason === undefined) return [`"${b.heading}" 대목이 말하는 화면("${b.screen}")의 캡처가 없습니다 — ${b.section} 섹션 문단 ${b.from}–${b.to} 뒤에 넣거나, 넣을 수 없으면 셋째 칸에 이유(${NO_SHOT_REASONS.join(", ")})를 적습니다`];
    return NO_SHOT_REASONS.includes(b.reason) ? [] : [`"${b.heading}" 대목의 이유는 ${NO_SHOT_REASONS.join(", ")} 중 하나입니다`];
  });
}

/** 글이 말하는 자리를 표시하지 않은 캡처. 영상은 보지 않는다. 순수 함수 */
export function markProblems(pics: Pick<PostVideo, "kind" | "caption" | "alt" | "marks" | "whole">[]): string[] {
  return pics.flatMap((p) =>
    p.kind !== "image" || p.marks?.length || p.whole === true
      ? []
      : [`"${p.caption || p.alt || "설명 없는 캡처"}" 캡처에 표시가 없습니다 — 그림을 보고 글이 말하는 자리를 marks로(영어 캡처에서 자리가 다르면 marksEn도), 캡처 전체를 말하면 whole: true를 적습니다`],
  );
}

function readList(file: string): unknown {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
}

function problemsOf(file: string): { title: string | null; body: string[]; marks: string[] } {
  const base = file.replace(/\.md$/, "");
  const pics = [...cleanVideos(readList(`${base}.videos.json`)), ...cleanPhotos(readList(`${base}.photos.json`))];
  const { data, content } = matter(fs.readFileSync(file, "utf8"));
  const date = path.basename(base);
  return {
    title: titleShotProblem(date, data, pics.some((p) => p.titleShot === true)),
    body: bodyShotProblems(date, data, content.split("<!-- en -->")[0], pics),
    marks: markProblems(pics),
  };
}

/** 제목이 화면을 가리키는데 그 캡처가 없는 글인가 — 밤 실행이 실행 기록에 남긴다 */
export function titleShotMissing(file: string): boolean {
  try {
    return problemsOf(file).title !== null;
  } catch {
    return false; // 글 발행을 막지 않는다
  }
}

/** 캡처가 빠진 본문 대목 수 — 밤 실행이 실행 기록에 남긴다 */
export function bodyShotsMissing(file: string): number {
  try {
    return problemsOf(file).body.length;
  } catch {
    return 0;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const all = () =>
    fs.readdirSync(DIR).flatMap((repo) => {
      const d = path.join(DIR, repo);
      return fs.statSync(d).isDirectory() ? fs.readdirSync(d).filter((f) => f.endsWith(".md")).map((f) => path.join(d, f)) : [];
    });
  const listing = args[0] === "list";
  const bad = (listing ? all() : args.filter((f) => fs.existsSync(f))).flatMap((f) => {
    const { title, body, marks } = problemsOf(f);
    return [...(title ? [title] : []), ...body, ...marks].map((why) => `${f}: ${why}`);
  });
  bad.forEach((l) => (listing ? console.log(l) : console.error(l)));
  if (listing && !bad.length) console.log("빠진 글이 없습니다");
  if (!listing && bad.length) process.exitCode = 1;
}
