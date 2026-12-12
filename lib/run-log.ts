/**
 * 홈 "지난 실행" 기록(content/run.json)의 갈래 — 데브로그·채널로그·실험로그.
 *
 * 밤 실행은 레포 글(데브로그)과 채널 글(채널로그)을 같이 쓰고, 채널로그 올리기·실험로그처럼
 * 밤 실행 밖에서 도는 실행도 있다. 한 판에 섞어 두면 어느 줄이 어느 글의 이야기인지 갈리지 않았고,
 * 밤 실행 밖의 실행이 run.json을 통째로 덮으면 다른 갈래의 기록이 사라졌다 (12/12).
 * 그래서 줄마다 갈래(log)를 달고, 실행은 자기 갈래의 줄만 바꾼다 (scripts/run-log.ts).
 *
 * 새 갈래는 RUN_LOGS에 한 줄을 더하고, 그 실행이 writeRunSection(<id>, 줄)을 부르면 된다.
 * 화면은 줄이 있는 갈래만 그린다 — 아직 줄이 없는 갈래는 제목도 나오지 않는다.
 */
export const RUN_LOGS = [
  { id: "devlog", ko: "데브로그", en: "devlog" },
  { id: "channel", ko: "채널로그", en: "channel log" },
  { id: "lab", ko: "실험로그", en: "lab log" },
] as const;

export type RunLogId = (typeof RUN_LOGS)[number]["id"];

export interface RunLogLine {
  text: string;
  /** EN 모드 표기 — 없으면 text(ko) 폴백 */
  textEn?: string;
  kind?: "cmd" | "ok" | "fail" | "cur";
  /** 갈래 — 없으면 데브로그 (12/12 전 기록은 전부 없다) */
  log?: RunLogId;
}

export interface RunLog {
  /** 데브로그 갈래를 쓴 실행 시각 — 밤 실행의 백업 회차 판정이 이 값을 본다 (scripts/run.ts lastRunTsAt) */
  at: string; // ISO
  lines: RunLogLine[];
  /** 갈래마다 마지막으로 쓴 실행 시각 — 밤 실행 밖에서 돈 갈래는 at과 다르다 */
  sections?: Partial<Record<RunLogId, string>>;
}

export const logOf = (l: RunLogLine): RunLogId => l.log ?? "devlog";

/** 화면에 그릴 묶음 — 갈래 차례대로, 줄이 있는 것만 */
export function runLogGroups(log: Pick<RunLog, "lines" | "sections" | "at">): { id: RunLogId; at: string; lines: RunLogLine[] }[] {
  return RUN_LOGS.map((k) => ({
    id: k.id as RunLogId,
    at: log.sections?.[k.id] ?? log.at,
    lines: log.lines.filter((l) => logOf(l) === k.id),
  })).filter((g) => g.lines.length > 0);
}
