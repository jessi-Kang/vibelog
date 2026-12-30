/**
 * 앞서 읽어 둔 값을 바로 내주는 서버 보관 (12/31) — 서버에서만 쓴다.
 *
 * Blob 목록이나 GitHub를 한 번 읽는 데 1–2초가 걸린다. 응답은 CDN에 1–5분만 두고 방문은 그보다 드물어서,
 * 화면을 열 때마다 그 시간을 기다렸다. 읽은 값을 두었다가 바로 주고, freshSec이 지난 값이면 뒤에서 다시 읽으며 `stale`을 붙인다.
 * stale을 받은 브라우저는 `?fresh=1`로 한 번 더 물어 새 값으로 바꾼다 (lib/fresh-fetch.ts).
 */
import { unstable_cache } from "next/cache";

export interface Kept<T> {
  value: T;
  /** freshSec보다 오래전에 읽은 값 */
  stale: boolean;
}

/** fresh면 둔 값을 거치지 않고 바로 읽는다. value는 JSON으로 옮길 수 있는 값이어야 한다 */
export function kept<A extends string[], T>(name: string, freshSec: number, read: (...args: A) => Promise<T>) {
  const cached = unstable_cache(async (...args: A) => ({ at: Date.now(), value: await read(...args) }), [name], { revalidate: freshSec });
  return async (args: A, fresh = false): Promise<Kept<T>> => {
    if (fresh) return { value: await read(...args), stale: false };
    const k = await cached(...args);
    return { value: k.value, stale: Date.now() - k.at > freshSec * 1000 };
  };
}

/** 공용 캐시에 두는 시간 — 지난 값은 짧게 두어 다음 방문이 새 값을 바로 받게 한다 */
export const keptCache = (stale: boolean, sec: number) => (stale ? "public, s-maxage=5" : `public, s-maxage=${sec}, stale-while-revalidate=${sec}`);

export const wantsFresh = (req: Request) => new URL(req.url).searchParams.get("fresh") === "1";
