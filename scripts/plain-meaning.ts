/**
 * 줄여서 뜻이 사라진 말·AI 티 나는 문장을 막는 규칙 — 원본은 `.claude/skills/plain-meaning/SKILL.md`.
 * 스킬 파일의 표시 구간을 그대로 읽어 글·대본 지시문(write)과 읽기·듣기 검사(review)에 넣는다.
 * 사람이 보는 스킬과 모델이 받는 지시문이 갈라지지 않게 한 곳에 둔다 (12/10 쇼츠 세 편).
 */
import fs from "node:fs";
import path from "node:path";

const SKILL = path.join(process.cwd(), ".claude", "skills", "plain-meaning", "SKILL.md");

function section(name: "write" | "review"): string {
  const text = fs.readFileSync(SKILL, "utf8");
  const m = text.match(new RegExp(`<!-- rules:${name} -->\\n([\\s\\S]*?)\\n<!-- /rules:${name} -->`));
  // 구간이 없으면 조용히 넘어가지 않는다 — 규칙이 빠진 채 밤 발행이 나가면 아무도 모른다
  if (!m) throw new Error(`plain-meaning 스킬에 rules:${name} 구간이 없습니다`);
  return m[1].trim();
}

/** 글·대본 지시문에 넣는 규칙 */
export function plainWriteRules(): string {
  return section("write");
}

/** 읽기·듣기 검사가 막힌 문장으로 고를 것 — 목록 줄 그대로 */
export function plainReviewItems(): string[] {
  return section("review")
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2));
}
