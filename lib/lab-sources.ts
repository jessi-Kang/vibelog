/**
 * 실험실 소스(메모·리서치)의 공개 기준 — 공개된 랩로그가 쓴 소스만 방문자에게 보인다 (12/13).
 * 채팅에서 받아 적은 소스는 Blob에 두고(lib/lab-blob.ts) 관리자에게만 숨김 칩과 함께 보인다. 밤 실행이 그 소스로
 * 랩로그를 쓰면 글도 Blob에 24시간 두고(검수), 공개될 때 글과 소스가 같이 레포로 옮겨진다 (scripts/lab-release.ts).
 * 공개 예약이 걸린 것은 칩 옆에 공개 시각이 붙는다. 서버에서만 쓴다.
 */
import fs from "node:fs";
import path from "node:path";
import { getDevlogs, inReview, parseDevlogRaw, withPostLinks, type DevlogEntry, type LabNoteRef } from "./content";
import { hasBlob } from "./channel-store";
import { LAB_PENDING, listLab, parsePendingPath, readBlobText, readPending, readReviewLogs } from "./lab-blob";
import { loadResearch, parseResearch, readMinutes, RESEARCH_ID_RE, type LabResearch } from "./lab-research";
import { postPath } from "./post-id";
import { cleanCredit, cleanMarks, isBlobMedia } from "./post-video";
import { isHiddenLabNote, overrideOf } from "./visibility";

/** 소스 칸의 리서치 카드 — 본문 없이 */
export interface LabResearchCard {
  id: string;
  at: string;
  title: string;
  titleEn?: string;
  summary: string;
  summaryEn?: string;
  tool?: string;
  sources: number;
  minutes: number;
  href: string;
  /** 이 리서치를 쓴 글 — 아직 글에 들어가지 않았으면 없다 */
  logHref?: string;
  /** 공개 전 소스 — 관리자에게만. until은 그 소스를 쓴 글이 검수를 마치고 공개되는 시각 */
  hidden?: boolean;
  until?: string;
}

/** 공개 전 메모 — 관리자에게만 */
export type PendingNote = LabNoteRef & { logHref?: string; hidden: true; until?: string };

const IMAGE_RE = /^\/media\/lab\/[a-z0-9-]+\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/;

const size = (v: unknown) => typeof v === "number" && v > 0 && v < 20000;

/** 메모 한 줄 — 화면에 쓰는 칸만 (task는 글 모델의 맥락이라 내려보내지 않는다). blob: 공개 전 메모의 그림은 Blob에 있다 */
function cleanNote(n: Record<string, unknown>, blob = false): LabNoteRef | null {
  if (typeof n?.id !== "string" || typeof n.at !== "string" || typeof n.text !== "string") return null;
  const image = typeof n.image === "string" && (IMAGE_RE.test(n.image) || (blob && isBlobMedia(n.image))) ? n.image : undefined;
  const credit = image ? cleanCredit(n.imageCredit) : undefined;
  const marks = image ? cleanMarks(n.marks) : undefined;
  return {
    id: String(n.id),
    at: String(n.at),
    ...(typeof n.tool === "string" ? { tool: n.tool.slice(0, 40) } : {}),
    text: String(n.text).slice(0, 600),
    ...(typeof n.textEn === "string" ? { textEn: n.textEn.slice(0, 900) } : {}),
    ...(image ? { image } : {}),
    ...(credit ? { imageCredit: credit } : {}),
    ...(image && size(n.width) && size(n.height) ? { width: n.width as number, height: n.height as number } : {}),
    ...(image && marks ? { marks } : {}),
  };
}

/** content/lab-notes/<주제>.json */
export function labNotesFile(topic: string): LabNoteRef[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "content", "lab-notes", `${topic}.json`), "utf8")) as Record<string, unknown>[];
    return raw.map((n) => cleanNote(n)).filter((n): n is LabNoteRef => n !== null);
  } catch {
    return [];
  }
}

