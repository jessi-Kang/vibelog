/**
 * 앞서 읽어 둔 작업 기록 (12/31) — 서버에서만 쓴다 (app/api/channel-worklog).
 *
 * Blob 목록을 한 번 받는 데만 1초쯤 걸려서, 요청마다 읽으면 작업 기록 탭이 그만큼 늦게 채워졌다. 관리자 요청은
 * CDN에도 두지 않아 늘 그 시간이 걸렸다. 읽은 것을 두었다가 바로 내주고, 1분이 지난 값이면 뒤에서 다시 읽는다.
 * 지난 값을 받은 브라우저는 `?fresh=1`로 한 번 더 물어 새 기록을 끼운다 (components/worklog-list.tsx).
 */
import { unstable_cache } from "next/cache";
import { readPendingWorklog } from "./worklog-pending";

export const WORKLOG_FRESH_SEC = 60;

/** at은 저장소를 읽은 시각(ms) */
export const cachedWorklog = unstable_cache(
  async (parent: string) => ({ at: Date.now(), records: await readPendingWorklog(parent) }),
  ["pending-worklog"],
  { revalidate: WORKLOG_FRESH_SEC },
);
