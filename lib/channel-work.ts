/**
 * 채널 작업 기록의 시각 — 홈 잔디가 커밋처럼 센다 (12/30). 서버에서만 쓴다 (app/api/channel-work).
 *
 * 재료는 작업 기록(lib/worklog.ts) 하나다. 콘텐츠를 만드는 레포의 커밋도 매시간 작업 기록으로 들어오므로
 * (scripts/channel-commits.ts) 레포를 따로 세면 같은 일을 두 번 센다. 캡처만 올린 커밋은 거기서 이미 빠진다.
 * 인스타와 유튜브에 같이 보낸 기록은 한 번만 센다 — 열쇠가 같거나, 보낸 시각이 몇 초 달라 열쇠가 달라도 문장이 같다.
 *
 * 숨긴 채널과 숨긴 기록도 센다. 숨긴 프로젝트의 커밋처럼 시각만 나가고 이름과 문장은 나가지 않는다.
 */
import { list } from "@vercel/blob";
import { unstable_cache } from "next/cache";
import { readBlobJson } from "./blob-json";
import type { StoredChannelRecord } from "./channel-record";
import { allChannels, channelOf } from "./channels";
import { HEATMAP_DAYS, HOME_PERIODS, addDays, hoursByDate, todayKst, type CommitHours } from "./commit-hours";
import { worklogSlug } from "./worklog";

type WorkRecord = Pick<StoredChannelRecord, "key" | "postedAt" | "caption">;

/** 같은 일을 하나로 모은 시각(ISO) — 먼저 남긴 시각을 쓴다 */
export function workTimes(records: WorkRecord[], since: string): string[] {
  const from = Date.parse(since);
  const keys = new Set<string>();
  const texts = new Set<string>();
  const out: string[] = [];
  const dated = records.map((r) => ({ r, t: Date.parse(String(r.postedAt)) })).filter(({ t }) => t >= from);
  for (const { r, t } of dated.sort((a, b) => a.t - b.t)) {
    const text = String(r.caption ?? "").trim();
    const seen = keys.has(r.key) || (text !== "" && texts.has(text));
    keys.add(r.key);
    texts.add(text);
    if (!seen) out.push(new Date(t).toISOString());
  }
  return out;
}

/** since(ISO)부터 채널에서 한 일의 시각 */
export async function channelWorkTimes(since: string): Promise<string[]> {
  // 기록은 일한 뒤에 올라오므로 since보다 먼저 올린 파일은 열지 않는다. 보낸 쪽 시계가 앞선 경우만 하루 여유를 둔다
  const uploadedFrom = Date.parse(since) - 86400_000;
  // allChannels에는 작업 기록 채널이 없어서 짝 채널 이름에서 만든다 (lib/channels.ts)
  const slugs = allChannels()
    .map((c) => worklogSlug(c.slug))
    .filter((s) => !s.startsWith("test-") && channelOf(s));
  const records = await Promise.all(
    slugs.map(async (slug) => {
      const urls: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix: `channels/${slug}/posts/`, cursor, limit: 1000 });
        for (const b of page.blobs) if (b.pathname.endsWith(".json") && b.uploadedAt.getTime() >= uploadedFrom) urls.push(b.url);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return Promise.all(urls.map((url) => readBlobJson<WorkRecord>(url)));
    }),
  );
  return workTimes(records.flat().filter((r): r is WorkRecord => typeof r?.key === "string"), since);
}

const kstStart = (date: string) => `${date}T00:00:00+09:00`;

/**
 * 오래된 기록은 바뀔 일이 드물어 하루에 한 번만 읽는다 — 3개월치를 5분마다 다시 읽으면 저장소 읽기 비용이 든다.
 * 열쇠가 날짜라 자정이 지나면 새로 읽는다
 */
const readOlder = unstable_cache(
  async (from: string, until: string): Promise<CommitHours> => {
    const end = Date.parse(kstStart(until));
    return hoursByDate((await channelWorkTimes(kstStart(from))).filter((t) => Date.parse(t) < end));
  },
  ["channel-work-older"],
  { revalidate: 86_400 },
);

/** 홈이 보여 주는 가장 긴 기간의 날짜별 시간대 작업 기록 수. 최근 7일만 부를 때마다 새로 센다 */
export async function channelWorkHours(): Promise<CommitHours> {
  const today = todayKst();
  const week = addDays(today, 1 - HEATMAP_DAYS);
  const [older, recent] = await Promise.all([readOlder(addDays(today, 1 - Math.max(...HOME_PERIODS)), week), channelWorkTimes(kstStart(week))]);
  return { ...older, ...hoursByDate(recent) };
}