export function researchCard(r: LabResearch, href: string, logHref?: string): LabResearchCard {
  return {
    id: r.id,
    at: r.at,
    title: r.title,
    ...(r.titleEn ? { titleEn: r.titleEn } : {}),
    summary: r.summary,
    ...(r.summaryEn ? { summaryEn: r.summaryEn } : {}),
    ...(r.tool ? { tool: r.tool } : {}),
    sources: r.sources.length,
    minutes: readMinutes(r),
    href,
    ...(logHref ? { logHref } : {}),
  };
}

/** 공개된 랩로그가 쓴 소스 id와 그 글 주소 */
function usedBy(topic: string, all: boolean): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of getDevlogs(topic, all ? { all: true } : {})) {
    if (!d.lab) continue;
    const href = all ? `/private${postPath(d)}` : postPath(d);
    for (const n of d.lab.notes) if (n.id && !out.has(n.id)) out.set(n.id, href);
    for (const r of d.lab.research ?? []) if (!out.has(r.id)) out.set(r.id, href);
  }
  return out;
}

/**
 * 리서치 공개 여부 — 관리자가 정한 값(숨김·공개 버튼)이 공개 예약보다 앞선다 (12/15). 정한 적 없으면 공개된 랩로그가 쓴 것만.
 * 글이 되기 전에 "공개"를 누른 리서치는 lab-release가 레포로 옮긴 뒤부터 레포에 있다
 */
function researchShown(topic: string, id: string, used: Map<string, string>): boolean {
  const v = overrideOf("research", `${topic}/${id}`);
  return v ? v === "public" : used.has(id);
}

/** 방문자에게 보이는 리서치 */
export function publicResearch(topic: string): LabResearchCard[] {
  const used = usedBy(topic, false);
  return loadResearch(topic)
    .filter((r) => researchShown(topic, r.id, used))
    .map((r) => researchCard(r, `/lab/${topic}/r/${r.id}`, used.get(r.id)));
}

export function isPublicResearch(topic: string, id: string): boolean {
  return loadResearch(topic).some((r) => r.id === id) && researchShown(topic, id, usedBy(topic, false));
}

/** 공개된 글에 들지 않았지만 관리자가 "공개"를 누른 메모 — 레포 메모 파일에 옮겨진 것 (12/15) */
export function forcedPublicNotes(topic: string): LabNoteRef[] {
  const used = usedBy(topic, false);
  return labNotesFile(topic).filter((n) => n.id && !used.has(n.id) && overrideOf("lnote", `${topic}/${n.id}`) === "public");
}

/** 검수 중인 랩로그 — Blob에 있는 것. 레포에 reviewUntil이 남은 글(12/13 전 방식)도 같이 센다 */
export async function reviewLogs(read: () => ReturnType<typeof readReviewLogs> = readReviewLogs): Promise<DevlogEntry[]> {
  const fromBlob = hasBlob()
    ? (await read().catch(() => [])).map((x) => withPostLinks(parseDevlogRaw(x.text, x.topic, `${x.date}.md`, { dayNo: 0, blob: true }))).filter((e) => e.lab && e.date)
    : [];
  const fromRepo = getDevlogs(undefined, { all: true }).filter((d) => d.lab && inReview(d));
  return [...fromBlob, ...fromRepo.filter((d) => !fromBlob.some((b) => b.repo === d.repo && b.date === d.date))];
}

/** Blob의 공개 전 소스 원문 — 한 주제 */
async function blobSources(topic: string, read: (topic: string) => ReturnType<typeof readPending>): Promise<{ notes: LabNoteRef[]; research: LabResearch[] }> {
  if (!hasBlob()) return { notes: [], research: [] };
  const items = await read(topic).catch(() => []);
  const notes: LabNoteRef[] = [];
  const research: LabResearch[] = [];
  for (const x of items) {
    try {
      if (x.kind === "note") {
        const n = cleanNote(JSON.parse(x.text) as Record<string, unknown>, true);
        if (n) notes.push(n);
      } else {
        const r = parseResearch(topic, x.text, { blob: true });
        if (r) research.push(r);
      }
    } catch {
      // 깨진 파일은 건너뛴다
    }
  }
  return { notes, research };
}

