/**
 * Claude 예약 작업의 결과를 한 줄 남긴다 — 관리자 자동화 화면(/private/automation)이 읽는다.
 *
 *   npx tsx scripts/automation-log.ts done <작업> "<결과 한 문장>" [--fail] [--at <시각>]
 *   npx tsx scripts/automation-log.ts list
 *
 * 작업 이름은 lib/automation.ts CLAUDE_TASKS에 있다. 결과가 없었어도("바꾼 것이 없습니다") 남긴다 — 돌았는지 보려는 기록이다.
 * 저장소 주소가 공개 읽기라 비밀 키, 개인정보, 대화에서 나온 말은 적지 않는다. BLOB_READ_WRITE_TOKEN이 있어야 한다.
 */
import { CLAUDE_TASKS } from "../lib/automation";
import { readClaude, writeClaude } from "../lib/automation-log";
import { worklogProblems } from "../lib/worklog-check";

const MAX = 90;

async function main() {
  const args = process.argv.slice(2);
  const cmd = args.shift();
  if (cmd === "list") {
    for (const r of await readClaude()) console.log(`${r.at} ${r.task} ${r.ok ? "ok  " : "fail"} ${r.text}`);
    return;
  }
  const fail = args.includes("--fail");
  const i = args.indexOf("--at");
  const at = i >= 0 ? new Date(args[i + 1] ?? "") : new Date();
  const [task, text] = args.filter((a, n) => a !== "--fail" && a !== "--at" && (i < 0 || n !== i + 1));
  if (cmd !== "done" || !task || !text) throw new Error('쓰는 법: done <작업> "<결과 한 문장>" [--fail] [--at <시각>] | list');
  if (!CLAUDE_TASKS.some((t) => t.id === task)) throw new Error(`모르는 작업입니다. 가능한 이름: ${CLAUDE_TASKS.map((t) => t.id).join(", ")}`);
  if (Number.isNaN(at.getTime())) throw new Error("--at 시각을 읽지 못했습니다 (ISO 형식)");
  if (text.length > MAX || /\n/.test(text)) throw new Error(`결과는 한 줄, ${MAX}자까지입니다 (지금 ${text.length}자)`);
  const bad = worklogProblems([text]);
  if (bad.length) throw new Error(`고쳐 쓸 표현이 있습니다: ${bad.map((b) => JSON.stringify(b)).join(", ")}`);
  await writeClaude({ task, at: at.toISOString(), ok: !fail, text });
  console.log(`남겼습니다: ${task} — ${text}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
