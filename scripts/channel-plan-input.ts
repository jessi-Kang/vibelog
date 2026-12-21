/**
 * "다음에 할 것"을 쓰는 세션이 읽는 재료 (12/16) — 채널 성과 탭과 같은 값(lib/channel-insights.ts)과 규칙 문장
 * (lib/channel-insight-notes.ts)을 게시물 캡션과 함께 한 번에 찍는다. 저장·발행하지 않고 모델을 부르지 않는다.
 * 쓰는 법: npx tsx scripts/channel-plan-input.ts <채널>   (절차는 .claude/skills/channel-plan/SKILL.md)
 */
import { getDevlogs } from "../lib/content";
import { readChannelInsights, readChannelPlan } from "../lib/channel-insights-file";
import { buildInsightsView } from "../lib/channel-insights";
import { insightNotes } from "../lib/channel-insight-notes";
import { buildCohorts, cohortSummary } from "../lib/channel-cohort";

const slug = process.argv[2];
if (!slug) {
  console.error("채널 이름을 적어 주세요: npx tsx scripts/channel-plan-input.ts jessi-studynote");
  process.exit(1);
}
const store = readChannelInsights(slug);
if (!store) {
  console.error(`${slug}: 성과 파일이 없습니다`);
  process.exit(1);
}
const posts = getDevlogs(slug, { all: true }).flatMap((d) => d.channel?.posts ?? []);
const view = buildInsightsView(store, posts);
if (!view) {
  console.error(`${slug}: 성과와 이어진 게시물이 없습니다`);
  process.exit(1);
}
const days = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 86400_000);
console.log(
  JSON.stringify(
    {
      channel: slug,
      platform: view.platform,
      readAt: store.updatedAt,
      followers: view.followers,
      week: view.week,
      prevWeek: view.prevWeek,
      posts: view.posts.map((p) => ({ n: p.n, type: p.type, postedAt: p.postedAt, daysSincePost: days(p.postedAt), caption: p.caption, latest: p.latest, reach7: p.reach7 })),
      // 올린 주별 릴스 누적 재생 — 성과 탭 "올린 주별" 표와 같다. 올린 때가 다른 게시물을 같은 날째끼리 비교할 때 쓴다
      // (later: 아직 그날째가 안 됨, missed: 기록을 시작하기 전). 셀 hours는 올린 뒤 몇 시간째에 읽었나(12/16부터)
      cohorts: cohortSummary(buildCohorts(view)),
      ruleNotes: insightNotes(view).notes.map((x) => ({ kind: x.kind, ko: x.ko })),
      lastPlan: readChannelPlan(slug),
    },
    null,
    1,
  ),
);
