/**
 * Blob에 있는 기록 여러 개를 읽는 한 곳 (12/31) — 서버에서만 쓴다.
 *
 * 기록 수백 개를 한꺼번에 요청하면 몇 개는 8초 안에 오지 않는다. 못 읽은 것을 말없이 빼던 때는
 * 기록 177개가 0개로, 139개가 42개로 세어져 그 수가 페이지에 들어갔다. 동시에 읽는 수를 묶고 두 번까지 다시 읽는다.
 * 그래도 못 읽으면 오류를 던진다 — 덜 센 값을 보관하거나 그리지 않고, 앞서 읽어 둔 값이 그대로 쓰인다 (lib/kept.ts).
 */
const AT_ONCE = 24;
const TRIES = 3;

let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(run: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    return await run();
  } finally {
    // 기다리는 것이 있으면 자리를 그대로 넘긴다
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/** 한 건. 지워졌거나(4xx) JSON이 아니면 null, 잠깐 못 읽은 것이 이어지면 오류 */
export async function readBlobJson<T>(url: string): Promise<T | null> {
  for (let n = 1; ; n++) {
    try {
      const { status, text } = await slot(async () => {
        const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
        return { status: res.status, text: await res.text() };
      });
      if (status >= 500 || status === 429) throw new Error(`blob ${status}`);
      if (status >= 400) return null;
      try {
        return JSON.parse(text) as T;
      } catch {
        return null;
      }
    } catch (err) {
      if (n >= TRIES) throw err;
    }
  }
}
