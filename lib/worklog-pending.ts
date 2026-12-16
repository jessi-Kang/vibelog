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

/** hidden: "skip"(방문자)은 하나씩 숨긴 기록을 빼고, "mark"(관리자)는 hidden을 붙여 같이 준다 */
export async function pendingWorklog(parent: string, hidden: "skip" | "mark" = "skip"): Promise<WorklogItem[]> {
  const used = new Set(getDevlogs(parent, { all: true }).flatMap((d) => (d.channel?.worklog ?? []).map((w) => w.key)));
  const blobs: { pathname: string; url: string; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: `channels/${worklogSlug(parent)}/posts/`, cursor, limit: 1000 });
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
  const todo = [...latest.entries()].filter(([k]) => !used.has(k)).map(([, b]) => b).slice(-100);
  const records = await Promise.all(
    todo.map(async (b) => {
      try {
        const res = await fetch(b.url, { signal: AbortSignal.timeout(8_000) });
        return res.ok ? ((await res.json()) as StoredChannelRecord) : null;
      } catch {
        return null;
      }
    }),
  );
  const out: WorklogItem[] = [];
  for (const r of records) {
    if (!r || r.channel !== worklogSlug(parent) || typeof r.key !== "string" || Number.isNaN(Date.parse(String(r.postedAt))) || !usableWorklog(r)) continue;
    const off = isHiddenWorklog(parent, r.key);
    if (off && hidden === "skip") continue;
    out.push({ ...recordToWorklog(r), ...(off ? { hidden: true } : {}) });
  }
  // 관리자에게는 공개된 글이 쓴 기록 가운데 하나씩 숨긴 것도 준다 — 미리 그린 페이지에는 빠져 있어 다시 공개할 길이 없다
  if (hidden === "mark") {
    for (const d of getDevlogs(parent, { all: true })) {
      for (const w of d.channel?.worklog ?? []) if (isHiddenWorklog(parent, w.key)) out.push({ ...w, logDate: d.date, hidden: true });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
