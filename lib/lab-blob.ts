/**
 * 공개 전 실험실 소스와 검수 중인 랩로그를 Vercel Blob에 둔다 — 서버·스크립트에서만 쓴다 (12/13).
 *
 * 레포는 공개라, 아직 글이 되지 않은 메모·리서치나 검수 중인 글을 content/에 커밋하면 관리자에게만 보이게
 * 해 두어도 GitHub에서 누구나 읽는다. 그래서 공개되기 전까지는 Blob에만 두고, 글이 공개될 때
 * (scripts/lab-release.ts) 그 글과 글이 쓴 소스·그림을 레포로 옮기고 Blob에서 지운다.
 *
 * 경로 — 끝에 Blob이 무작위 꼬리를 붙인다. 이 저장소는 공개 읽기라 주소를 짐작할 수 없어야 한다
 * (채널 기록과 같다, lib/channel-store.ts)
 * - `lab/pending/<주제>/note-<id>-….json` — 메모 한 개 (content/lab-notes 한 줄과 같은 꼴)
 * - `lab/pending/<주제>/research-<id>-….md` — 리서치 한 편 (content/lab-research 파일과 같은 꼴)
 * - `lab/pending/<주제>/media/<이름>-….<확장자>` — 메모·리서치 그림
 * - `lab/review/<주제>/<날짜>-….md` — 검수 중인 랩로그 (content/lab 파일과 같은 꼴, 그림은 Blob 주소)
 * - `lab/ready/<주제>-….json` — 한 글로 묶을 메모 id들 `{at, ids}`. 랩로그는 개수가 아니라 이 표시가 있을 때만 쓴다
 */
import { del, list, put } from "@vercel/blob";

export const LAB_PENDING = "lab/pending/";
export const LAB_REVIEW = "lab/review/";
/** 글로 묶일 맥락이 모인 메모 — 메모를 받은 세션이 판단해 적는다 (12/14, scripts/lab-source.ts ready) */
export const LAB_READY = "lab/ready/";
const TOPIC_RE = /^[a-z0-9-]{1,40}$/;
const ID_RE = /^[A-Za-z0-9._-]{1,100}$/;

export interface LabBlob {
  url: string;
  pathname: string;
}

/** 이 경로 아래 파일 전부 — 쪽마다 1000개 */
export async function listLab(prefix: string): Promise<LabBlob[]> {
  const out: LabBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs.map((b) => ({ url: b.url, pathname: b.pathname })));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** 공개 읽기 저장소라 주소만 알면 받는다 — 캐시를 거치지 않게 */
export async function readBlobText(url: string): Promise<string> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`blob ${res.status}`);
  return res.text();
}

function checkTopic(topic: string): void {
  if (!TOPIC_RE.test(topic)) throw new Error(`주제 이름이 틀렸습니다: ${topic}`);
}

export async function putPendingNote(topic: string, note: { id: string } & Record<string, unknown>): Promise<string> {
  checkTopic(topic);
  if (!ID_RE.test(note.id)) throw new Error("메모 id가 틀렸습니다");
  const b = await put(`${LAB_PENDING}${topic}/note-${note.id}.json`, JSON.stringify(note, null, 2), {
    access: "public",
    addRandomSuffix: true,
    contentType: "application/json",
  });
  return b.url;
}

export async function putPendingResearch(topic: string, id: string, markdown: string): Promise<string> {
  checkTopic(topic);
  if (!ID_RE.test(id)) throw new Error("리서치 id가 틀렸습니다");
  const b = await put(`${LAB_PENDING}${topic}/research-${id}.md`, markdown, { access: "public", addRandomSuffix: true, contentType: "text/markdown; charset=utf-8" });
  return b.url;
}

const MEDIA_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export async function putPendingMedia(topic: string, name: string, bytes: Buffer): Promise<string> {
  checkTopic(topic);
  const m = /^([A-Za-z0-9_-]{1,80})\.(png|jpe?g|webp)$/.exec(name);
  if (!m) throw new Error("그림 파일 이름은 영문·숫자와 png·jpg·webp만 받습니다");
  const b = await put(`${LAB_PENDING}${topic}/media/${name}`, bytes, { access: "public", addRandomSuffix: true, contentType: MEDIA_TYPES[m[2]] });
  return b.url;
}