/** 공개 전 리서치 한 편 — 관리자 리서치 페이지 (app/private/lab/[slug]/r/[id]) */
export async function pendingResearch(topic: string, id: string): Promise<LabResearch | undefined> {
  // 그 리서치 파일 하나만 읽는다 — 주제의 공개 전 소스를 전부 받던 때는 메모가 쌓일수록 리서치 페이지가 늦게 열렸다 (12/15)
  if (!hasBlob() || !RESEARCH_ID_RE.test(id)) return undefined;
  const blobs = await listLab(`${LAB_PENDING}${topic}/research-${id}`).catch(() => []);
  for (const b of blobs.reverse()) {
    const p = parsePendingPath(b.pathname);
    if (p?.kind !== "research" || p.id !== id) continue;
    try {
      const r = parseResearch(topic, await readBlobText(b.url), { blob: true });
      if (r) return r;
    } catch {
      // 깨진 파일은 건너뛴다
    }
  }
  return undefined;
}

/**
 * 관리자에게만 — 아직 공개된 글에 들어가지 않은 메모·리서치. 검수 중인 글에 든 것은 그 글(관리자 주소)과 공개 시각을 잇는다.
 * Blob의 것과, 레포에 있지만 아직 공개된 글이 쓰지 않은 것(12/13 전에 레포에 적은 미룬 메모)을 같이 준다.
 * 하나씩 숨긴 메모는 따로 간다 (app/api/private hiddenLabNotes)
 */
export async function pendingSources(
  topic: string,
  reviews?: DevlogEntry[] | Promise<DevlogEntry[]>,
  /** 앞서 읽어 둔 원문을 줄 때 (app/api/private) */
  read: (topic: string) => ReturnType<typeof readPending> = readPending,
): Promise<{ notes: PendingNote[]; research: LabResearchCard[] }> {
  // Blob 소스와 검수 중인 글은 서로 기다리지 않게 같이 읽는다 (12/14)
  const blobP = blobSources(topic, read);
  const used = usedBy(topic, false);
  // 방문자에게 이미 보이는 것 — 공개된 글이 쓴 것(숨기지 않은 것)과 "공개"를 눌러 레포로 옮겨진 것
  const pub = new Set([
    ...[...used.keys()].filter((id) => overrideOf("research", `${topic}/${id}`) !== "hidden"),
    ...forcedPublicNotes(topic).map((n) => n.id!),
    ...loadResearch(topic).filter((r) => researchShown(topic, r.id, used)).map((r) => r.id),
  ]);
  const review = new Map<string, { href: string; until?: string }>();
  for (const d of (await (reviews ?? reviewLogs())).filter((x) => x.repo === topic)) {
    // 관리자가 그 글을 따로 숨기거나 먼저 공개했으면 예약 시각은 뜻이 없다
    const v = { href: `/private${postPath(d)}`, until: overrideOf("post", `${d.repo}/${d.date}`) ? undefined : d.lab?.reviewUntil };
    for (const n of d.lab?.notes ?? []) if (n.id) review.set(n.id, v);
    for (const r of d.lab?.research ?? []) review.set(r.id, v);
  }
  const blob = await blobP;
  const seen = new Set<string>();
  const first = (id: string | undefined) => Boolean(id) && !pub.has(id!) && !seen.has(id!) && Boolean(seen.add(id!));
  const tag = (id: string) => {
    const v = review.get(id);
    return v ? { logHref: v.href, ...(v.until ? { until: v.until } : {}) } : {};
  };
  const notes: PendingNote[] = [...blob.notes, ...labNotesFile(topic)]
    .filter((n) => first(n.id) && !isHiddenLabNote(topic, n.id))
    .map((n) => ({ ...n, hidden: true as const, ...tag(n.id!) }));
  // 공개된 글이 쓴 리서치라도 관리자가 숨겼으면 여기(숨김 표시)로 온다
  const research: LabResearchCard[] = [...blob.research, ...loadResearch(topic)]
    .filter((r) => first(r.id))
    .map((r) => ({ ...researchCard(r, `/private/lab/${topic}/r/${r.id}`), hidden: true, ...tag(r.id) }));
  return { notes, research };
}
