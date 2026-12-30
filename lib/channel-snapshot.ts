/**
 * 채널 페이지를 그릴 때 같이 넣는 새 게시물과 새 작업 기록 수 (12/31) — 서버에서만 쓴다.
 *
 * 탭 숫자와 소개 카드는 글에 들어간 것만 세어 그린 뒤 브라우저가 나머지를 받아 더했다. "작업 기록 10"이 1–2초 뒤 187로
 * 바뀌어 잘못된 숫자처럼 보였다. 페이지를 5분마다 새로 그리며 그때의 값을 넣어 두면 처음부터 맞는 숫자가 나온다.
 * 그 뒤에 들어온 것은 지금처럼 브라우저가 받아 바꾼다 (components/channel-snapshot.tsx).
 */
import { unstable_cache } from "next/cache";
import { pendingChannelPosts } from "./channel-pending";
import { hasBlob } from "./channel-store";
import { channelWorkTimes } from "./channel-work";
import { channelOf } from "./channels";
import { HEATMAP_DAYS, addDays, todayKst } from "./commit-hours";
import type { ChannelPostRef } from "./content";
import { worklogSlug } from "./worklog";
import { pendingWorklog } from "./worklog-pending";

export interface ChannelSnapshot {
  posts: ChannelPostRef[];
  /** 아직 글에 들어가지 않은 작업 기록 수 — 기록 자체는 브라우저가 받는다 */
  worklog: number;
}

/** 페이지를 새로 그릴 때마다 저장소를 읽게 하는 열쇠 — 시각 없이 두면 새로 그린 페이지에 지난 값이 들어간다 */
const minute = () => String(Math.floor(Date.now() / 60_000));

const readChannel = unstable_cache(
  async (slug: string, _minute: string): Promise<ChannelSnapshot> => {
    const [posts, worklog] = await Promise.all([pendingChannelPosts(slug), channelOf(worklogSlug(slug)) ? pendingWorklog(slug) : []]);
    return { posts, worklog: worklog.length };
  },
  ["channel-snapshot"],
  { revalidate: 300 },
);

const readWork = unstable_cache(async (_minute: string) => channelWorkTimes(weekStart()), ["work-snapshot"], { revalidate: 300 });

/** 홈 잔디와 같은 창 — 오늘 포함 7일, KST 자정부터 */
export const weekStart = () => `${addDays(todayKst(), -(HEATMAP_DAYS - 1))}T00:00:00+09:00`;

/** 못 읽거나 오래 걸리면 없이 그린다 — 그때는 브라우저가 받은 값이 처음 값이다 */
async function orNothing<T>(what: string, read: () => Promise<T>): Promise<T | undefined> {
  if (!hasBlob()) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read(), new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("timeout")), 40_000)))]);
  } catch (err) {
    console.warn(`[snapshot] ${what} 읽기 실패 — ${(err as Error).name}`);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export const channelSnapshot = (slug: string) => orNothing("채널", () => readChannel(slug, minute()));

/** 최근 7일 작업 기록의 시각 — 홈 통계 줄과 잔디 */
export const workSnapshot = () => orNothing("작업 기록", () => readWork(minute()));
