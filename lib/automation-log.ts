/**
 * 자동화 화면이 읽는 실행 기록 (12/30) — Vercel Blob에 둔다. 서버와 스크립트에서만 쓴다.
 *
 * 밤 실행은 GitHub Actions에서 한 단계로 돌아, 안에서 무엇을 하는 중인지와 단계마다 끝난 시각을 밖에서 알 수 없었다.
 * Claude 예약 작업은 레포를 바꾸지 않고 끝나는 날이 많아 돌았는지도 남지 않았다. 그래서 둘 다 끝나는 자리에서 기록을 남긴다.
 *
 * - `automation/steps/<단계>.json` — 단계 이름과 시각, 결과만. 저장소가 공개 읽기라 레포 이름이나 글 내용은 넣지 않는다
 * - `automation/claude/<작업>/<시각>-<무작위>.json` — 예약 작업의 결과 한 줄. 주소를 짐작할 수 없게 무작위 꼬리를 붙인다
 */
import { del, list, put } from "@vercel/blob";

const STEPS = "automation/steps/";
const CLAUDE = "automation/claude/";
/** 작업마다 남겨 두는 기록 수 — 화면은 오늘 것과 가장 새 것만 쓴다 */
const KEEP = 10;

export type StepRecordState = "run" | "ok" | "fail";

export interface StepRecord {
  id: string;
  state: StepRecordState;
  /** 이 단계를 시작한 시각 */
  start: string;
  /** 마지막으로 바뀐 시각 — 끝났으면 끝난 시각 */
  at: string;
}

export interface ClaudeRecord {
  task: string;
  at: string;
  ok: boolean;
  text: string;
}

export async function writeStep(r: StepRecord): Promise<void> {
  await put(`${STEPS}${r.id}.json`, JSON.stringify(r), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

type Blob = { url: string; pathname: string; uploadedAt: Date };

async function read<T>(b: Blob): Promise<T | null> {
  try {
    // 단계 기록은 같은 주소에 덮어쓴다 — 올린 시각을 붙여 CDN에 남은 앞 내용을 받지 않게 한다
    const res = await fetch(`${b.url}?v=${new Date(b.uploadedAt).getTime().toString(36)}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function readSteps(): Promise<Record<string, StepRecord>> {
  const { blobs } = await list({ prefix: STEPS, limit: 100 });
  const all = await Promise.all(blobs.map((b) => read<StepRecord>(b)));
  return Object.fromEntries(all.filter((r): r is StepRecord => Boolean(r?.id && r.at)).map((r) => [r.id, r]));
}

export async function writeClaude(r: ClaudeRecord): Promise<void> {
  const dir = `${CLAUDE}${r.task}/`;
  await put(`${dir}${Date.parse(r.at)}.json`, JSON.stringify(r), { access: "public", addRandomSuffix: true, contentType: "application/json" });
  const { blobs } = await list({ prefix: dir, limit: 100 });
  const old = [...blobs].sort((a, b) => b.pathname.localeCompare(a.pathname)).slice(KEEP);
  if (old.length) await del(old.map((b) => b.url)).catch(() => {});
}

/** 모든 작업의 기록 — 새 것부터 */
export async function readClaude(): Promise<ClaudeRecord[]> {
  const { blobs } = await list({ prefix: CLAUDE, limit: 200 });
  const all = await Promise.all(blobs.map((b) => read<ClaudeRecord>(b)));
  return all.filter((r): r is ClaudeRecord => Boolean(r?.task && r.at && r.text)).sort((a, b) => b.at.localeCompare(a.at));
}
