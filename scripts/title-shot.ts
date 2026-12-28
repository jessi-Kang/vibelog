/**
 * 제목이 가리키는 화면의 캡처가 글에 있는지 본다 (12/28).
 *
 * 제목이 "등불 화면"을 말하는 글에 그 화면이 한 장도 없었다. 그날 커밋에 캡처가 없으면 사진 단계(scripts/photos.ts)가
 * 고를 것이 없는데, 빠졌다고 알리는 곳도 없었다. 글 모델이 제목이 가리키는 화면을 frontmatter `titleScreen`에
 * 적고(없으면 빈 문자열), 그 화면의 캡처에는 videos.json·photos.json에서 `titleShot: true`를 단다.
 *
 *   npx tsx scripts/title-shot.ts list           캡처가 빠진 글 — 아침 세션이 찍어 넣는다
 *   npx tsx scripts/title-shot.ts <글.md> …       pre-commit 검사
 *
 * 넣을 수 없는 화면이면 frontmatter `noTitleShot`에 이유를 적는다:
 *   "private" 공개 전 프로젝트나 관리자만 보는 화면, "gone" 지금은 없어져 다시 볼 수 없는 화면.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { cleanPhotos, cleanVideos } from "../lib/post-video";

const DIR = "content/devlog";
/** 이 날짜 글부터 titleScreen 칸이 있어야 한다 — 지난 글에는 칸이 없다 */
const SINCE = "2026-12-28";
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

function readList(file: string): unknown {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
}

function problemOf(file: string): string | null {
  const base = file.replace(/\.md$/, "");
  const pics = [...cleanVideos(readList(`${base}.videos.json`)), ...cleanPhotos(readList(`${base}.photos.json`))];
  return titleShotProblem(path.basename(base), matter(fs.readFileSync(file, "utf8")).data, pics.some((p) => p.titleShot === true));
}

/** 제목이 화면을 가리키는데 그 캡처가 없는 글인가 — 밤 실행이 실행 기록에 남긴다 */
export function titleShotMissing(file: string): boolean {
  try {
    return problemOf(file) !== null;
  } catch {
    return false; // 글 발행을 막지 않는다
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
    const why = problemOf(f);
    return why ? [`${f}: ${why}`] : [];
  });
  bad.forEach((l) => (listing ? console.log(l) : console.error(l)));
  if (listing && !bad.length) console.log("빠진 글이 없습니다");
  if (!listing && bad.length) process.exitCode = 1;
}
