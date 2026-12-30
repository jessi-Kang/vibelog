/**
 * 읽어 둔 값을 먼저 그리고, 지난 값(`stale`)이면 새 값으로 한 번 더 바꾼다 (12/31, 브라우저용 — 서버 쪽은 lib/kept.ts).
 * load는 못 받으면 null을 준다. 그때는 set을 부르지 않아 화면에 그려 둔 것이 그대로 있다. 첫 값을 받았는지를 돌려준다.
 */
export async function freshAfter<T extends { stale?: boolean }>(load: (fresh: boolean) => Promise<T | null>, set: (value: T) => void): Promise<boolean> {
  const first = await load(false);
  if (first) set(first);
  if (first && !first.stale) return true;
  const next = await load(true);
  if (next) set(next);
  return Boolean(first || next);
}
