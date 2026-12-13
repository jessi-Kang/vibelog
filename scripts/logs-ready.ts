/**
 * 채널로그·랩로그를 쓸 원료가 모였나 (12/14).
 *
 * 채널로그·랩로그는 하루치 실행(새벽 4시)을 기다리지 않고 게시물·메모가 3개 모이면 바로 쓴다.
 * 채널 게시물은 기록을 받는 라우트(app/api/channel)가 바로 실행을 띄우고, 실험실 메모·리서치는
 * 세션이 Blob에 올리므로 1시간마다 도는 인식 배치(projects.yml)가 이 검사를 돌려 띄운다.
 * 라우트가 띄우지 못한 게시물도 여기서 받는다.
 *
 * 같은 원료로 거듭 띄우지 않는다: 글을 미루거나(줄기에 든 메모가 모자람) 안전 검사에 걸리면 처리
 * 위치가 그대로라, 원료 수만 보면 1시간마다 모델을 다시 부른다. 그래서 실행이 본 가장 늦은 원료
 * 시각을 content/logs-tried.json에 적고, 그보다 늦은 원료가 들어왔을 때만 다시 띄운다.
 *
 *   npx tsx scripts/logs-ready.ts   → 쓸 것이 있으면 GITHUB_OUTPUT에 ready=1 (비용 없음)
 */

import fs from "node:fs";
import path from "node:path";
import { isTestChannel, loadRecords, MIN_CHANNEL_POSTS, pickWindow, STATE_FILE, type ChannelState } from "./channel-log";
import { LAB_STATE_FILE, loadSources, MIN_LAB_NOTES, pickLabWindow, type LabState } from "./lab-log";

const TRIED_FILE = path.join(process.cwd(), "content", "logs-tried.json");
const TOPICS_FILE = path.join(process.cwd(), "content", "lab.json");

type Tried = { channel: Record<string, string>; lab: Record<string, string> };
export interface Ready {
  kind: "channel" | "lab";
  slug: string;
  count: number;
  /** 이번에 본 가장 늦은 원료 시각 */
  latest: string;
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

function readTried(): Tried {
  const t = readJson<Partial<Tried>>(TRIED_FILE, {});
  return { channel: t.channel ?? {}, lab: t.lab ?? {} };
}

const max = (list: string[]) => list.reduce((m, x) => (x > m ? x : m), "");

/** 원료가 3개 이상이고, 지난 실행이 보지 못한 원료가 있는 채널·주제 */
export async function findReady(): Promise<Ready[]> {
  const tried = readTried();
  const out: Ready[] = [];

  const chState = readJson<Record<string, ChannelState>>(STATE_FILE, {});
  const groups = new Map<string, Awaited<ReturnType<typeof loadRecords>>>();
  for (const r of await loadRecords()) {
    if (isTestChannel(r.channel)) continue;
    groups.set(r.channel, [...(groups.get(r.channel) ?? []), r]);
  }
  for (const [slug, all] of groups) {
    // 날짜를 맞추지 않으면 지난 글 뒤에 받은 것만 고른다 — 같은 날 다시 쓰기 창은 실행이 정한다
    const { picked } = pickWindow(all, chState[slug], "");
    const latest = max(picked.map((r) => r.receivedAt));
    if (picked.length >= MIN_CHANNEL_POSTS && latest > (tried.channel[slug] ?? "")) out.push({ kind: "channel", slug, count: picked.length, latest });
  }

  const labState = readJson<Record<string, LabState>>(LAB_STATE_FILE, {});
  for (const { slug } of readJson<{ slug: string }[]>(TOPICS_FILE, [])) {
    const { picked } = pickLabWindow(await loadSources(slug), labState[slug], "");
    const latest = max(picked.map((n) => n.at));
    const seen = max([labState[slug]?.lastAt ?? "", tried.lab[slug] ?? ""]);
    if (picked.length >= MIN_LAB_NOTES && latest > seen) out.push({ kind: "lab", slug, count: picked.length, latest });
  }
  return out;
}

/** 실행이 본 원료를 적는다 — 쓰든 미루든 같은 원료로는 다시 띄우지 않는다 */
export function markTried(list: Ready[]): void {
  if (!list.length) return;
  const tried = readTried();
  for (const r of list) tried[r.kind][r.slug] = r.latest;
  fs.writeFileSync(TRIED_FILE, `${JSON.stringify(tried, null, 2)}\n`);
}

if (process.argv[1]?.endsWith("logs-ready.ts")) {
  void findReady().then((ready) => {
    for (const r of ready) console.log(`ready    · ${r.kind} ${r.slug} 원료 ${r.count}개`);
    if (!ready.length) console.log("쓸 채널로그·랩로그 없음");
    if (ready.length && process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "ready=1\n");
  });
}
