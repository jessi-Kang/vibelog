/**
 * run-log.ts — 홈 "지난 실행" 기록(content/run.json)을 갈래 단위로 쓴다 (갈래 목록은 lib/run-log.ts).
 *
 * 실행은 자기 갈래의 줄만 바꾸고 다른 갈래의 줄과 시각은 그대로 둔다. 소개 글·쇼츠 다시 만들기처럼
 * 데브로그만 다시 쓰는 실행이 채널로그 줄까지 지우던 것을 막는다.
 */
import fs from "node:fs";
import path from "node:path";
import { RUN_LOGS, logOf, type RunLog, type RunLogId, type RunLogLine } from "../lib/run-log";

const RUN_FILE = path.join(process.cwd(), "content", "run.json");

function readRunLog(): RunLog | null {
  try {
    return JSON.parse(fs.readFileSync(RUN_FILE, "utf8")) as RunLog;
  } catch {
    return null;
  }
}

/** 갈래 몇 개의 줄을 한 번에 바꾼다. 넘긴 갈래는 줄이 비어 있어도 지운다(이번 실행에 할 말이 없었다) */
export function writeRunSections(next: Partial<Record<RunLogId, Omit<RunLogLine, "log">[]>>): void {
  const prev = readRunLog();
  const now = new Date().toISOString();
  const lines: RunLogLine[] = [];
  const sections: Partial<Record<RunLogId, string>> = {};
  for (const { id } of RUN_LOGS) {
    const fresh = next[id];
    const kept = fresh ? [] : (prev?.lines ?? []).filter((l) => logOf(l) === id);
    const own = fresh ? fresh.map((l) => ({ ...l, log: id })) : kept.map((l) => ({ ...l, log: id }));
    if (!own.length) continue;
    lines.push(...own);
    sections[id] = fresh ? now : (prev?.sections?.[id] ?? prev?.at ?? now);
  }
  // at은 데브로그 갈래의 시각이다 — 첫 줄(데브로그 명령)과 짝이어야 밤 실행의 백업 회차 판정이 맞다
  const at = sections.devlog ?? now;
  const out: RunLog = { at, lines, sections };
  fs.writeFileSync(RUN_FILE, `${JSON.stringify(out, null, 2)}\n`);
}

export function writeRunSection(id: RunLogId, lines: Omit<RunLogLine, "log">[]): void {
  writeRunSections({ [id]: lines });
}
