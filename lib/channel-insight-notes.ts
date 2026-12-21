/**
 * 성과 탭의 읽을거리 — 그래프에 그린 값에서 잘된 게시물·약한 게시물·달라진 흐름을 찾아 문장으로 쓴다 (12/16).
 * 모델을 부르지 않고 규칙으로 쓴다(밤 실행 비용이 들지 않는다). 판정 기준은 채널로그 반응 판정과 같다 —
 * 이 채널 릴스의 중앙값과 비교하고, 10% 넘게 차이 날 때만 다르다고 말한다 (lib/channel-insights.ts `VERDICT_BAND`).
 * 문장 속 "#번호"는 화면이 게시물을 여는 단추로 바꾼다.
 *
 * 짧은 기간·적은 편수로 단정하지 않는다 (12/16). 게시물 반응은 몇 편이 크게 튀는 꼬리가 긴 분포라 한 편의 값이
 * 다음 편에서 평균 쪽으로 돌아오기 쉽고, 3편 대 3편은 순위 검정(Mann-Whitney)으로 완전히 갈려도 양쪽 p가 0.10이라
 * 차이라고 말할 수 없다. 그래서 묶음끼리 비교하는 문장(달라진 것)은 묶음마다 4편 이상일 때만 쓰고, 릴스가 10편이 안 되면
 * 몇 편·언제 올린 값인지와 달라질 수 있다는 말을 같이 둔다(`basis`). 기준과 출처는 .claude/skills/channel-plan/SKILL.md "기준".
 */
import { VERDICT_BAND, type InsightPostView, type InsightsView } from "./channel-insights";
import { fixJosa } from "./remark-post-refs";

export type InsightNoteKind = "good" | "weak" | "trend" | "try";

export interface InsightNote {
  kind: InsightNoteKind;
  ko: string;
  en: string;
}

export interface InsightNotes {
  notes: InsightNote[];
  /** 올린 지 사흘이 안 돼 값이 아직 바뀌는 게시물 번호 */
  young: number[];
  /** 릴스가 TENTATIVE_UNDER편이 안 될 때 — 문장 아래 "몇 편·언제 올린 값인지" 줄 */
  basis?: { ko: string; en: string };
}

/** 비율 값이 흔들리지 않을 만큼 재생된 릴스만 본다 — 1,000 재생당 칸이 100 미만을 비우는 것과 같은 기준 */
const MIN_PLAYS = 100;
/** 이만큼 길면 "다른 릴스보다 길다"고 따로 말한다 */
const STANDOUT = 1.5;
const YOUNG_DAYS = 3;
/** 묶음끼리 비교할 때 묶음마다 이만큼 — 4편 대 4편부터 순위 검정의 양쪽 p가 0.05 아래로 내려갈 수 있다 */
const MIN_GROUP = 4;
/** 이보다 적으면 문장이 몇 편의 값인지 밝힌다 — 채널로그 반응 판정이 비교하는 최근 같은 형식 편수와 같다 */
const TENTATIVE_UNDER = 10;
const mdKST = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

const median = (xs: number[]) => {
  const a = [...xs].sort((m, n) => m - n);
  const h = Math.floor(a.length / 2);
  return Math.round((a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2) * 10) / 10;
};
const r1 = (v: number) => Math.round(v * 10) / 10;
const nums = (ps: InsightPostView[]) => [...ps].sort((a, b) => a.n - b.n).map((p) => `#${p.n}`);
const join = (ps: InsightPostView[]) => nums(ps).join("·");
const joinEn = (ps: InsightPostView[]) => {
  const n = nums(ps);
  return n.length < 3 ? n.join(" and ") : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;
};
/** 값 범위 — 하나면 그 값, 여럿이면 "11.2–12.5" */
const span = (xs: number[]) => {
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  return lo === hi ? `${lo}` : `${lo}–${hi}`;
};
const saves1k = (p: InsightPostView) => (p.latest.saved !== undefined && p.latest.views ? r1((p.latest.saved / p.latest.views) * 1000) : undefined);

