/**
 * 밤 실행이 지금 어느 단계인지 남긴다 — 관리자 자동화 화면(/private/automation)이 읽는다 (lib/automation-log.ts).
 *
 * 단계는 한 번에 하나만 돈다. begin이 앞 단계를 끝난 것으로 적고 다음 단계를 시작한다.
 * GitHub Actions에서 도는 실행만 적는다. 기록이 실패하거나 늦어도 발행을 막지 않는다 — 5초가 지나면 그냥 지나간다.
 */
import { writeStep, type StepRecordState } from "../lib/automation-log";

let on = false;
let cur: { id: string; start: string } | null = null;
/** 이 실행에서 한 번이라도 실패한 단계 — 뒤에 다른 레포가 같은 단계를 지나도 실패로 남긴다 */
const failed = new Set<string>();

/** 하루치 실행과 성과 읽기에서만 켠다 — 미리 보기나 지난 글 다시 쓰기가 오늘 기록을 덮지 않게 */
export function stepLogOn(): void {
  on = Boolean(process.env.GITHUB_ACTIONS && process.env.BLOB_READ_WRITE_TOKEN);
}

async function save(id: string, state: StepRecordState, start: string): Promise<void> {
  if (!on) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    writeStep({ id, state, start, at: new Date().toISOString() }).catch(() => console.warn(`[step] ${id} 기록 실패`)),
    new Promise<void>((r) => (timer = setTimeout(r, 5_000))),
  ]);
  clearTimeout(timer);
}

export async function begin(id: string): Promise<void> {
  if (!on || cur?.id === id) return;
  await end();
  cur = { id, start: new Date().toISOString() };
  await save(id, "run", cur.start);
}

/** 도는 단계를 끝낸다 — 도는 단계가 없으면 아무 일도 하지 않는다 */
export async function end(state: Exclude<StepRecordState, "run"> = "ok"): Promise<void> {
  if (!cur) return;
  const { id, start } = cur;
  cur = null;
  if (state === "fail") failed.add(id);
  await save(id, failed.has(id) ? "fail" : state, start);
}
