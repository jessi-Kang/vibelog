/**
 * 시간별 커밋 격자의 셈 — 잔디(그림)와 통계 줄(숫자)이 같은 계산을 쓴다.
 *
 * 둘이 각자 세던 시절엔 같은 화면에서 다른 말을 했다. 그래서 셈은
 * 여기 순수 함수 하나로 모으고, 재료는 home-stats가 한 번만 받아 온다.
 */

/** 방문할 때마다 새로 세는 기간 — 그보다 앞은 밤에 저장한 값과 하루에 한 번 읽은 값을 쓴다 */
export const HEATMAP_DAYS = 7;

/** 날짜(KST) → 0~23시 커밋 수 */
export type CommitHours = Record<string, number[]>;

/** /api/commits 응답 — 서버가 센 실시간 값 (화면과 격자가 같이 쓴다) */
export interface LiveCounts {
  /** 센 기준 날짜(KST) — 방문자 자정을 넘겼는지 가린다 */
  date: string;
  today: number;
  week: number;
  /** 오늘 0~23시 커밋 수 */
  row: number[];
}

export interface HourCell {
  /** 줄의 첫 날짜 */
  date: string;
  /** 이 칸이 묶은 날짜들 — 7일이면 하루 */
  dates: string[];
  hour: number;
  count: number;
}

/** 홈 통계와 잔디의 기간 — 3개월은 13주(91일)라 요일마다 같은 수의 날이 든다 */
export const HOME_PERIODS = [7, 30, 91] as const;
export type HomePeriod = (typeof HOME_PERIODS)[number];

/** 파이프라인(run.ts todayKST)과 같은 식 — 시계만 방문자 것 */
export function todayKst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 최근 7일(오늘 포함, KST) 안에 활동이 있었나 — 프로젝트 카드 접기가 쓴다. 상태값(building·preview…)으로
 * 구분하던 때는 매일 커밋하는 preview가 "쉬는 프로젝트"로 접혔다 (10/10).
 */
export function activeThisWeek(lastActivity: string, today: string): boolean {
  return lastActivity.slice(0, 10) >= addDays(today, -6);
}

/**
 * 홈·목록의 프로젝트·채널·실험실 칸을 활발한 것(카드)과 쉬는 것(접힌 목록)으로 구분한다 — 세 칸이 같은 기준을
 * 쓴다 (12/12): 최근 7일 활동이 없으면 쉬는 것, 하나라도 있으면 접는다. 예전에는 5개 이상일 때만 접어서
 * 개수가 적은 채널·실험실 칸에서는 쉬는 것도 카드로 서 있었다. dateOf가 빈 값(활동 기록 없음)이면 쉬는 것
 */
export function splitResting<T>(items: T[], dateOf: (x: T) => string, today: string): { shown: T[]; rest: T[]; collapse: boolean } {
  const active = items.filter((x) => activeThisWeek(dateOf(x), today));
  const rest = items.filter((x) => !activeThisWeek(dateOf(x), today));
  const collapse = rest.length > 0;
  return { shown: collapse ? active : items, rest, collapse };
}

/**
 * 카드가 홀수면 한 줄을 다 쓰는 첫 카드(12/28) — 마지막 칸이 비지 않게 가장 최근에 작업한 것을 맨 앞으로 옮긴다.
 * 순서는 날짜만 봐서 같은 날이면 앞뒤가 정해지지 않는다. 그래서 작업 시각
 * (workedAt)을 따로 본다. 시각이 없으면 원래 첫 카드를 그대로 쓴다. 짝수면 순서를 바꾸지 않는다
 */
export function leadFirst<T>(items: T[], workedAt: (x: T) => string | undefined = () => undefined): T[] {
  if (items.length % 2 === 0) return items;
  let lead = 0;
  items.forEach((x, i) => {
    if ((workedAt(x) ?? "") > (workedAt(items[lead]) ?? "")) lead = i;
  });
  return lead === 0 ? items : [items[lead], ...items.filter((_, i) => i !== lead)];
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO 시각들 → 0~23시(KST) 개수 */
export function hourHistogram(times: string[]): number[] {
  const row = new Array<number>(24).fill(0);
  for (const iso of times) {
    const t = new Date(iso);
    if (Number.isNaN(t.getTime())) continue;
    row[new Date(t.getTime() + 9 * 3600 * 1000).getUTCHours()] += 1;
  }
  return row;
}

/** 월요일이 0 */
export const weekdayOf = (date: string): number => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * 잔디의 줄마다 묶을 날짜 — 7일은 하루씩, 30일과 3개월은 요일마다 합친다(월–일).
 * 날짜 순서로 여러 날씩 묶는 안은 쉰 기간이 빈 줄로 나오고 기간마다 칸 높이가 달라져 쓰지 않았다
 */
export function periodRows(today: string, period: HomePeriod): string[][] {
  const days = Array.from({ length: period }, (_, i) => addDays(today, i - period + 1));
  if (period === 7) return days.map((d) => [d]);
  return Array.from({ length: 7 }, (_, w) => days.filter((d) => weekdayOf(d) === w));
}

/** ISO 시각들 → 날짜(KST)별 0~23시 개수 */
export function hoursByDate(times: string[]): CommitHours {
  const out: CommitHours = {};
  for (const iso of times) {
    const t = new Date(new Date(iso).getTime() + 9 * 3600_000);
    if (Number.isNaN(t.getTime())) continue;
    (out[t.toISOString().slice(0, 10)] ??= new Array<number>(24).fill(0))[t.getUTCHours()] += 1;
  }
  return out;
}

/**
 * 고른 기간의 격자. 오늘만 실시간 값이 이긴다 — 저장값은 밤에 정산된 것이라 낮엔 옛것이다.
 */
export function hourRows(hours: CommitHours, today: string, liveToday: number[] | null, groups: string[][]): HourCell[][] {
  const day = (d: string) => (d === today ? liveToday : null) ?? hours[d] ?? [];
  return groups.map((dates) =>
    Array.from({ length: 24 }, (_, hour) => ({ date: dates[0], dates, hour, count: dates.reduce((n, d) => n + (day(d)[hour] ?? 0), 0) })),
  );
}

/** 잔디에 더하는 기록 하나 — 메모, 글 */
export interface PostMark {
  /** 남긴 시각 (ISO) */
  at: string;
}

/** 기록 → "날짜(KST)|시" 칸별 목록. 잔디가 칸 색(커밋과의 합)에 쓴다 */
export function postCells(posts: PostMark[]): Map<string, PostMark[]> {
  const out = new Map<string, PostMark[]>();
  for (const p of posts) {
    const t = new Date(new Date(p.at).getTime() + 9 * 3600_000);
    if (Number.isNaN(t.getTime())) continue;
    const key = `${t.toISOString().slice(0, 10)}|${t.getUTCHours()}`;
    out.set(key, [...(out.get(key) ?? []), p]);
  }
  return out;
}
