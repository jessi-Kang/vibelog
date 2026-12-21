/**
 * 성과 탭 "올린 주별로 보기" (12/16) — 게시물을 올린 주(월요일 시작, KST)로 묶고, 올린 뒤 같은 날째의 누적 재생을 비교한다.
 * 계정을 연 첫 며칠에 올린 릴스는 팔로워가 거의 없어도 재생이 크게 나왔다. 최근 값끼리만 비교하면 올린 때가 다른
 * 게시물이 같은 줄에 서서, 나중 게시물이 약해 보이는 이유가 내용인지 올린 때인지 구분할 수 없었다.
 * 값은 밤마다 읽어 쌓은 누적값(series)만 쓴다. 그날째 값이 없으면 칸을 비운다 — 앞뒤 날에서 짐작해 채우지 않는다.
 * 순수 함수만 둔다 (화면·밤 실행의 "다음에 할 것" 재료가 같이 쓴다).
 */
import type { InsightPostView, InsightsView } from "./channel-insights";

/** 비교하는 날째 — 올린 날이 0일째 */
export const COHORT_AGES = [0, 1, 3, 7] as const;

export type CohortCell = { kind: "value"; v: number; hours?: number } | { kind: "later" } | { kind: "missed" };

export interface CohortRow {
  post: InsightPostView;
  /** 올린 주의 월요일 (YYYY-MM-DD, KST) */
  week: string;
  /** 올리기 전날까지 마지막으로 읽은 팔로워 수 — 기록을 시작하기 전에 올린 게시물은 없음 */
  followersAt?: number;
  /** COHORT_AGES 순서 */
  cells: CohortCell[];
}

export interface Cohort {
  week: string;
  rows: CohortRow[];
  /** 그날째 값이 있는 게시물의 중앙값 — 값이 있는 게시물이 없으면 없음 */
  medians: (number | undefined)[];
  /** 중앙값에 든 게시물 수 */
  counts: number[];
  followers?: [number, number];
}

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

export function weekOf(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // 월요일 0
  return new Date(t - dow * 86400_000).toISOString().slice(0, 10);
}

export const median = (xs: number[]): number | undefined => {
  if (!xs.length) return undefined;
  const a = [...xs].sort((m, n) => m - n);
  const h = Math.floor(a.length / 2);
  return a.length % 2 ? a[h] : Math.round((a[h - 1] + a[h]) / 2);
};

/** 올리기 전날까지 읽은 팔로워 중 마지막 값. 그런 날이 없고 올린 날 값만 있으면 그 값 */
export function followersAt(days: InsightsView["days"], postedAt: string): number | undefined {
  const d = kstDay(postedAt);
  let before: number | undefined;
  let same: number | undefined;
  for (const x of days) {
    if (x.followers === undefined) continue;
    if (x.date < d) before = x.followers;
    else if (x.date === d) same = x.followers;
  }
  return before ?? same;
}

/** 릴스(유튜브는 영상)만 묶는다 — 사진은 재생 대신 조회라 한 줄에 두면 중앙값이 흔들린다 */
export function buildCohorts(data: Pick<InsightsView, "posts" | "days">): Cohort[] {
  const rows: CohortRow[] = data.posts
    .filter((p) => p.type === "reel")
    .map((p) => {
      const maxAge = Math.max(-1, ...p.series.map((s) => s.age));
      const cells = COHORT_AGES.map((a): CohortCell => {
        const s = p.series.find((x) => x.age === a && x.views !== undefined);
        if (s?.views !== undefined) return { kind: "value", v: s.views, ...(s.hours !== undefined ? { hours: s.hours } : {}) };
        // 마지막으로 읽은 날째보다 뒤면 아직 오지 않은 날, 앞이면 기록을 시작하기 전이라 못 읽은 날
        return a > maxAge ? { kind: "later" } : { kind: "missed" };
      });
      const f = followersAt(data.days, p.postedAt);
      return { post: p, week: weekOf(kstDay(p.postedAt)), ...(f !== undefined ? { followersAt: f } : {}), cells };
    });
  const weeks = [...new Set(rows.map((r) => r.week))].sort().reverse();
  return weeks.map((week) => {
    const rs = rows.filter((r) => r.week === week).sort((a, b) => b.post.n - a.post.n);
    const vals = COHORT_AGES.map((_, i) => rs.flatMap((r) => (r.cells[i].kind === "value" ? [(r.cells[i] as { v: number }).v] : [])));
    const fs = rs.flatMap((r) => (r.followersAt !== undefined ? [r.followersAt] : []));
    return {
      week,
      rows: rs,
      medians: vals.map(median),
      counts: vals.map((v) => v.length),
      ...(fs.length ? { followers: [Math.min(...fs), Math.max(...fs)] as [number, number] } : {}),
    };
  });
}

/** "다음에 할 것"을 쓰는 세션에 넘기는 꼴 (scripts/channel-plan-input.ts) — 화면 표와 같은 값 */
export function cohortSummary(cohorts: Cohort[]) {
  const ages = COHORT_AGES.map((a) => `day${a}`);
  return cohorts.map((c) => ({
    week: c.week,
    reels: c.rows.length,
    median: Object.fromEntries(ages.map((k, i) => [k, c.medians[i] === undefined ? null : { value: c.medians[i], posts: c.counts[i] }])),
    followersAtPosting: c.followers ?? null,
    posts: c.rows.map((r) => ({
      n: r.post.n,
      followersAtPosting: r.followersAt ?? null,
      ...Object.fromEntries(ages.map((k, i) => [k, r.cells[i].kind === "value" ? r.cells[i] : r.cells[i].kind])),
    })),
  }));
}
