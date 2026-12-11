// 밤 자동 실행이 쇼츠를 만들지 정한다 — 대본·목소리·그림에 돈을 쓰기 전에 본다.
// 글은 커밋 5개가 모인 밤마다 나가지만, 그날 일이 영상으로 볼 만하다는 뜻은 아니다.
// 9/9–12/11 쇼츠 52편 중 vibelog가 27편이었고, 대부분 파이프라인 안쪽(검사·지시문·도구)을
// 고친 날이라 화면에 보여 줄 것이 없어 다이어그램·그림으로 채웠다 (12/11).
//
// 두 조건을 모두 지나야 만든다.
//  1. 글 모델이 같은 호출에서 정한 shortWorthy가 true — 처음 보는 사람이 화면에서 달라진 것을
//     볼 수 있는 날인가 (scripts/generate.ts "shortWorthy"). 글 호출에 붙어 비용이 늘지 않는다.
//     값이 없는 글(12/11 전, manual 글)은 만든다 — 판단한 적이 없어서다.
//  2. 같은 레포의 앞 쇼츠에서 SHORTS_GAP_DAYS일이 지났다 — 같은 프로젝트가 밤마다 나오지 않게.
//     지난 52편에 걸면 18편이 남는다.
// 다시 만들기(regen·rewrite)는 사람이 고른 것이라 이 검사를 거치지 않는다.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

export const SHORTS_GAP_DAYS = 7;

export type GateResult = { make: true } | { make: false; reason: string; reasonEn: string };

/** 순수 판정 — 테스트·시뮬레이션이 쓴다 */
export function decideShorts(
  date: string,
  shortWorthy: boolean | undefined,
  earlierShortDates: string[],
  gapDays = SHORTS_GAP_DAYS,
): GateResult {
  if (shortWorthy === false) {
    return {
      make: false,
      reason: "오늘 일은 화면에서 달라진 것이 없어 쇼츠를 만들지 않습니다",
      reasonEn: "no short — nothing a viewer can see changed today",
    };
  }
  const day = Date.parse(`${date}T00:00:00Z`);
  const last = earlierShortDates
    .filter((d) => d < date)
    .sort()
    .at(-1);
  if (last) {
    const gap = Math.round((day - Date.parse(`${last}T00:00:00Z`)) / 86_400_000);
    if (gap < gapDays) {
      return {
        make: false,
        reason: `앞 쇼츠(${last})에서 ${gap}일밖에 안 지나 만들지 않습니다 — ${gapDays}일에 한 편`,
        reasonEn: `no short — last one was ${gap} day(s) ago (${last}), one per ${gapDays} days`,
      };
    }
  }
  return { make: true };
}

function earlierShorts(repo: string, date: string): string[] {
  const dir = path.join(process.cwd(), "content/shorts", repo);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((f) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f)?.[1])
    .filter((d): d is string => !!d && d < date);
}

function postShortWorthy(repo: string, date: string): boolean | undefined {
  const file = path.join(process.cwd(), "content/devlog", repo, `${date}.md`);
  if (!fs.existsSync(file)) return undefined;
  const v = matter(fs.readFileSync(file, "utf8")).data.shortWorthy;
  return typeof v === "boolean" ? v : undefined;
}

export function shortsGate(repo: string, date: string): GateResult {
  return decideShorts(date, postShortWorthy(repo, date), earlierShorts(repo, date));
}
