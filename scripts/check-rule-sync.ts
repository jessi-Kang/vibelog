/**
 * 커밋 규칙 블록(docs/02 §3)의 "문장" 부분이 plain-meaning 스킬의 쓰기 규칙과 함께 바뀌는지 확인한다.
 * 블록은 스킬 규칙을 커밋 메시지에 맞게 줄인 사본이라 자동으로 만들 수 없다 — 대신 스킬 쓰기 규칙의
 * 지문(해시)을 docs/02에 적어 두고, 스킬이 바뀌었는데 지문이 그대로면 커밋을 막는다.
 * 블록을 확인해 고친 뒤 `npx tsx scripts/check-rule-sync.ts --update`로 지문을 새로 적는다.
 * /about/rules 페이지는 빌드할 때 docs/02를 읽으므로 블록만 맞으면 페이지도 같다.
 *
 * AI 문장 패턴 사전(patterns.md)의 `검사:` 줄이 korean-style.ts에 실제로 있는 검사를 가리키는지도 본다 —
 * 사전에는 검사가 있다고 적혀 있는데 검사가 없으면 그 틀은 아무도 막지 않는다.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { STYLE_RULES } from "./korean-style";
import { plainExamples, plainPatterns, plainWriteRules } from "./plain-meaning";

const DOC = path.join(process.cwd(), "docs", "02-pipeline-and-setup.md");
const MARK = /<!-- plain-meaning-sync: ([0-9a-f]{12}) -->/;

const ids = new Set(STYLE_RULES.map((r) => r.id));
const missing = plainPatterns().flatMap((p) => p.checks.filter((c) => !ids.has(c)).map((c) => `${p.name} → ${c}`));
if (missing.length) {
  console.error(`AI 문장 패턴 사전의 검사 id가 korean-style.ts에 없습니다:\n${missing.join("\n")}`);
  process.exit(1);
}
plainExamples(); // 고쳐 쓴 예가 하나도 안 읽히면 여기서 멈춘다

const hash = crypto.createHash("sha256").update(plainWriteRules()).digest("hex").slice(0, 12);
const doc = fs.readFileSync(DOC, "utf8");
const m = doc.match(MARK);

if (process.argv.includes("--update")) {
  const line = `<!-- plain-meaning-sync: ${hash} -->`;
  fs.writeFileSync(DOC, m ? doc.replace(MARK, line) : doc);
  if (!m) throw new Error("docs/02에 plain-meaning-sync 표시가 없습니다");
  console.log(`지문을 ${hash}로 적었습니다`);
} else if (!m) {
  console.error("docs/02에 plain-meaning-sync 표시가 없습니다");
  process.exit(1);
} else if (m[1] !== hash) {
  console.error(
    "plain-meaning 스킬의 쓰기 규칙이 바뀌었는데 커밋 규칙 블록(docs/02 §3 \"문장\")의 지문이 그대로입니다.\n" +
      "블록에 같은 규칙을 반영한 뒤 `npx tsx scripts/check-rule-sync.ts --update`를 돌리세요.",
  );
  process.exit(1);
} else {
  console.log("커밋 규칙 블록과 스킬 쓰기 규칙의 지문이 같습니다");
}
