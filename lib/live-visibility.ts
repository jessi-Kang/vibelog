/**
 * 바로 반영하는 숨김 목록 — 쇼츠·채널 게시물·실험실 메모 하나 (12/13). 서버에서만 쓴다.
 *
 * content/visibility.json은 커밋·배포를 거쳐 몇 분 뒤에 반영된다. 문제가 생긴 게시물을 내리기에는 늦어서,
 * 관리자가 누르면 Blob `visibility/live-<무작위>.json`에 먼저 적고 방문자 브라우저가 이 목록을 받아
 * 그 자리에서 뺀다 (app/api/visibility-live, components/live-hidden.tsx). 커밋은 그대로 따라간다.
 *
 * 저장소는 공개 읽기라 주소에 무작위 꼬리를 붙인다. 쓸 때마다 새 파일을 올리고 앞 파일을 지운다 —
 * 같은 주소에 덮어쓰면 Blob CDN이 앞 내용을 한동안 내준다.
 */
import { del, list, put } from "@vercel/blob";
import type { ItemKind } from "./item-id";
import type { Visibility } from "./visibility";

const PREFIX = "visibility/live-";

export type LiveFile = Partial<Record<ItemKind, Record<string, Visibility>>>;

async function latest(): Promise<{ url: string; pathname: string; uploadedAt: Date }[]> {
  const page = await list({ prefix: PREFIX, limit: 100 });
  return [...page.blobs].sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}

export async function readLive(): Promise<LiveFile> {
  const [top] = await latest();
  if (!top) return {};
  // 파일마다 주소가 달라 CDN에 남은 앞 내용을 받을 일은 없다. 그래도 받는 쪽 캐시는 끈다
  const res = await fetch(top.url, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`live ${res.status}`);
  const j = (await res.json()) as LiveFile;
  return j && typeof j === "object" ? j : {};
}

export async function writeLive(kind: ItemKind, id: string, state: Visibility): Promise<void> {
  const before = await latest();
  const cur = before[0] ? await readLive() : {};
  const next: LiveFile = { ...cur, [kind]: { ...(cur[kind] ?? {}), [id]: state } };
  await put(`${PREFIX}${Date.now()}.json`, JSON.stringify(next), {
    access: "public",
    addRandomSuffix: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
  // 앞 파일은 지운다 — 실패해도 다음 읽기는 가장 새 파일을 고른다
  if (before.length) await del(before.map((b) => b.url)).catch(() => {});
}

/** 숨긴 것만 — 종류별 주소 목록 */
export function hiddenIds(file: LiveFile): Record<ItemKind, string[]> {
  const pick = (k: ItemKind) => Object.entries(file[k] ?? {}).filter(([, v]) => v === "hidden").map(([id]) => id);
  return { short: pick("short"), cpost: pick("cpost"), lnote: pick("lnote"), wlog: pick("wlog") };
}
