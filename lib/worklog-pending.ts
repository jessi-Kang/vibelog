/**
 * 아직 채널로그 글에 들어가지 않은 작업 기록 — 채널 페이지 작업 기록 탭이 받는 즉시 보여 주려고 Blob 기록을 읽는다.
 * 서버에서만 쓴다 (app/api/channel-worklog). 게시물 탭의 lib/channel-pending.ts와 같은 길이다.
 *
 * 기록에는 고친 내용을 적은 지시문(prompt) 원문이 들어 있어 내보내지 않는다 — 문장(caption·intent)과 사본 그림만 준다.
 * 문장 검사(lib/worklog-check.ts)에 걸린 기록은 관리자에게도 주지 않는다: 받기 전에 걸렀어야 할 것이고, 고쳐 다시 보내면 새 기록이 된다.
 */
import { list } from "@vercel/blob";
import type { StoredChannelRecord } from "./channel-record";
import { blobImage, getDevlogs } from "./content";
import { isHiddenWorklog } from "./visibility";
import { worklogProblems } from "./worklog-check";
import { isWorklogType, worklogSlug, type WorklogItem } from "./worklog";

export function recordToWorklog(r: StoredChannelRecord): WorklogItem {
  const images = (Array.isArray(r.images) ? r.images : []).map(blobImage).filter((u): u is string => Boolean(u)).slice(0, 10);
  const why = r.intent?.trim();
  const textEn = r.captionEn?.trim();
  const whyEn = why ? r.intentEn?.trim() : undefined;
  return {
    key: r.key,
    at: String(r.postedAt),
    ...(isWorklogType(r.type) ? { type: r.type } : {}),
    text: String(r.caption ?? "").trim().slice(0, 1500),
    ...(why ? { why: why.slice(0, 1500) } : {}),
    ...(textEn ? { textEn: textEn.slice(0, 1500) } : {}),
    ...(whyEn ? { whyEn: whyEn.slice(0, 1500) } : {}),
    ...(images.length ? { images } : {}),
  };
}

/** 보여 주고 글에 넣어도 되는 기록인가 — 문장이 있고 검사를 지났나 */
export const usableWorklog = (r: Pick<StoredChannelRecord, "caption" | "intent">) => Boolean(r.caption?.trim()) && worklogProblems([r.caption, r.intent]).length === 0;

/** 파일 이름 `<열쇠>-<무작위>.json`에서 열쇠 */
const keyOf = (pathname: string) => pathname.split("/").pop()?.replace(/-[^-]+\.json$/, "") ?? "";

/** 한 번 읽은 기록 — 고친 기록은 새 주소로 올라오므로(lib/channel-store.ts) 같은 주소의 내용은 바뀌지 않는다 */
const readOnce = new Map<string, WorklogItem | null>();

async function readRecord(url: string, channel: string): Promise<WorklogItem | null> {
  const had = readOnce.get(url);
  if (had !== undefined) return had;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const r = (await res.json()) as StoredChannelRecord;
    const ok = r?.channel === channel && typeof r.key === "string" && !Number.isNaN(Date.parse(String(r.postedAt))) && usableWorklog(r);
    const item = ok ? recordToWorklog(r) : null;
    readOnce.set(url, item);
    return item;
  } catch {
    // 잠깐 못 읽은 것은 기억하지 않는다 — 다음 요청이 다시 읽는다
    return null;
  }
}

/** 글에 들어간 기록의 열쇠 */
const usedKeys = (parent: string) => new Set(getDevlogs(parent, { all: true }).flatMap((d) => (d.channel?.worklog ?? []).map((w) => w.key)));

/** 저장소에서 바로 읽은 기록 — 글에 들어간 것은 빼고, 하나씩 숨긴 것은 아직 거르지 않았다 */
export async function readPendingWorklog(parent: string): Promise<WorklogItem[]> {
  const channel = worklogSlug(parent);
  const used = usedKeys(parent);
  const blobs: { pathname: string; url: string; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: `channels/${channel}/posts/`, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  // 같은 열쇠의 파일이 둘 이상이면 가장 늦게 올린 것만 읽는다 — 고쳐 다시 올린 기록(사본 다시 뜨기·영어판 넣기)이 새 이름으로 남는다
  const latest = new Map<string, (typeof blobs)[number]>();
  for (const b of blobs) {
    if (!b.pathname.endsWith(".json")) continue;
    const k = keyOf(b.pathname);
    const had = latest.get(k);
    if (!had || new Date(b.uploadedAt) > new Date(had.uploadedAt)) latest.set(k, b);
  }
  // 개수로 자르지 않는다 — 열쇠는 해시라 목록이 시간순이 아니어서, 100개로 자르면 아무 날짜의 기록이나 빠졌다 (12/31)
  const records = await Promise.all([...latest.entries()].filter(([k]) => !used.has(k)).map(([, b]) => readRecord(b.url, channel)));
  return records.filter((w): w is WorklogItem => w !== null);
}

/**
 * hidden: "skip"(방문자)은 하나씩 숨긴 기록을 빼고, "mark"(관리자)는 hidden을 붙여 같이 준다.
 * records에 앞서 읽어 둔 것(lib/worklog-cache.ts)을 넘기면 저장소를 읽지 않는다 — 글에 들어간 것과 숨긴 것은 지금 값으로 다시 거른다
 */
export async function pendingWorklog(parent: string, hidden: "skip" | "mark" = "skip", records?: WorklogItem[]): Promise<WorklogItem[]> {
  const used = usedKeys(parent);
  const out: WorklogItem[] = [];
  for (const w of records ?? (await readPendingWorklog(parent))) {
    if (used.has(w.key)) continue;
    const off = isHiddenWorklog(parent, w.key);
    if (off && hidden === "skip") continue;
    out.push({ ...w, ...(off ? { hidden: true } : {}) });
  }
  // 관리자에게는 공개된 글이 쓴 기록 가운데 하나씩 숨긴 것도 준다 — 미리 그린 페이지에는 빠져 있어 다시 공개할 길이 없다
  if (hidden === "mark") {
    for (const d of getDevlogs(parent, { all: true })) {
      for (const w of d.channel?.worklog ?? []) if (isHiddenWorklog(parent, w.key)) out.push({ ...w, logDate: d.date, hidden: true });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
