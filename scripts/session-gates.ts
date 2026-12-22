/**
 * session-gates.ts — 세션이 직접 쓴 글·소스를 올리기 전에 거치는 검사 (lab-source.ts·channel-source.ts가 같이 쓴다).
 * 세션이 쓴 글은 밤 실행의 다시 쓰기를 거치지 않으므로, 걸리면 올리지 않고 고쳐서 다시 올린다.
 */
import { findStyleHits } from "./korean-style";
import { findEnglishHits } from "./english-style";
import { postShapeHits } from "./post-shape";
import { highlightGaps } from "./highlight-gap";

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

/** 글이 많은 섹션에 형광펜이 빠졌는지(scripts/highlight-gap.ts) — 세션이 쓴 채널로그 2편이 칠 없이 나갔다 (12/22) */
export function highlightGate(what: string, ko: string, en?: string) {
  const gaps = highlightGaps(ko, en);
  if (gaps.length) throw new Error(`${what}의 긴 섹션에 형광펜(==구절==)이 없습니다 — 섹션마다 하나를 칠해 다시 올린다: ${gaps.join(", ")}`);
}