export async function putReviewLog(topic: string, date: string, markdown: string): Promise<string> {
  checkTopic(topic);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("날짜가 틀렸습니다");
  // 같은 날 다시 쓰면 앞 것을 지운다 — 한 날짜에 검수 중인 글은 하나다
  const old = (await listLab(`${LAB_REVIEW}${topic}/${date}`)).map((b) => b.url);
  const b = await put(`${LAB_REVIEW}${topic}/${date}.md`, markdown, { access: "public", addRandomSuffix: true, contentType: "text/markdown; charset=utf-8" });
  if (old.length) await del(old);
  return b.url;
}

export async function deleteLab(urls: string[]): Promise<void> {
  if (urls.length) await del(urls);
}

/** 경로에서 주제·종류·id를 읽는다 — Blob이 붙인 꼬리는 뗀다 */
export function parsePendingPath(pathname: string): { topic: string; kind: "note" | "research" | "media"; id: string } | null {
  const m = /^lab\/pending\/([a-z0-9-]{1,40})\/(?:(note|research)-(.+)-[A-Za-z0-9]+\.(?:json|md)|media\/(.+))$/.exec(pathname);
  if (!m) return null;
  if (m[4]) return { topic: m[1], kind: "media", id: m[4] };
  return { topic: m[1], kind: m[2] as "note" | "research", id: m[3] };
}

export function parseReviewPath(pathname: string): { topic: string; date: string } | null {
  const m = /^lab\/review\/([a-z0-9-]{1,40})\/(\d{4}-\d{2}-\d{2})-[A-Za-z0-9]+\.md$/.exec(pathname);
  return m ? { topic: m[1], date: m[2] } : null;
}

/** 한 주제의 공개 전 소스 원문 — 메모 JSON과 리서치 md. 읽지 못한 것은 건너뛴다 */
export async function readPending(topic?: string): Promise<{ topic: string; kind: "note" | "research"; id: string; url: string; text: string }[]> {
  const blobs = await listLab(topic ? `${LAB_PENDING}${topic}/` : LAB_PENDING);
  const items = blobs.map((b) => ({ b, p: parsePendingPath(b.pathname) })).filter((x) => x.p && x.p.kind !== "media");
  const out = await Promise.all(
    items.map(async ({ b, p }) => {
      try {
        return { topic: p!.topic, kind: p!.kind as "note" | "research", id: p!.id, url: b.url, text: await readBlobText(b.url) };
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is NonNullable<typeof x> => x !== null);
}

export async function readReviewLogs(): Promise<{ topic: string; date: string; url: string; text: string }[]> {
  const blobs = await listLab(LAB_REVIEW);
  const out = await Promise.all(
    blobs.map(async (b) => {
      const p = parseReviewPath(b.pathname);
      if (!p) return null;
      try {
        return { ...p, url: b.url, text: await readBlobText(b.url) };
      } catch {
        return null;
      }
    }),
  );
  return out.filter((x): x is NonNullable<typeof x> => x !== null);
}

export interface LabReady {
  topic: string;
  at: string;
  ids: string[];
  url: string;
}

/** 한 글로 묶을 메모를 적는다 — 같은 주제의 앞 표시는 지운다 */
export async function putReady(topic: string, ids: string[]): Promise<LabReady> {
  checkTopic(topic);
  if (!ids.length || ids.some((i) => !ID_RE.test(i))) throw new Error("메모 id가 틀렸습니다");
  const old = (await listLab(`${LAB_READY}${topic}-`)).map((b) => b.url);
  const at = new Date().toISOString();
  const b = await put(`${LAB_READY}${topic}.json`, JSON.stringify({ at, ids }), { access: "public", addRandomSuffix: true, contentType: "application/json" });
  if (old.length) await del(old);
  return { topic, at, ids, url: b.url };
}

/** 주제마다 가장 늦은 표시 */
export async function readReady(): Promise<Map<string, LabReady>> {
  const out = new Map<string, LabReady>();
  for (const b of await listLab(LAB_READY)) {
    const m = /^lab\/ready\/([a-z0-9-]{1,40})-[A-Za-z0-9]+\.json$/.exec(b.pathname);
    if (!m) continue;
    try {
      const j = JSON.parse(await readBlobText(b.url)) as { at?: unknown; ids?: unknown };
      if (typeof j.at !== "string" || !Array.isArray(j.ids)) continue;
      const r = { topic: m[1], at: j.at, ids: j.ids.filter((x): x is string => typeof x === "string"), url: b.url };
      if (!out.has(r.topic) || out.get(r.topic)!.at < r.at) out.set(r.topic, r);
    } catch {
      // 깨진 표시는 건너뛴다
    }
  }
  return out;
}
