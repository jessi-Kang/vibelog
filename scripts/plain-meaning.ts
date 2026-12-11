/**
 * 줄여서 뜻이 사라진 말·AI 티 나는 문장을 막는 규칙 — 원본은 `.claude/skills/plain-meaning/SKILL.md`.
 * 스킬 파일의 표시 구간을 그대로 읽어 글·대본 지시문(write)과 읽기·듣기 검사(review)에 넣는다.
 * 사람이 보는 스킬과 모델이 받는 지시문이 갈라지지 않게 한 곳에 둔다 (12/10 쇼츠 세 편).
 */
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), ".claude", "skills", "plain-meaning");
const SKILL = path.join(DIR, "SKILL.md");
/** AI 문장 패턴 사전 — 틀마다 실제로 나간 문장(✗)과 고쳐 쓴 문장(○) */
const PATTERNS = path.join(DIR, "patterns.md");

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

export interface PlainPattern {
  name: string;
  pairs: { bad: string; good: string }[];
  /** korean-style.ts 검사 id — 글자로 잡을 수 있는 틀만 */
  checks: string[];
}

/** 사전의 항목들 — `### 이름` 아래 ✗·○ 짝과 `검사:` 줄 */
export function plainPatterns(): PlainPattern[] {
  const text = fs.readFileSync(PATTERNS, "utf8");
  const out: PlainPattern[] = [];
  let cur: PlainPattern | null = null;
  let bad: string | null = null;
  for (const line of text.split("\n")) {
    const h = line.match(/^### (.+)/);
    if (h) {
      cur = { name: h[1].trim(), pairs: [], checks: [] };
      out.push(cur);
      bad = null;
      continue;
    }
    if (!cur) continue;
    if (line.startsWith("- ✗ ")) bad = line.slice(4).trim();
    else if (line.startsWith("- ○ ") && bad) {
      cur.pairs.push({ bad, good: line.slice(4).trim() });
      bad = null;
    } else if (line.startsWith("검사:")) {
      cur.checks = [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    }
  }
  return out;
}

/**
 * 글·대본·그림 설명 지시문에 넣는 "고쳐 쓴 예" — 규칙 문장만으로는 같은 틀이
 * 말만 바꿔 다시 나와서(12/11 다시 쓴 훅 12개 대부분), 실제로 나간 문장과 고친 문장을 같이 준다.
 */
export function plainExamples(): string {
  const items = plainPatterns().filter((p) => p.pairs.length);
  if (!items.length) throw new Error("AI 문장 패턴 사전에 고쳐 쓴 예가 없습니다");
  const lines = items.flatMap((p) => p.pairs.map((x) => `- [${p.name}] ✗ ${x.bad} → ○ ${x.good}`));
  return `아래는 이 블로그에서 실제로 나갔던 AI 티 나는 문장(✗)과 고쳐 쓴 문장(○)입니다. 낱말만 바꾼 같은 틀(✗와 모양이 같은 문장)도 쓰지 않습니다.\n${lines.join("\n")}`;
}