export function insightNotes(view: InsightsView, now = Date.now()): InsightNotes {
  const yt = view.platform === "youtube";
  const reel = yt ? ["쇼츠", "Shorts"] : ["릴스", "reels"];
  const skipKo = yt ? "보지 않고 넘긴 비율" : "3초 안에 넘긴 비율";
  const skipEn = yt ? "swiped away" : "skipped within 3 seconds";
  const reels = view.posts.filter(
    (p) => p.type === "reel" && p.latest.skipRate !== undefined && p.latest.avgWatch !== undefined && (p.latest.views ?? 0) >= MIN_PLAYS,
  );
  if (reels.length < 3) return { notes: [], young: [] };
  const watch = (p: InsightPostView) => p.latest.avgWatch as number;
  const skip = (p: InsightPostView) => p.latest.skipRate as number;
  const mw = median(reels.map(watch));
  const ms = median(reels.map(skip));
  const notes: InsightNote[] = [];

  // 잘된 것 — 평균 시청이 중앙값의 1.5배 넘는 릴스. 없으면 가장 오래 본 한 편
  const strong = reels.filter((p) => watch(p) >= mw * STANDOUT);
  const rest = reels.filter((p) => !strong.includes(p));
  if (strong.length && rest.length) {
    const ratio = Math.min(...strong.map(watch)) / Math.max(...rest.map(watch));
    const times = ratio >= 2 ? ["2배 넘게 ", "more than twice as long as"] : ["", "longer than"];
    let ko = `${join(strong)}은 평균 시청이 ${span(strong.map(watch))}초로, 다른 ${reel[0]}(${span(rest.map(watch))}초)보다 ${times[0]}깁니다.`;
    let en = `${joinEn(strong)} held viewers for ${span(strong.map(watch))}s on average, ${times[1]} the other ${reel[1]} (${span(rest.map(watch))}s).`;
    // 저장(유튜브는 저장 값이 없다)도 같은 릴스가 가장 많으면 덧붙인다
    if (!yt) {
      const top = [...reels].filter((p) => saves1k(p) !== undefined).sort((a, b) => (saves1k(b) ?? 0) - (saves1k(a) ?? 0));
      const topSet = top.slice(0, strong.length);
      if (topSet.length === strong.length && topSet.every((p) => strong.includes(p)) && (saves1k(topSet[0]) ?? 0) > 0) {
        const vals = [...strong].sort((a, b) => a.n - b.n).map((p) => saves1k(p));
        ko = ko.replace(/깁니다\.$/, `길고, 1,000 재생당 저장 횟수도 ${vals.join(", ")}번으로 가장 많습니다.`);
        en = en.replace(/\.$/, `, and saved the most per 1,000 plays (${vals.join(", ")}).`);
      }
    }
    notes.push({ kind: "good", ko, en });
  } else {
    const best = [...reels].sort((a, b) => watch(b) - watch(a))[0];
    if (watch(best) > mw * (1 + VERDICT_BAND))
      notes.push({
        kind: "good",
        ko: `평균 시청은 #${best.n}이 ${watch(best)}초로 가장 깁니다(${reel[0]} 중앙값 ${mw}초).`,
        en: `#${best.n} held viewers the longest, ${watch(best)}s on average (median ${mw}s).`,
      });
  }

  // 약한 것 — 넘긴 비율이 중앙값보다 높고 평균 시청도 중앙값보다 짧은 릴스 (산점도의 "둘 다 약함" 칸)
  const both = reels.filter((p) => skip(p) > ms && watch(p) < mw);
  if (both.length)
    notes.push({
      kind: "weak",
      ko: `${join(both)}은 ${skipKo}이 ${span(both.map(skip))}%로 높고, 평균 시청도 ${span(both.map(watch))}초로 짧습니다.`,
      en: `${joinEn(both)} had high skip rates (${span(both.map(skip))}% ${skipEn}) and short watch times (${span(both.map(watch))}s).`,
    });

  // 달라진 것 — 최근 4편과 그 전 4편의 평균 시청 중앙값을 비교한다 (묶음마다 MIN_GROUP편)
  const byTime = [...reels].sort((a, b) => a.postedAt.localeCompare(b.postedAt));
  const recent = byTime.slice(-MIN_GROUP);
  const before = byTime.slice(0, -MIN_GROUP).slice(-MIN_GROUP);
  if (before.length >= MIN_GROUP) {
    const rw = median(recent.map(watch));
    const bw = median(before.map(watch));
    const diff = (rw - bw) / bw;
    if (Math.abs(diff) > VERDICT_BAND)
      notes.push({
        kind: "trend",
        ko: `최근 ${reel[0]} ${MIN_GROUP}편(${join(recent)})의 평균 시청은 ${rw}초로, 그 전 ${MIN_GROUP}편(${bw}초)보다 ${diff < 0 ? "짧아졌습니다" : "길어졌습니다"}.`,
        en: `The latest ${MIN_GROUP} ${reel[1]} (${joinEn(recent)}) averaged ${rw}s of watch time, ${diff < 0 ? "down" : "up"} from ${bw}s for the ${MIN_GROUP} before.`,
      });
  }

  // 해 볼 것 — 최근 3편 중 둘 넘게 약한 칸이면, 그 칸에서 가장 잘된 릴스와 비교해 볼 곳을 짚는다
  const last3 = byTime.slice(-3);
  const recentBoth = last3.filter((p) => both.includes(p));
  const recentBody = last3.filter((p) => skip(p) <= ms && watch(p) < mw);
  if (recentBoth.length >= 2) {
    const ref = [...reels].sort((a, b) => skip(a) - skip(b))[0];
    notes.push({
      kind: "try",
      ko: `${skipKo}이 가장 낮은 #${ref.n}(${skip(ref)}%)과 ${join(recentBoth)}의 첫 장면을 비교해 보세요.`,
      en: `Compare the opening of ${joinEn(recentBoth)} with #${ref.n}, which had the lowest skip rate (${skip(ref)}%).`,
    });
  } else if (recentBody.length >= 2) {
    const ref = [...reels].sort((a, b) => watch(b) - watch(a))[0];
    notes.push({
      kind: "try",
      ko: `가장 오래 본 #${ref.n}(${watch(ref)}초)과 ${join(recentBody)}의 중간 전개를 비교해 보세요.`,
      en: `Compare the middle of ${joinEn(recentBody)} with #${ref.n}, which held viewers the longest (${watch(ref)}s).`,
    });
  }

  // "#2은"처럼 번호 뒤 조사가 어긋나지 않게 번호의 끝소리에 맞춘다 (괄호를 건너뛴다)
  for (const x of notes) x.ko = x.ko.replace(/#(\d+)((?:\([^)]*\))?)(은|는|이|가|과|와)/g, (_, n, paren, j) => `#${n}${paren}${fixJosa(j, Number(n))}`);

  // 올린 지 사흘이 안 된 게시물은 값이 아직 바뀐다 — 문장에 나온 것만 알린다
  const named = new Set(notes.flatMap((x) => [...x.ko.matchAll(/#(\d+)/g)].map((m) => Number(m[1]))));
  const young = reels
    .filter((p) => named.has(p.n) && now - Date.parse(p.postedAt) < YOUNG_DAYS * 86400_000)
    .map((p) => p.n)
    .sort((a, b) => a - b);
  const basis =
    notes.length && reels.length < TENTATIVE_UNDER
      ? {
          ko: `${reel[0]} ${reels.length}편(${mdKST(byTime[0].postedAt)}–${mdKST(byTime.at(-1)!.postedAt)} 올림)의 값입니다. 편수가 적어 다음 게시물이 올라오면 달라질 수 있습니다.`,
          en: `Based on ${reels.length} ${reel[1]} posted ${mdKST(byTime[0].postedAt)}–${mdKST(byTime.at(-1)!.postedAt)}. With this few, the picture may change as new posts come in.`,
        }
      : undefined;
  return { notes, young, basis };
}
