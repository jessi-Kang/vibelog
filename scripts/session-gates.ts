/**
 * session-gates.ts — 세션이 직접 쓴 글·소스를 올리기 전에 거치는 검사 (lab-source.ts·channel-source.ts가 같이 쓴다).
 * 세션이 쓴 글은 밤 실행의 다시 쓰기를 거치지 않으므로, 걸리면 올리지 않고 고쳐서 다시 올린다.
 */
import { findStyleHits } from "./korean-style";
import { findEnglishHits } from "./english-style";
import { headingProblems } from "./flavor-rule";
import { postShapeHits } from "./post-shape";
import { repeatIntroHits } from "./repeat-intro";
import { postLinkProblems } from "./post-links";
import { highlightGaps, highlightProblems } from "./highlight-gap";

/** 한국어 문체 목록의 "강" 규칙에 걸리면 올리지 않는다 — 세션이 쓴 메모·리서치·글도 밤 실행 글과 같은 검사를 거친다.
 * 12/16 랩로그 소제목 "게시물 하나를 집어 맡겼습니다"가 검사 없이 올라가 공개됐다. */
export function styleGate(what: string, ...texts: (string | undefined)[]) {
  const hits = texts.flatMap((t) => (t ? [...findStyleHits(t), ...findEnglishHits(t, { quoted: true })] : [])).filter((h) => h.rule.level === "strong");
  if (hits.length)
    throw new Error(`${what} 문장이 표현 검사(한국어·영어)에 걸렸습니다 — 고쳐서 다시 올린다\n${hits.map((h) => `「${h.match}」 ${h.sentence}\n  → ${h.rule.why}`).join("\n")}`);
}

/** 제목·소제목 꼴 검사(scripts/post-shape.ts) — 글은 앞선 글 제목과 비교하고, 리서치는 TITLE_RULE 꼴만 본다 (12/17) */
export function shapeGate(what: string, hits: ReturnType<typeof postShapeHits>) {
  if (hits.length) throw new Error(`${what} 제목·소제목이 꼴 검사에 걸렸습니다 — 고쳐서 다시 올린다\n${hits.map((h) => `「${h.match}」 ${h.sentence}\n  → ${h.rule.why}`).join("\n")}`);
}

/** 소제목과 본문이 같은 말을 두 번 하는 곳, 조건을 걸고 뜻밖의 결과를 붙인 소제목 (scripts/flavor-rule.ts headingProblems, 12/30) */
export function headingGate(what: string, ko: string) {
  const problems = headingProblems(ko);
  if (problems.length) throw new Error(`${what} 소제목을 고쳐서 다시 올린다\n${problems.map((p) => `${p.sentence}\n  → ${p.why}`).join("\n")}`);
}

/** 글마다 되풀이되는 첫 문단(scripts/repeat-intro.ts) — 채널 소개, "~에 ~를 올렸습니다"로 시작하기, 지난 글과 같은 문장 (12/28) */
export function repeatGate(what: string, kind: "channel" | "lab", slug: string, date: string, ko: string, en?: string) {
  const hits = repeatIntroHits(kind, slug, date, ko, en);
  if (hits.length) throw new Error(`${what} 첫 문단이 지난 글과 되풀이됩니다 — 고쳐서 다시 올린다\n${hits.map((h) => `${h.sentence}\n  → ${h.why}`).join("\n")}`);
}

/** 형광펜(scripts/highlight-gap.ts) — 하나도 없는 글과 영어판에 빠진 곳은 막고, 칠이 없는 긴 섹션은 알리기만 한다 (12/22) */
export function highlightGate(what: string, ko: string, en?: string) {
  const problems = highlightProblems(ko, en);
  if (problems.length) throw new Error(`${what}: ${problems.join(", ")} — 강조할 내용을 찾아 칠하고 다시 올린다`);
  const gaps = highlightGaps(ko);
  if (gaps.length) console.log(`${what}에서 형광펜이 없는 긴 섹션: ${gaps.join(", ")} — 강조할 내용이 있는지 다시 읽어 본다 (없으면 그대로 둔다)`);
}

/** 다른 글을 언급한 자리의 링크(scripts/post-links.ts) — 빠졌거나 없는 글로 가면 올리지 않는다 (12/31) */
export function postLinkGate(what: string, self: string, ko: string, en?: string) {
  const problems = postLinkProblems(self, ko, en);
  if (problems.length) throw new Error(`${what}의 글 링크를 고쳐서 다시 올린다 (목록: npx tsx scripts/post-links.ts list)\n${problems.join("\n")}`);
}
