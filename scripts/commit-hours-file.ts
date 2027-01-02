/**
 * 홈 잔디 재료 — 날짜(KST)별 시간대 커밋 수를 content/commit-hours.json에 쌓는다.
 * `{ "2026-09-11": [0시, 1시, ... 23시] }`
 *
 * 다시 센 날은 더하지 않고 바꾼다 — 더하면 같은 날 다시 돌 때 두 배가 된다. 저장된 값이 더 큰 날은 그대로 둔다
 * (2027-01-02). 수집 기간의 시작이 하루의 중간에 걸려 첫날은 일부만 세지는데, 그 값으로 바꾸다 보니 지난 날짜가
 * 매시간 조금씩 줄었다(12/15는 90개가 넘는데 8로 적혀 있었다). 레포 하나를 못 읽은 실행이 지난 값을 줄이는 것도 막는다.
 */
import fs from "node:fs";
import path from "node:path";
import { hoursByDate, type CommitHours } from "../lib/commit-hours";

const HOURS_FILE = path.join(process.cwd(), "content", "commit-hours.json");

const sum = (row: number[] = []) => row.reduce((a, b) => a + b, 0);

/** 저장된 값에 새로 센 시각들을 합친다 — 날마다 합이 큰 쪽을 남긴다 */
export function mergeHours(stored: CommitHours, times: string[]): CommitHours {
  const out = { ...stored };
  for (const [date, row] of Object.entries(hoursByDate(times))) {
    if (sum(row) >= sum(out[date])) out[date] = row;
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

export function writeCommitHours(times: string[]): void {
  let stored: CommitHours = {};
  try {
    stored = JSON.parse(fs.readFileSync(HOURS_FILE, "utf8"));
  } catch {
    // 첫 실행 — 빈 기록에서 시작한다
  }
  const next = mergeHours(stored, times);
  fs.writeFileSync(HOURS_FILE, JSON.stringify(next, null, 2) + "\n");
  const all = (h: CommitHours) => Object.values(h).reduce((n, row) => n + sum(row), 0);
  console.log(`잔디: 커밋 ${times.length}개를 셌습니다. 저장된 합 ${all(stored)} → ${all(next)} (${Object.keys(next).length}일)`);
}
