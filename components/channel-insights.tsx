"use client";
/**
 * 채널 페이지 "성과" 탭 — 밤 실행이 쌓은 인스타 성과 값(lib/channel-insights.ts)을 숫자 칸·그래프·게시물별 표로 그린다.
 * 시안은 /channel-log/insights-mock의 insights.html(확정)과 charts.html(값이 쌓이면 섞는 그래프 4종, 12/12).
 *
 * 그래프는 칸의 실제 폭을 재서 그 폭의 viewBox로 그린다 — 고정 viewBox를 늘리면 글자까지 같이 커지고 줄어든다.
 * 값이 모자란 그래프는 그리지 않는다(지어낸 값·빈 축을 두지 않는다): 누적 재생 선은 같은 게시물을 이틀 넘게 읽은 뒤,
 * 산점도는 릴스 5개부터, 요일·시간 칸은 7일 값이 있는 게시물 20개부터, 팔로워 선은 7일 치부터.
 * 식별색은 최근 게시물 4개에만 주고(--color-post-1..4), 그보다 오래된 게시물은 회색이다 — 색을 돌려 쓰지 않는다.
 */
import { fitBubble, onFontsLoaded } from "@/lib/fit-bubble";
import { captionTitle } from "@/lib/caption-title";
import { PhraseText } from "./phrase-text";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useDismiss } from "@/components/use-dismiss";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useLang } from "./lang";
import { track } from "@/lib/track";
import { fmtNum } from "@/lib/format";
import { ctrOf, type ChannelSearch, type SearchDay, type SearchSums } from "@/lib/channel-search";
import { INSIGHT_PERIODS, multiKind, type InsightPeriod, type InsightPlatform, type InsightPostView, type InsightsView, type PostSnap } from "@/lib/channel-insights";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { shareCpostPath } from "./share";
import { POST_COVER, PlayMark, StackMark, postMedia, postMediaLabel } from "./channel-posts-grid";
import { useLiveHidden } from "./live-hidden";
import { LiveNow } from "./channel-live-now";
import type { ChannelPostRef } from "@/lib/content";
import { usePrivate } from "./private-data";
import { InfoNote, SEG_WRAP, SMALL_BTN, SubBar, segBtn } from "./ui";
import { HighlightText } from "@/components/highlight-text";
import { HIGHLIGHT_RE } from "@/lib/term-marker";
import { insightNotes, type InsightNote, type InsightNoteKind } from "@/lib/channel-insight-notes";
import { fixJosa } from "@/lib/remark-post-refs";
import { COHORT_AGES, buildCohorts, type Cohort } from "@/lib/channel-cohort";

const POST_COLOR = ["var(--color-line-strong)", "var(--color-post-1)", "var(--color-post-2)", "var(--color-post-3)", "var(--color-post-4)"];
const colorOf = (p: InsightPostView) => POST_COLOR[p.color ?? 0];
const GRID = "var(--color-line)";
const AXIS = "var(--color-line-strong)";
const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000);
const kstDay = (iso: string) => kst(iso).toISOString().slice(0, 10);
// 화면 글자·말풍선의 날짜는 연도까지 쓴다(2026-12-14, 사이트 날짜 표기와 같다). 그래프 축 눈금만 좁아서 월.일로 줄인다 — 위 제목·기준일이 연도를 말한다 (12/14)
const md = (day: string) => day;
const tick = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}`;
const per1k = (v: number | undefined, views: number | undefined) =>
  v === undefined || !views || views < 100 ? undefined : Math.round((v / views) * 10000) / 10;
const mean = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
const compact = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n));

// ---- 플랫폼마다 다른 값 이름 (12/15 유튜브) ----
//
// 인스타와 유튜브는 같은 화면 짜임에 값 이름만 다르다 — 유튜브에는 도달·저장이 없어 조회·참여 조회·구독으로 바꿔 부르고,
// 쇼츠의 "넘긴 비율"은 3초 기준이 아니라 조회 중 참여 조회가 되지 못한 몫이다(scripts/channel-insights-youtube.ts).
type Pair = readonly [string, string];
interface Terms {
  yt: boolean;
  reel: Pair;
  post: Pair;
  plays: Pair;
  reach: Pair;
  /** 날짜별 막대의 값 이름 */
  dayValue: Pair;
  dayTitle: Pair;
  dayFollowTitle: Pair;
  skip: Pair;
  skipAxis: Pair;
  /** 저장 칸 — 유튜브는 구독 */
  keep: Pair;
  keepOf: (s: PostSnap) => number | undefined;
  followers: Pair;
  reach7: Pair;
  less: Pair;
  more: Pair;
}
const IG: Terms = {
  yt: false,
  reel: ["릴스", "Reel"],
  post: ["사진", "Photo"],
  plays: ["재생", "Plays"],
  reach: ["도달", "Reach"],
  dayValue: ["도달한 계정", "accounts reached"],
  dayTitle: ["날짜별 도달한 계정과 게시", "Accounts reached by day, and posts"],
  dayFollowTitle: ["날짜별 도달한 계정과 팔로워", "Accounts reached and followers by day"],
  skip: ["3초 이탈", "3s skip"],
  skipAxis: ["3초 안에 넘긴 비율(%) · 낮을수록 좋음", "Skipped within 3 seconds (%) · lower is better"],
  keep: ["저장", "Saves"],
  keepOf: (s) => s.saved,
  followers: ["팔로워", "Followers"],
  reach7: ["7일 도달", "7-day reach"],
  less: ["적게 감", "less reach"],
  more: ["멀리 감", "more reach"],
};
const YT: Terms = {
  yt: true,
  reel: ["쇼츠", "Short"],
  post: ["영상", "Video"],
  plays: ["조회", "Views"],
  reach: ["참여 조회", "Engaged"],
  dayValue: ["조회", "views"],
  dayTitle: ["날짜별 조회와 게시", "Views by day, and posts"],
  dayFollowTitle: ["날짜별 조회와 구독자", "Views and subscribers by day"],
  skip: ["넘긴 비율", "Swiped"],
  skipAxis: ["보지 않고 넘긴 비율(%) · 낮을수록 좋음", "Swiped away (%) · lower is better"],
  keep: ["구독", "Subs"],
  keepOf: (s) => s.follows,
  followers: ["구독자", "Subscribers"],
  reach7: ["7일 조회", "7-day views"],
  less: ["적게 봄", "fewer views"],
  more: ["많이 봄", "more views"],
};
const TermsCtx = createContext<Terms>(IG);
const useTerms = () => useContext(TermsCtx);
const tw = (pair: Pair, en: boolean) => pair[en ? 1 : 0];

/** 축 끝값 — 1·1.5·2·2.5·3·4·5·6·8·10 단위로 올린다 */
function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * p >= v) ?? 10;
  return m * p;
}

/** 아래 끝이 바닥에 붙고 위 끝만 둥근 막대 (반지름 4) */
const colPath = (x: number, base: number, w: number, top: number) => {
  const h = base - top;
  return h > 4 ? `M${x},${base} V${top + 4} q0,-4 4,-4 h${w - 8} q4,0 4,4 V${base} Z` : `M${x},${base} V${top} h${w} V${base} Z`;
};
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** 폭을 재고 나서 그린다. 재기 전(서버 렌더, 숨은 탭)에는 높이만 잡아 둔다 */
function Measured({ minH, children }: { minH: number; children: (w: number) => ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div ref={ref} className="min-w-0" style={{ minHeight: w ? undefined : minH }}>
      {w > 0 && children(w)}
    </div>
  );
}

function Svg({ w, h, label, children }: { w: number; h: number; label: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={label} className="block h-auto w-full overflow-visible font-sans text-xs">
      {children}
    </svg>
  );
}

/** 그래프 글자 — 숫자는 고정폭. className에 fill-을 주면 기본 글자색 대신 그 색 */
const Txt = ({ num, className = "", ...p }: React.SVGProps<SVGTextElement> & { num?: boolean }) => (
  <text {...p} className={`${num ? "font-mono" : ""} ${className.includes("fill-") ? "" : num ? "fill-ink-soft" : "fill-muted"} ${className}`} fontSize={p.fontSize ?? 12} />
);

/**
 * 성과 탭의 묶음(게시물·릴스 시청·계정·구글 검색) — 묶음 하나를 테두리 판 하나에 담고 안의 그래프·표는 구분선으로 나눈다 (12/16 시안 B안).
 * 판 9개를 같은 간격으로 늘어놓던 때는 어느 판끼리 같은 이야기인지 읽히지 않고 다닥다닥 붙어 보였다.
 */
const GroupCtx = createContext(false);
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <GroupCtx.Provider value={true}>
      <section className="flex min-w-0 flex-col rounded-lg border border-line bg-panel">
        <h2 className="m-0 border-b border-line px-3 py-3 text-base font-medium text-ink sm:px-[18px]">{label}</h2>
        <div className="flex flex-col divide-y divide-line">{children}</div>
      </section>
    </GroupCtx.Provider>
  );
}

/**
 * edged — 안의 마지막 덩어리(표 밑줄·테두리 상자·숫자 칸 줄)가 이미 선으로 끝나는 판. 데이터와 안내 문구 사이에는 선을 하나만 둔다:
 * 데이터가 선으로 끝나면 안내 문구는 선 없이 간격으로만 떼고, 아니면 안내 문구 위에 선을 긋는다 (12/19 — 검색어 표 밑줄 아래에 안내 문구 선이 또 그어져 선이 두 줄로 보였다)
 */
function Panel({ title, tag, note, edged = false, children }: { title: ReactNode; tag?: ReactNode; note?: ReactNode; edged?: boolean; children?: ReactNode }) {
  const inGroup = useContext(GroupCtx);
  return (
    <section className={inGroup ? "flex min-w-0 flex-col gap-3 px-3 py-5 sm:px-[18px] sm:py-6" : "flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-panel p-3 sm:p-[18px]"}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className={`m-0 font-medium text-ink ${inGroup ? "text-sm" : "text-base"}`}>{title}</h2>
        {tag && <span className="ink-center inline-flex h-[21px] items-center whitespace-nowrap rounded-full border border-line-strong px-2 text-2xs text-muted [--ink-en:1.5px]">{tag}</span>}
      </div>
      {children}
      {note && <InfoNote divided={!edged} className={edged ? "mt-1" : ""}>{note}</InfoNote>}
    </section>
  );
}


// ---- 막대 ----

/** 그래프 글자 폭 — 막대와 겹치지 않는 자리를 고를 때 쓴다 (Txt 기본 12px). 캔버스가 없으면 글자 수로 어림한다 */
let measureCtx: CanvasRenderingContext2D | null | undefined;
function textW(text: string, size = 12): number {
  if (measureCtx === undefined) measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (measureCtx) {
    measureCtx.font = `${size}px ${getComputedStyle(document.body).fontFamily}`;
    return measureCtx.measureText(text).width;
  }
  return [...text].reduce((a, ch) => a + (/[가-힣]/.test(ch) ? size : size * 0.55), 0);
}

/** 날짜별 도달은 쌓인 날을 30일까지 그린다 — 7일만 그리던 때는 그 전 날이 쌓여 있어도 화면에서 볼 길이 없었다 (12/14) */
const REACH_DAYS = 30;

/**
 * 날짜별 도달(막대, 왼쪽 축)과 팔로워(선, 오른쪽 축)를 한 그래프에 그린다 (12/16 시안 C1). 팔로워를 따로 그리던 때는
 * 같은 날짜 축이 두 번 나왔다. 팔로워 축은 0부터 — 좁히면 몇 명 늘어난 것이 도달 막대만큼 커 보인다.
 * 게시한 날은 가로축의 민트 눈금과 날짜 아래 "N편"으로, 어떤 게시물인지는 그래프 아래 날짜별 번호 칩으로 읽는다.
 * 번호 점을 그래프 위에 쌓던 때는 게시물이 늘수록 탑이 자라 위쪽을 먹었고, 점이 막대·날짜와 떨어져 있었다 (12/16).
 */
function ReachColumns({ days, posts, en, onOpen }: { days: InsightsView["days"]; posts: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void }) {
  const t = useTerms();
  const all = days.filter((d) => d.reach !== undefined);
  // 올린 순서대로
  const byDay = new Map<string, InsightPostView[]>();
  for (const p of [...posts].sort((a, b) => a.n - b.n)) byDay.set(kstDay(p.postedAt), [...(byDay.get(kstDay(p.postedAt)) ?? []), p]);
  return (
    <Measured minH={250}>
      {(W) => {
        // 폰은 14일까지 — 30칸이면 날짜 아래 "N편"이 옆 칸과 붙는다
        const shown = all.slice(W < 400 ? -14 : -REACH_DAYS);
        const groups = shown.filter((d) => byDay.has(d.date)).map((d) => [d.date, byDay.get(d.date) ?? []] as const);
        const fIdx = shown.map((d, i) => [d, i] as const).filter(([d]) => d.followers !== undefined);
        const hasF = fIdx.length >= 2;
        const fmax = hasF ? Math.max(...fIdx.map(([d]) => d.followers ?? 0)) : 0;
        // 팔로워 100명부터 Meta가 나이·나라 값을 준다 — 그 선까지 보이게 120에서 자른다. 유튜브에는 이 문턱이 없다
        const threshold = hasF && fmax < 100 && !t.yt;
        const fTop = threshold ? 120 : niceMax(fmax * 1.1);
        const max = niceMax(Math.max(...shown.map((d) => d.reach ?? 0)));
        const L = 44;
        const R = hasF ? 34 : 10;
        let T = 14;
        const B = 46;
        const H = W < 400 ? 230 : 280;
        const bw = (W - L - R) / shown.length;
        const base = H - B;
        const y = (n: number) => T + (base - T) * (1 - n / max);
        const yF = (n: number) => T + (base - T) * (1 - n / fTop);
        const cxOf = (i: number) => L + bw * i + bw / 2;
        // 날짜는 칸이 좁으면 몇 칸 걸러 적되, 게시한 날은 늘 적고 그 옆 칸은 비운다
        const every = bw < 26 ? Math.ceil(26 / bw) : 1;
        const posted = shown.map((d) => byDay.has(d.date));
        const label = shown.map((_, i) => posted[i] || ((shown.length - 1 - i) % every === 0 && !posted.slice(Math.max(0, i - every + 1), i + every).some(Boolean)));
        const end = fIdx[fIdx.length - 1];
        // 100명 점선 이름표는 막대와 겹치지 않는 자리에 — 한 줄로 점선 위·아래를 오른쪽 끝부터 왼쪽으로 옮겨 가며 보고,
        // 폰처럼 막대 사이에 한 줄이 들 틈이 없으면 두 줄, 세 줄로 나눠 다시 본다
        const barW = Math.max(3, Math.min(36, bw - (bw < 20 ? 3 : 10)));
        const thLines = threshold ? (en ? [["100 · age & country data"], ["100", "age & country data"], ["100", "age & country", "data"]] : [["100명 · 나이·나라 값 제공"], ["100명", "나이·나라 값 제공"], ["100명", "나이·나라", "값 제공"]]) : [];
        let thY = threshold ? yF(100) : 0;
        const clear = (x0: number, w: number, top: number, bottom: number) =>
          x0 >= L &&
          shown.every((d, i) => {
            const bx = cxOf(i) - barW / 2;
            return bx + barW < x0 - 4 || bx > x0 + w + 4 || (d.reach ?? 0) <= 0 || y(d.reach ?? 0) > bottom + 6;
          }) &&
          // 팔로워 점과 마지막 값 글자도 피한다
          fIdx.every(([d, i]) => {
            const px = cxOf(i);
            const py = yF(d.followers ?? 0);
            // 점 둘레와 그 위 값 글자 자리
            return px + 8 < x0 || px - 8 > x0 + w || py + 6 < top || py - 24 > bottom;
          });
        const thPos = (() => {
          for (const lines of thLines) {
            const w = Math.max(...lines.map((ln) => textW(ln)));
            const h = lines.length * 15;
            for (const above of [true, false]) {
              const top = above ? thY - 6 - h : thY + 6;
              if (top < 0 || top + h > base) continue;
              // 오른쪽 끝에서 왼쪽으로 옮겨 가며 빈 자리를 찾는다
              for (let x0 = W - R - 4 - w; x0 >= L + 4; x0 -= 4) if (clear(x0, w, top, top + h)) return { x: x0, top, lines };
            }
          }
          return undefined;
        })();
        // 그래프 안에 빈 자리가 없으면(좁은 폰) 그래프 위에 한 줄을 더 두고 거기에 적는다
        const thAt =
          thPos ??
          (threshold
            ? (() => {
                T = 32;
                thY = yF(100);
                return { x: W - R - textW(thLines[0][0]), top: 2, lines: thLines[0] };
              })()
            : undefined);
        return (
          <div className="flex flex-col gap-3">
            <Svg
              w={W}
              h={H}
              label={`${tw(hasF ? t.dayFollowTitle : t.dayTitle, en)}: ${shown.map((d) => `${md(d.date)} ${d.reach}${d.followers !== undefined ? ` · ${tw(t.followers, en).toLowerCase()} ${d.followers}` : ""}`).join(", ")}`}
            >
              {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                <g key={f}>
                  <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke={GRID} />
                  <Txt num x={L - 8} y={y(max * f) + 4} textAnchor="end" className="fill-muted">
                    {fmtNum(Math.round(max * f))}
                  </Txt>
                  {hasF && f % 0.5 === 0 && (
                    <Txt num x={W - R + 6} y={yF(fTop * f) + 4} className="fill-accent">
                      {Math.round(fTop * f)}
                    </Txt>
                  )}
                </g>
              ))}
              {shown.map((d, i) => {
                const cx = cxOf(i);
                const w = Math.max(3, Math.min(36, bw - (bw < 20 ? 3 : 10)));
                const n = d.reach ?? 0;
                const ps = byDay.get(d.date) ?? [];
                return (
                  <g key={d.date}>
                    {/* 날짜마다 세로 가이드선 — 선 위 점이 어느 날 값인지 날짜까지 따라 내려가 읽는다 */}
                    {hasF && <line x1={cx} x2={cx} y1={T} y2={base} stroke={GRID} strokeOpacity={0.6} />}
                    {n > 0 && (
                      <path d={colPath(cx - w / 2, y(0), w, y(n))} fill={AXIS}>
                        <desc>{`${md(d.date)} ${tw(t.dayValue, en)} ${fmtNum(n)}${ps.length ? ` · ${en ? "posted" : "게시"} ${ps.map((q) => `#${q.n}`).join(" ")}` : ""}`}</desc>
                      </path>
                    )}
                    {!hasF && n >= max * 0.05 && bw >= 30 && (
                      <Txt num x={cx} y={y(n) - 6} textAnchor="middle">
                        {W < 400 ? compact(n) : fmtNum(n)}
                      </Txt>
                    )}
                    {ps.length > 0 && <line x1={cx} x2={cx} y1={base} y2={base + 5} stroke="var(--color-accent)" strokeWidth={2} />}
                    {label[i] && (
                      <Txt num x={cx} y={base + 18} textAnchor="middle" className={ps.length ? "fill-ink font-semibold" : "fill-muted"}>
                        {W < 400 || bw < 44 ? String(Number(d.date.slice(8))) : tick(d.date)}
                      </Txt>
                    )}
                    {ps.length > 0 && (
                      <Txt x={cx} y={base + 33} textAnchor="middle" className="fill-accent" fontSize={bw < 24 ? 11 : 12}>
                        {en ? String(ps.length) : `${ps.length}편`}
                      </Txt>
                    )}
                  </g>
                );
              })}
              {threshold && (
                <g>
                  <line x1={L} x2={W - R} y1={yF(100)} y2={yF(100)} stroke="var(--color-ink-soft)" strokeDasharray="4 4" />
                  {thAt?.lines.map((ln, k) => (
                    <Txt key={ln} x={thAt.x} y={thAt.top + 12 + k * 15}>
                      {ln}
                    </Txt>
                  ))}
                </g>
              )}
              {hasF && (
                <g>
                  <polyline points={fIdx.map(([d, i]) => `${cxOf(i)},${yF(d.followers ?? 0)}`).join(" ")} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />
                  {fIdx.map(([d, i]) => (
                    <g key={d.date}>
                      <circle cx={cxOf(i)} cy={yF(d.followers ?? 0)} r={3.5} fill="var(--color-accent)" stroke="var(--color-panel)" strokeWidth={1.5} />
                      <circle cx={cxOf(i)} cy={yF(d.followers ?? 0)} r={8} fill="transparent">
                        <desc>{`${md(d.date)} ${tw(t.followers, en).toLowerCase()} ${d.followers}`}</desc>
                      </circle>
                    </g>
                  ))}
                  <Txt num x={cxOf(end[1])} y={yF(end[0].followers ?? 0) - 10} textAnchor="middle" className="fill-accent">
                    {end[0].followers}
                  </Txt>
                </g>
              )}
            </Svg>
            {groups.length > 0 && (
              // 칩 사이 가로 12px·세로 20px — 칩마다 누르는 자리 44px가 서로 겹치지 않는다
              <ul className="m-0 flex list-none flex-wrap gap-5 p-0">
                {groups.map(([day, ps]) => (
                  <li key={day} className="flex items-center gap-3">
                    <span className="font-mono text-xs text-ink-soft">{tick(day)}</span>
                    {ps.map((p) => (
                      <button
                        key={p.n}
                        type="button"
                        data-post={p.code}
                        onClick={() => onOpen(p)}
                        aria-label={`#${p.n} ${captionTitle(p.caption.split("\n")[0])}`}
                        className="hit inline-flex h-6 min-w-8 cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-line-strong bg-panel2 px-1.5 font-mono text-xs text-ink transition-colors duration-150 hover:border-ink-soft"
                      >
                        <span aria-hidden className="size-[7px] rounded-full" style={{ background: colorOf(p) }} />#{p.n}
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      }}
    </Measured>
  );
}

const REACTIONS = [
  ["keep", "저장", "Saves"],
  ["shares", "공유", "Shares"],
  ["comments", "댓글", "Comments"],
  ["likes", "좋아요", "Likes"],
] as const;

function ReactionMultiples({ posts, en }: { posts: InsightPostView[]; en: boolean }) {
  const t = useTerms();
  const vals = REACTIONS.map(([k]) => posts.map((p) => per1k(k === "keep" ? t.keepOf(p.latest) : p.latest[k], p.latest.views)));
  const plays = tw(t.plays, false);
  const known = vals.flat().filter((v): v is number => v !== undefined);
  // 네 칸이 같은 높이 자를 쓴다 — 칸끼리도 비교되게
  const gmax = Math.max(1, ...known) * 1.15;
  return (
    // 막대가 다섯 개를 넘으면 폰은 칸을 한 줄에 하나씩, 넓은 화면은 두 칸씩 둔다 — 폰에서 두 칸씩 두면 막대 위 숫자가 겹치고,
    // 넓은 화면에서 칸 폭으로 맞추면 3+1로 놓여 오른쪽이 비었다
    <div className={`grid gap-2.5 sm:gap-3.5 ${posts.length > 5 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2 sm:[grid-template-columns:repeat(auto-fit,minmax(130px,1fr))]"}`}>
      {REACTIONS.map(([k, ko0, enName0], mi) => {
        const ko = k === "keep" ? tw(t.keep, false) : ko0;
        const enName = k === "keep" ? tw(t.keep, true) : enName0;
        return (
        <div key={k} className="min-w-0 rounded-md border border-line bg-panel2 px-2.5 pb-1.5 pt-2.5 sm:px-3.5">
          <div className="mb-1.5 text-sm text-ink-soft">{en ? enName : ko}</div>
          <Measured minH={130}>
            {(W) => {
              const H = 130;
              const B = 22;
              const T = 18;
              const n = posts.length;
              const bw = Math.min(30, W / (n * 1.5 + 0.5));
              const gap = (W - bw * n) / (n + 1);
              // 막대 사이가 좁으면 소수점 값이 옆 값과 겹쳤다("14.614.5") — 좁을 때는 정수로 줄인다 (12/14)
              const tight = bw + gap < 36;
              return (
                <Svg w={W} h={H} label={`${en ? `${enName} per 1,000 ${t.yt ? "views" : "plays"}` : `1,000 ${plays}당 ${ko}`}: ${posts.map((p, i) => `#${p.n} ${vals[mi][i] ?? "—"}`).join(", ")}`}>
                  <line x1={0} x2={W} y1={H - B} y2={H - B} stroke={AXIS} />
                  {posts.map((p, i) => {
                    const v = vals[mi][i];
                    const x0 = gap + i * (bw + gap);
                    const top = H - B - ((H - B - T) * (v ?? 0)) / gmax;
                    return (
                      <g key={p.code} data-post={p.code}>
                        {v !== undefined && v > 0 && (
                          <path d={colPath(x0, H - B, bw, top)} fill={colorOf(p)}>
                            <desc>{`#${p.n} · ${en ? `${enName} per 1,000 ${t.yt ? "views" : "plays"}` : `1,000 ${plays}당 ${ko}`} ${v}`}</desc>
                          </path>
                        )}
                        <Txt num x={x0 + bw / 2} y={top - 5} textAnchor="middle" fontSize={tight ? 11 : 12}>
                          {v === undefined ? "—" : tight ? Math.round(v) : v}
                          {tight && v !== undefined && <desc>{String(v)}</desc>}
                        </Txt>
                        <Txt x={x0 + bw / 2} y={H - 6} textAnchor="middle">{`#${p.n}`}</Txt>
                      </g>
                    );
                  })}
                </Svg>
              );
            }}
          </Measured>
        </div>
        );
      })}
    </div>
  );
}

// ---- 올린 주별로 보기 (12/16) ----
// 올린 때가 다른 릴스를 같은 날째끼리 비교한다 (lib/channel-cohort.ts). 값이 없는 칸은 비운다 — 짐작해 채우지 않는다.
const shortDay = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const ageLabel = (a: number, en: boolean) => (en ? `Day ${a}` : `${a}일째`);

function CohortTable({ cohorts, en, onOpen }: { cohorts: Cohort[]; en: boolean; onOpen: (p: InsightPostView) => void }) {
  const t = useTerms();
  const all = cohorts.flatMap((c) => c.rows.flatMap((r) => r.cells.flatMap((x) => (x.kind === "value" ? [x.v] : []))));
  const max = Math.max(1, ...all);
  // 칸 색은 이 표에서 가장 큰 값에 비교한 진하기 — 큰 값이 한눈에 보이게. 값이 0이면 칠하지 않는다
  const tint = (v: number) => `rgba(94, 225, 195, ${(0.06 + 0.34 * Math.sqrt(v / max)).toFixed(3)})`;
  const cell = "border-l border-line px-1.5 py-2 text-center font-mono text-xs sm:px-2.5 sm:text-sm";
  return (
    <div className="min-w-0 overflow-hidden rounded-md border border-line">
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[30%] sm:w-[28%]" />
          {COHORT_AGES.map((a) => (
            <col key={a} />
          ))}
        </colgroup>
        <thead>
          <tr className="bg-panel2 text-2xs text-muted sm:text-xs">
            <th className="px-2 py-2 text-center font-normal">{en ? "Posted" : "올린 주"}</th>
            {COHORT_AGES.map((a) => (
              <th key={a} className="border-l border-line px-1 py-2 text-center font-normal">{ageLabel(a, en)}</th>
            ))}
          </tr>
        </thead>
        {cohorts.map((c) => (
          <tbody key={c.week} className="border-t border-line-strong">
            <tr>
              <th scope="row" className="px-2 py-2 text-center align-middle font-normal">
                <span className="flex flex-col items-center gap-0.5">
                  {/* 숫자만 고정폭 — 한글 "주"는 한글 폰트로 */}
                  <span className="whitespace-nowrap text-xs text-ink sm:text-sm">
                    {en && "Wk "}
                    <span className="font-mono">{shortDay(c.week)}</span>
                    {!en && " 주"}
                  </span>
                  <span className="text-2xs text-muted">
                    {en ? `middle of ${c.rows.length}` : `${c.rows.length}편 중간값`}
                  </span>
                </span>
              </th>
              {c.medians.map((m, i) => (
                <td key={i} className={`${cell} font-bold text-ink`} style={m !== undefined ? { background: tint(m) } : undefined}>
                  {m === undefined ? "" : fmtNum(m)}
                  {/* 그 주 릴스 중 그날째 값이 있는 것만 중앙값에 든다 — 그 편수를 적는다 ("N편만"은 무엇의 중앙값인지 읽히지 않았다, 12/16) */}
                  {m !== undefined && c.counts[i] < c.rows.length && (
                    <span
                      data-tip={en ? `Only ${c.counts[i]} of this week's ${c.rows.length} have this day's value, so this is the middle value of those ${c.counts[i]}` : `이 주 ${c.rows.length}편 중 ${c.counts[i]}편만 이날째 값이 있어 그 ${c.counts[i]}편의 중간값입니다`}
                      className="block font-sans text-2xs font-normal text-muted"
                    >
                      <span className={TIP_LABEL}>{en ? `middle of ${c.counts[i]}` : `${c.counts[i]}편 중간값`}</span>
                    </span>
                  )}
                </td>
              ))}
            </tr>
            {c.rows.map((r) => (
              <tr key={r.post.code} data-post={r.post.code} className="border-t border-line">
                <th scope="row" className="px-2 py-1.5 text-center font-normal">
                  <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
                    <button type="button" data-post={r.post.code} onClick={() => onOpen(r.post)} className="hit relative rounded-sm border border-line-strong px-1.5 font-mono text-xs text-ink-soft hover:border-accent hover:text-ink">
                      {`#${r.post.n}`}
                    </button>
                    <span className="text-2xs text-muted">
                      {r.followersAt === undefined ? (en ? "followers —" : "팔로워 —") : en ? `${r.followersAt} followers` : `팔로워 ${r.followersAt}`}
                    </span>
                  </span>
                </th>
                {r.cells.map((x, i) => (
                  <td
                    key={i}
                    className={`${cell} text-ink-soft`}
                    style={x.kind === "value" && x.v > 0 ? { background: tint(x.v) } : undefined}
                    data-tip={x.kind === "value" && x.hours !== undefined ? (en ? `Read ${x.hours}h after posting` : `올린 뒤 ${x.hours}시간째에 읽은 값`) : undefined}
                  >
                    {x.kind === "value" ? fmtNum(x.v) : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

// ---- 값이 쌓이면 나오는 그래프 ----

function CumulativeViews({ posts, en }: { posts: InsightPostView[]; en: boolean }) {
  const t = useTerms();
  const lines = posts.filter((p) => p.series.filter((s) => s.views !== undefined).length >= 2);
  const maxAge = Math.max(7, ...lines.flatMap((p) => p.series.map((s) => s.age)));
  const max = niceMax(Math.max(...lines.flatMap((p) => p.series.map((s) => s.views ?? 0))));
  return (
    <Measured minH={260}>
      {(W) => {
        const H = W < 400 ? 220 : 260;
        const L = 44;
        const R = 40;
        const T = 12;
        const B = 30;
        const x = (a: number) => L + ((W - L - R) * a) / maxAge;
        const y = (v: number) => T + (H - T - B) * (1 - v / max);
        const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
        const step = maxAge > 14 ? 7 : 1;
        // 끝 이름표가 겹치면 아래로 민다
        const ends = lines
          .map((p) => {
            const pts = p.series.filter((s) => s.views !== undefined);
            const e = pts[pts.length - 1];
            return { p, x: x(e.age), y: y(e.views ?? 0) };
          })
          .sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
        return (
          <Svg w={W} h={H} label={`${en ? `Cumulative ${t.yt ? "views" : "plays"} by days since posting` : `올린 뒤 며칠째 누적 ${tw(t.plays, false)}`}: ${lines.map((p) => `#${p.n} ${p.series.map((s) => `${s.age}${en ? "d" : "일째"} ${s.views ?? "—"}`).join(" ")}`).join(", ")}`}>
            {ticks.map((n) => (
              <g key={n}>
                <line x1={L} x2={W - R} y1={y(n)} y2={y(n)} stroke={GRID} />
                <Txt num x={L - 8} y={y(n) + 4} textAnchor="end" className="fill-muted">
                  {compact(n)}
                </Txt>
              </g>
            ))}
            {/* 날짜 눈금마다 세로 가이드선 — 점이 며칠째 값인지 눈금까지 따라 내려가 읽는다 */}
            {Array.from({ length: Math.floor(maxAge / step) + 1 }, (_, i) => i * step).map((a) => (
              <g key={a}>
                <line x1={x(a)} x2={x(a)} y1={T} y2={y(0)} stroke={GRID} />
                <Txt x={x(a)} y={H - 8} textAnchor="middle">
                  {a === 0 ? (en ? "day 0" : "0일") : String(a)}
                </Txt>
              </g>
            ))}
            {lines.map((p) => {
              const pts = p.series.filter((s) => s.views !== undefined);
              return (
                <g key={p.code} data-post={p.code}>
                  <polyline points={pts.map((s) => `${x(s.age)},${y(s.views ?? 0)}`).join(" ")} fill="none" stroke={colorOf(p)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.map((s) => (
                    <circle key={`d${s.age}`} cx={x(s.age)} cy={y(s.views ?? 0)} r={3.5} fill={colorOf(p)} stroke="var(--color-panel)" strokeWidth={1.5} aria-hidden />
                  ))}
                  {pts.map((s) => (
                    <circle key={s.age} cx={x(s.age)} cy={y(s.views ?? 0)} r={8} fill="transparent">
                      <desc>{`#${p.n} · ${en ? `day ${s.age}, ${fmtNum(s.views ?? 0)} ${t.yt ? "views" : "plays"} so far` : `올린 뒤 ${s.age}일째 누적 ${tw(t.plays, false)} ${fmtNum(s.views ?? 0)}`}`}</desc>
                    </circle>
                  ))}
                </g>
              );
            })}
            {ends.map((e) => (
              <Txt key={e.p.code} data-post={e.p.code} x={e.x + 6} y={e.y + 4} className="fill-ink-soft" fontSize={12}>{`#${e.p.n}`}</Txt>
            ))}
          </Svg>
        );
      }}
    </Measured>
  );
}

// 릴스 3초 이탈 × 평균 시청 — 네 칸으로 나눠 읽는다 (12/14).
// 기준선은 이 채널 릴스의 중앙값이다. 한두 편이 크게 튀어도 선이 끌려가지 않게 평균 대신 중앙값을 쓰고, 값을 선 끝에 적는다.
// 칸 이름은 짧게(좋음·훅 약함·전개 약함·둘 다 약함), 뜻은 말풍선으로. 점은 칸 색으로 칠하고 번호를 안에 넣으며,
// 겹치는 점은 그리는 자리만 밀어 내고 원래 자리와 가는 선으로 잇는다. 아래 목록이 칸별로 번호마다 제목과 값을 준다
// (탭 칸이 680px 안팎이라 옆에 두면 그래프가 좁아졌다).
type Quad = "good" | "hook" | "body" | "both";
const QUAD: Record<Quad, { ko: string; en: string; tipKo: string; tipEn: string; color: string; soft: string }> = {
  good: { ko: "좋음", en: "Strong", tipKo: "초반에 덜 넘기고 오래 본 게시물", tipEn: "Fewer early skips and longer watch", color: "var(--color-accent)", soft: "rgba(94, 225, 195, 0.12)" },
  hook: { ko: "훅 약함", en: "Weak hook", tipKo: "초반에 많이 넘겼지만 남은 사람은 오래 본 게시물", tipEn: "Many skipped early, but those who stayed watched long", color: "var(--color-preview)", soft: "rgba(127, 176, 255, 0.10)" },
  body: { ko: "전개 약함", en: "Weak middle", tipKo: "초반은 버텼지만 중간에 나간 게시물", tipEn: "Held the first seconds, then people left", color: "var(--color-rest)", soft: "rgba(184, 166, 232, 0.10)" },
  both: { ko: "둘 다 약함", en: "Both weak", tipKo: "바로 넘기고 짧게 본 게시물", tipEn: "Skipped early and watched briefly", color: "var(--color-warn)", soft: "rgba(255, 180, 84, 0.10)" },
};
const QUAD_ORDER: Quad[] = ["good", "hook", "body", "both"];
const median = (xs: number[]) => {
  const a = [...xs].sort((m, n) => m - n);
  const h = Math.floor(a.length / 2);
  return Math.round((a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2) * 10) / 10;
};

function SkipWatchScatter({ reels, en, onOpen, notes }: { reels: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void; notes?: ReactNode }) {
  const t = useTerms();
  const reelKo = tw(t.reel, false);
  const ax = median(reels.map((p) => p.latest.skipRate ?? 0));
  const ay = median(reels.map((p) => p.latest.avgWatch ?? 0));
  const pts = reels.map((p) => {
    const sx = p.latest.skipRate ?? 0;
    const wy = p.latest.avgWatch ?? 0;
    const q: Quad = sx <= ax ? (wy >= ay ? "good" : "body") : wy >= ay ? "hook" : "both";
    return { p, sx, wy, q };
  });
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((d) => d.sx)) / 5) * 5 - 5);
  const x1 = Math.min(100, Math.ceil(Math.max(...pts.map((d) => d.sx)) / 5) * 5 + 5);
  const y1 = niceMax(Math.max(...pts.map((d) => d.wy)) * 1.15);
  const sec = en ? "s" : "초";
  const title = (p: InsightPostView) => captionTitle(en ? (p.captionEn ?? p.caption) : p.caption);
  // 칸 안의 순서 — 좋음은 좋은 것부터, 약한 칸은 약한 것부터 (12/16, 번호 역순이라 기준이 읽히지 않았다).
  // 훅 약함은 초반에 많이 넘긴 순, 전개 약함은 짧게 본 순, 좋음·둘 다 약함은 두 축을 그래프 폭에 맞춰 더한 값으로
  const score = (d: { sx: number; wy: number }) => (ax - d.sx) / Math.max(1, x1 - x0) + (d.wy - ay) / Math.max(1, y1);
  const rank: Record<Quad, (a: (typeof pts)[number], b: (typeof pts)[number]) => number> = {
    good: (a, b) => score(b) - score(a),
    hook: (a, b) => b.sx - a.sx,
    body: (a, b) => a.wy - b.wy,
    both: (a, b) => score(a) - score(b),
  };
  const groups = QUAD_ORDER.map((q) => ({ q, items: pts.filter((d) => d.q === q).sort((a, b) => rank[q](a, b) || b.p.n - a.p.n) })).filter((g) => g.items.length);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="rounded-md border border-line bg-bg/40 px-2 pb-2 pt-3 sm:px-3">
      <Measured minH={300}>
        {(W) => {
          const H = W < 400 ? 290 : 340;
          // 축 이름은 그 축에 붙인다 (12/15 시안) — 넓은 칸은 세로축 이름을 세워 축 옆에,
          // 폰 폭은 세운 글자가 그래프 폭을 먹어 세로축 이름을 그래프 위 왼쪽에 눕혀 둔다
          const side = W >= 560;
          const L = side ? 58 : 40;
          const R = 8;
          const T = side ? 10 : 30;
          const B = side ? 50 : 44;
          const x = (v: number) => L + ((W - L - R) * (v - x0)) / (x1 - x0);
          const y = (v: number) => T + (H - T - B) * (1 - v / y1);
          const r = W < 400 ? 10 : 11;
          const bx = x(ax);
          const by = y(ay);
          // 겹치는 점 밀어 내기 — 그리는 자리만 옮긴다
          const pos = pts.map((d) => ({ cx: x(d.sx), cy: y(d.wy), ox: x(d.sx), oy: y(d.wy) }));
          for (let it = 0; it < 60; it++) {
            for (let i = 0; i < pos.length; i++)
              for (let j = i + 1; j < pos.length; j++) {
                const dx = pos[j].cx - pos[i].cx;
                const dy = pos[j].cy - pos[i].cy;
                const dist = Math.hypot(dx, dy) || 0.01;
                const need = 2 * r + 3;
                if (dist < need) {
                  const push = (need - dist) / 2;
                  const ux = dist > 0.01 ? dx / dist : 1;
                  const uy = dist > 0.01 ? dy / dist : 0;
                  pos[i].cx -= ux * push;
                  pos[i].cy -= uy * push;
                  pos[j].cx += ux * push;
                  pos[j].cy += uy * push;
                }
              }
            for (const q of pos) {
              q.cx = Math.min(W - R - r, Math.max(L + r, q.cx));
              q.cy = Math.min(H - B - r, Math.max(T + r, q.cy));
            }
          }
          const fs = 12;
          const quadRect: Record<Quad, [number, number, number, number]> = {
            good: [L, T, bx - L, by - T],
            hook: [bx, T, W - R - bx, by - T],
            body: [L, by, bx - L, H - B - by],
            both: [bx, by, W - R - bx, H - B - by],
          };
          // 눈금은 5·10 단위로 — 범위를 넷으로 나누면 59%·76%처럼 어중간한 값이 나왔다
          const step = x1 - x0 > 30 ? 10 : 5;
          const xt = Array.from({ length: Math.floor((x1 - x0) / step) + 1 }, (_, k) => Math.ceil(x0 / step) * step + k * step).filter((v) => v <= x1);
          // 글자가 점이나 다른 글자에 가려지지 않는 자리를 고른다 (12/28 — 좁은 화면에서 "평소"와 칸 이름이 점 뒤에 묻혔다)
          const free = (x1b: number, w: number, yb: number) =>
            x1b >= L && x1b + w <= W - R && pos.every((c) => Math.hypot(c.cx - Math.min(x1b + w, Math.max(x1b, c.cx)), c.cy - yb) > r + 6);
          const nameWidth = (q: Quad) => (en ? QUAD[q].en.length * 7 : QUAD[q].ko.length * fs);
          const skipText = `${en ? "usual" : "평소"} ${ax}%`;
          const watchText = `${en ? "usual" : "평소"} ${ay}${sec}`;
          const numW = (v: string) => [...v].reduce((a, ch) => a + (ch > "\u00ff" ? 12 : 7.3), 0);
          const skipW = numW(skipText);
          const watchW = numW(watchText);
          const hookNamed = W - R - bx > nameWidth("hook") + 16;
          // 세로 기준선 값 — 선 오른쪽 위. 칸 이름과 겹치면 한 줄 아래, 칸이 좁으면 선 왼쪽
          const skipAt =
            W - R - bx < skipW + 9
              ? { x: bx - 5 - skipW, y: T + (bx - L > skipW + nameWidth("good") + 24 ? 18 : 36) }
              : { x: bx + 5, y: hookNamed && W - R - bx < skipW + nameWidth("hook") + 24 ? T + 36 : T + 18 };
          // 가로 기준선 값 — 선 오른쪽 끝 위. 점이 있으면 왼쪽 끝, 선 아래 순서로 빈자리를 찾는다
          const watchSpots = [
            { x: W - R - 4 - watchW, y: by - 5 },
            { x: L + 4, y: by - 5 },
            { x: W - R - 4 - watchW, y: by + 15 },
            { x: L + 4, y: by + 15 },
            { x: L + 4, y: by + 34 },
          ];
          // 정해 둔 자리가 모두 점에 가리면 선에 가까운 높이부터, 오른쪽부터 빈자리를 찾는다 (12/29, 유튜브에서 값이 점 뒤에 묻혔다).
          // 세로 기준선은 가로지르지 않고, 선 아래는 "둘 다 약함" 이름이 없는 왼쪽 칸만 쓴다
          for (const dy of [-5, -8, -11, -14, -17, 15, 18, 21, 24, -20, -24, 34])
            for (let sx = W - R - 4 - watchW; sx >= L + 4; sx -= 4) {
              const inLeft = sx + watchW < bx - 4;
              const yb = by + dy;
              if ((inLeft || (dy < 0 && sx > bx + 4)) && yb > T + 48 && yb < H - B - 28) watchSpots.push({ x: sx, y: yb });
            }
          const watchAt = watchSpots.find((c) => free(c.x, watchW, c.y - 4)) ?? watchSpots[0];
          return (
            <Svg w={W} h={H} label={`${en ? `${tw(t.reel, true)}s: ${t.yt ? "swiped away" : "3-second skip rate"} and average watch time` : `${reelKo} ${tw(t.skip, false)}과 평균 시청`}: ${pts.map((d) => `#${d.p.n} ${d.sx}% ${d.wy}${sec} ${en ? QUAD[d.q].en : QUAD[d.q].ko}`).join(", ")}`}>
              {QUAD_ORDER.map((q) => {
                const [qx, qy, qw, qh] = quadRect[q];
                const top = q === "good" || q === "hook";
                const left = q === "good" || q === "body";
                // 칸 이름이 점에 가려지면 같은 칸의 다른 구석으로 옮긴다 (12/28, "둘 다 약함"이 13번 점에 가려졌다)
                const name = en ? QUAD[q].en : QUAD[q].ko;
                const nameW = nameWidth(q);
                const spots = [[top, left], [!top, left], [top, !left], [!top, !left]] as const;
                // 네 구석에 모두 점이 있으면 이름을 적지 않는다 — 아래 번호별 값이 같은 색으로 이름을 단다
                const spot = (q === "hook" || q === "good" ? spots.slice(0, 1) : spots).find(([t2, l2]) => free(l2 ? qx + 8 : qx + qw - 8 - nameW, nameW, t2 ? qy + 14 : qy + qh - 13));
                const [nameTop, nameLeft] = spot ?? spots[0];
                return (
                  <g key={q}>
                    <rect x={qx} y={qy} width={Math.max(0, qw)} height={Math.max(0, qh)} fill={QUAD[q].soft}>
                      <desc>{en ? QUAD[q].tipEn : QUAD[q].tipKo}</desc>
                    </rect>
                    {spot && qw > nameW + 16 && qh > 24 && (
                      <Txt x={nameLeft ? qx + 8 : qx + qw - 8} y={nameTop ? qy + 18 : qy + qh - 9} textAnchor={nameLeft ? "start" : "end"} fontSize={fs} style={{ fill: QUAD[q].color }}>
                        {name}
                        <desc>{en ? QUAD[q].tipEn : QUAD[q].tipKo}</desc>
                      </Txt>
                    )}
                  </g>
                );
              })}
              {[0, y1 / 2, y1].map((v) => (
                <g key={v}>
                  <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} strokeOpacity={0.6} />
                  <Txt num x={L - 6} y={y(v) + 4} textAnchor="end" className="fill-muted">{`${v}${sec}`}</Txt>
                </g>
              ))}
              {xt.map((v) => (
                <Txt key={v} num x={Math.min(x(v), W - 1 - `${v}%`.length * 3.7)} y={H - B + 16} textAnchor="middle" className="fill-muted">{`${v}%`}</Txt>
              ))}
              <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke={AXIS} />
              {/* 기준선 — 값을 선 끝에 적는다 */}
              <line x1={bx} x2={bx} y1={T} y2={H - B} stroke="var(--color-line-strong)" strokeDasharray="4 4" />
              <line x1={L} x2={W - R} y1={by} y2={by} stroke="var(--color-line-strong)" strokeDasharray="4 4" />
              <Txt num x={watchAt.x} y={watchAt.y} className="fill-ink-soft" fontSize={12}>
                {watchText}
                <desc>{en ? `Usual average watch time (the middle value) of this channel's ${tw(t.reel, true).toLowerCase()}s: ${ay}s` : `이 채널 ${reelKo} 평균 시청의 중간값 ${ay}초`}</desc>
              </Txt>
              <Txt num x={skipAt.x} y={skipAt.y} className="fill-ink-soft" fontSize={12}>
                {skipText}
                <desc>{en ? `Usual ${tw(t.skip, true).toLowerCase()} (the middle value) of this channel's ${tw(t.reel, true).toLowerCase()}s: ${ax}%` : `이 채널 ${reelKo} ${tw(t.skip, false)}의 중간값 ${ax}%`}</desc>
              </Txt>
              {side ? (
                <>
                  <text x={14} y={(T + H - B) / 2} transform={`rotate(-90 14 ${(T + H - B) / 2})`} textAnchor="middle" fontSize={fs} className="fill-ink-soft font-medium">
                    {en ? "Avg watch (s) · higher is better" : "평균 시청(초) · 높을수록 좋음"}
                  </text>
                  <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={fs} className="fill-ink-soft font-medium">
                    {tw(t.skipAxis, en)}
                  </text>
                </>
              ) : (
                <>
                  <text x={L} y={T - 10} fontSize={fs} className="fill-ink-soft font-medium">
                    {en ? "Avg watch (s) · higher is better" : "평균 시청(초) · 높을수록 좋음"}
                  </text>
                  <text x={en && W < 260 ? W - 2 : W - R} y={H - 4} textAnchor="end" fontSize={en && W < 260 ? 11 : fs} className="fill-ink-soft font-medium">
                    {tw(t.skipAxis, en)}
                  </text>
                </>
              )}
              {/* 밀어 낸 점과 원래 자리를 잇는 선 — 모든 원보다 먼저 그려 다른 번호를 덮지 않는다.
                  조금 민 점은 선이 원 사이 티끌처럼 보이고(12/15), 원래 자리가 다른 원에 가리면 선이 가리키는 곳이 보이지 않아 긋지 않는다 (12/29) */}
              {pts.map((d, i) => {
                const q = pos[i];
                if (pos.some((c) => Math.hypot(c.cx - q.ox, c.cy - q.oy) <= r + 6)) return null;
                return (
                  <g key={d.p.code} data-post={d.p.code}>
                    <line x1={q.ox} y1={q.oy} x2={q.cx} y2={q.cy} stroke={QUAD[d.q].color} strokeOpacity={0.7} />
                    <circle cx={q.ox} cy={q.oy} r={2} fill={QUAD[d.q].color} />
                  </g>
                );
              })}
              {pts.map((d, i) => {
                const q = pos[i];
                return (
                  <g key={d.p.code} data-post={d.p.code}>
                    <circle cx={q.cx} cy={q.cy} r={r} fill={QUAD[d.q].color} stroke="var(--color-panel)" strokeWidth={2}>
                      <desc>{`#${d.p.n} · ${en ? QUAD[d.q].en : QUAD[d.q].ko} · ${tw(t.skip, en)} ${d.sx}% · ${en ? "avg watch" : "평균 시청"} ${d.wy}${sec}`}</desc>
                    </circle>
                    <text x={q.cx} y={q.cy + 4} textAnchor="middle" fontSize={12} className="pointer-events-none fill-accent-ink font-mono font-bold">
                      {d.p.n}
                    </text>
                  </g>
                );
              })}
            </Svg>
          );
        }}
      </Measured>
      </div>
      {notes}
      <div className="mt-2 flex flex-col gap-1.5 border-t border-line pt-5">
        <h3 className="m-0 text-sm font-medium text-ink">{en ? "Values by number" : "번호별 값"}</h3>
        <InfoNote>{en ? "Strong posts are listed strongest first, weak ones weakest first." : "좋음은 좋은 것부터, 약한 칸은 약한 것부터 놓았습니다."}</InfoNote>
      </div>
      {/* 그래프와 목록은 다른 정보다 — 선으로 떼고, 칸별 묶음은 각자 테두리 안에 둔다 (축 이름과 목록 머리가 붙어 한 덩어리로 읽혔다) */}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.q} className="flex min-w-0 flex-col gap-1 rounded-md border border-line bg-panel2/40 px-3 pt-2.5 pb-1">
            <span data-tip={en ? QUAD[g.q].tipEn : QUAD[g.q].tipKo} className={`self-start text-xs font-medium ${TIP_LABEL}`} style={{ color: QUAD[g.q].color }}>
              {en ? QUAD[g.q].en : QUAD[g.q].ko}
            </span>
            {/* 값 이름은 칸 머리에 한 번만, 줄에는 숫자만 같은 열에 둔다 — 줄마다 "이탈 59.6%"처럼 이어 쓰던 때는 칸 폭에 따라 저장만 다음 줄로 꺾여 줄 높이와 값 자리가 제각각이었다 (12/16) */}
            {(
              <div className="mt-1 flex gap-2.5 border-b border-line pb-1.5 text-2xs text-muted">
                <span className="size-5 shrink-0" aria-hidden />
                <span className="grid flex-1 grid-cols-4">
                  {[en ? "skip" : t.yt ? "넘김" : "이탈", en ? "watch" : "시청", tw(t.yt ? t.plays : t.reach, en), tw(t.keep, en)].map((k) => (
                    <span key={k}>{k}</span>
                  ))}
                </span>
              </div>
            )}
            <ul className="m-0 flex list-none flex-col p-0">
              {g.items.map((d) => (
                <li key={d.p.code} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    data-post={d.p.code}
                    onClick={() => onOpen(d.p)}
                    className="flex min-h-[44px] w-full min-w-0 cursor-pointer items-start gap-2.5 border-0 bg-transparent px-0 py-2 text-left font-sans transition-colors duration-150 hover:bg-panel2"
                  >
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full font-mono text-2xs font-bold text-accent-ink" style={{ background: QUAD[g.q].color }}>
                      {d.p.n}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm text-ink">{title(d.p)}</span>
                      <span className="grid grid-cols-4 font-mono text-xs tabular-nums text-ink-soft">
                        {[
                          `${d.sx}%`,
                          `${d.wy}${sec}`,
                          fmtNum((t.yt ? d.p.latest.views : d.p.latest.reach) ?? 0),
                          fmtNum(t.keepOf(d.p.latest) ?? 0),
                        ].map((v, i) => (
                          <span key={i} className="whitespace-nowrap">{v}</span>
                        ))}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

const DOW_KO = ["월", "화", "수", "목", "금", "토", "일"];
const DOW_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SLOTS = [0, 4, 8, 12, 16, 20];

function PostTimeMatrix({ posts, en }: { posts: InsightPostView[]; en: boolean }) {
  const t = useTerms();
  const cells = new Map<string, number[]>();
  for (const p of posts) {
    const t = kst(p.postedAt);
    const key = `${(t.getUTCDay() + 6) % 7}-${Math.floor(t.getUTCHours() / 4)}`;
    cells.set(key, [...(cells.get(key) ?? []), p.reach7 ?? 0]);
  }
  const avg = new Map([...cells].map(([k, v]) => [k, Math.round(v.reduce((a, b) => a + b, 0) / v.length)]));
  const max = Math.max(1, ...avg.values());
  return (
    <Measured minH={300}>
      {(W) => {
        const L = 40;
        const T = 22;
        const cw = (W - L) / 7;
        const ch = W < 400 ? 34 : 40;
        const H = T + ch * SLOTS.length + 44;
        const gw = Math.min(160, W - L - 110);
        const gx = W - gw - 50;
        return (
          <Svg w={W} h={H} label={`${en ? `Average ${tw(t.reach7, true).toLowerCase()} by weekday and time posted` : `올린 요일·시간대별 ${tw(t.reach7, false)} 평균`}: ${[...avg].map(([k, v]) => { const [d, s] = k.split("-").map(Number); return `${en ? DOW_EN[d] : DOW_KO[d]} ${SLOTS[s]}${en ? "h" : "시"} ${v}`; }).join(", ")}`}>
            {(en ? DOW_EN : DOW_KO).map((d, i) => (
              <Txt key={d} x={L + cw * i + cw / 2} y={14} textAnchor="middle">
                {d}
              </Txt>
            ))}
            {SLOTS.map((h, si) => (
              <Txt key={h} num x={L - 8} y={T + ch * si + ch / 2 + 4} textAnchor="end" className="fill-muted">{`${h}${en ? "h" : "시"}`}</Txt>
            ))}
            {SLOTS.map((h, si) =>
              DOW_KO.map((_, di) => {
                const v = avg.get(`${di}-${si}`);
                const f = v === undefined ? 0 : 0.15 + 0.85 * (v / max);
                return (
                  <g key={`${di}-${si}`}>
                    <rect x={L + cw * di} y={T + ch * si} width={cw} height={ch} fill={v === undefined ? "var(--color-panel2)" : "var(--color-accent)"} fillOpacity={v === undefined ? 1 : f} stroke={GRID} strokeWidth={1}>
                      <desc>{v === undefined ? `${en ? DOW_EN[di] : DOW_KO[di]} ${h}${en ? "h" : "시"} —` : `${en ? DOW_EN[di] : DOW_KO[di]} ${h}${en ? "h" : "시"} · ${fmtNum(v)}`}</desc>
                    </rect>
                    {v !== undefined && (
                      <Txt num x={L + cw * di + cw / 2} y={T + ch * si + ch / 2 + 4} textAnchor="middle" className={f > 0.55 ? "fill-accent-ink" : "fill-ink"}>
                        {cw < 60 ? compact(v) : fmtNum(v)}
                      </Txt>
                    )}
                  </g>
                );
              }),
            )}
            <defs>
              <linearGradient id="ramp" x1="0" x2="1">
                <stop offset="0" stopColor="var(--color-accent)" stopOpacity={0.15} />
                <stop offset="1" stopColor="var(--color-accent)" stopOpacity={1} />
              </linearGradient>
            </defs>
            <Txt x={gx - 8} y={H - 12} textAnchor="end">
              {tw(t.less, en)}
            </Txt>
            <rect x={gx} y={H - 22} width={gw} height={12} fill="url(#ramp)" />
            <Txt x={gx + gw + 8} y={H - 12}>
              {tw(t.more, en)}
            </Txt>
          </Svg>
        );
      }}
    </Measured>
  );
}

// ---- 게시물 카드 ----

/**
 * 게시물별 값 — 한 게시물이 한 줄인 표 (12/14). 게시물마다 카드를 세우고 그 위에 재생·3초 이탈·평균 시청 막대를
 * 따로 두던 때는 같은 게시물 값이 화면에 세 번 나왔고, 게시물이 늘수록 카드가 쌓여 탭이 4,500px까지 길어졌다.
 * 넓은 화면은 표, 좁은 화면은 줄마다 표지·캡션 아래 칸 넷 + 나머지 값 한 줄. 표지를 누르면 게시물 팝업.
 */
/** 표에 처음 펴 두는 게시물 수 — 나머지는 "N개 더 보기" (게시물이 30일 치까지 쌓이면 표만 화면 여러 장이 된다) */
const TABLE_ROWS = 5;

function PostTable({ posts: all, tone, en, onOpen, rates = true }: { posts: InsightPostView[]; tone: Record<string, "good" | "bad" | undefined>; en: boolean; onOpen: (p: InsightPostView) => void; rates?: boolean }) {
  const t = useTerms();
  const [more, setMore] = useState(false);
  const posts = more ? all : all.slice(0, TABLE_ROWS);
  const left = all.length - posts.length;
  const v = (n: number | undefined, unit = "") => (n === undefined ? "—" : `${fmtNum(n)}${unit}`);
  const sec = en ? "s" : "초";
  const toneCls = (t?: "good" | "bad") => (t === "good" ? "text-accent" : t === "bad" ? "text-warn" : "text-ink");
  const maxViews = Math.max(1, ...all.map((p) => p.latest.views ?? 0));
  const caption = (p: InsightPostView) => (en ? (p.captionEn ?? p.caption) : p.caption).split("\n")[0];
  const kind = (p: InsightPostView) => (p.type === "reel" ? tw(t.reel, en) : p.count ? multiKind(p.count, p.videos, en) : tw(t.post, en));
  const when = (p: InsightPostView) => {
    const t = kst(p.postedAt);
    return `${kstDay(p.postedAt)} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  };
  const cover = (p: InsightPostView, cls: string) =>
    postMedia(p, caption(p)) ? (
      <button
        type="button"
        data-post={p.code}
        onClick={() => onOpen(p)}
        aria-label={postMediaLabel(p, caption(p), en)}
        className={`group relative block ${t.yt && p.type !== "reel" ? "aspect-video" : POST_COVER} ${cls} flex-none cursor-pointer overflow-hidden rounded-sm border-0 bg-panel2 p-0`}
      >
        {p.image && <Image src={p.image} alt="" fill sizes="56px" className="object-cover object-center transition-opacity duration-150 group-hover:opacity-85" />}
        {(p.type === "reel" || t.yt || (p.count ?? 0) > 1) && (
          <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-white [&_svg]:h-2.5 [&_svg]:w-2.5">
            {p.type === "reel" || t.yt ? <PlayMark /> : <StackMark />}
          </span>
        )}
      </button>
    ) : (
      <div className={`relative ${t.yt && p.type !== "reel" ? "aspect-video" : POST_COVER} ${cls} flex-none overflow-hidden rounded-sm bg-panel2`}>
        {p.image && <Image src={p.image} alt="" fill sizes="56px" className="object-cover object-center" />}
      </div>
    );
  const head = (p: InsightPostView) => (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-muted">
        <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />
        <span className="text-ink-soft">{`#${p.n} ${kind(p)}`}</span>
        <span>{when(p)}</span>
      </div>
      {/* 캡션은 일본어가 많다 — 띄어쓰기 없는 글이 keep-all에 묶여 칸 밖으로 나가지 않게 글자 단위로 끊는다 */}
      <p className="m-0 line-clamp-2 text-sm leading-[1.45] text-ink [overflow-wrap:anywhere] [word-break:keep-all]"><PhraseText text={captionTitle(caption(p))} /></p>
    </div>
  );
  // 릴스와 사진이 다른 값 둘 — 릴스는 3초 이탈·평균 시청, 사진은 팔로우·프로필 방문. 유튜브 영상은 평균 시청·시청 비율
  const special = (p: InsightPostView): [string, string, string?][] =>
    !rates
      ? [
          [tw(t.keep, en), v(t.keepOf(p.latest))],
          [en ? "Likes" : "좋아요", v(p.latest.likes)],
        ]
      : t.yt && p.type !== "reel"
      ? [
          [en ? "Avg watch" : "평균 시청", v(p.latest.avgWatch, sec)],
          [en ? "Avg viewed" : "시청 비율", v(p.latest.avgPct, "%")],
        ]
      : p.type === "reel"
      ? [
          [tw(t.skip, en), v(p.latest.skipRate, "%"), tone[`skip-${p.code}`]],
          [en ? "Avg watch" : "평균 시청", v(p.latest.avgWatch, sec), tone[`watch-${p.code}`]],
        ]
      : [
          [en ? "Follows" : "팔로우", v(p.latest.follows)],
          [en ? "Profile" : "프로필", v(p.latest.profileVisits)],
        ];
  const TH = "border-l border-line px-2.5 py-2 text-center text-xs font-normal text-muted whitespace-nowrap";
  const TD = "border-l border-line px-2.5 py-2.5 text-center font-mono text-sm tabular-nums whitespace-nowrap align-middle";
  return (
    <>
      {/* 넓은 화면 — 표 */}
      <table className="hidden w-full border-collapse md:table">
        <thead>
          <tr className="border-b border-line">
            <th className="px-2.5 py-2 text-center text-xs font-normal text-muted">{en ? "Post" : "게시물"}</th>
            {(
              [
                ["plays", tw(t.plays, true), tw(t.plays, false)],
                ["reach", tw(t.reach, true), tw(t.reach, false)],
                ...(rates ? ([["skip", tw(t.skip, true), tw(t.skip, false)], ["watch", "Avg watch", "평균 시청"]] as const) : []),
                ...(t.yt && rates ? ([["pct", "Avg viewed", "시청 비율"]] as const) : []),
                ["saved", tw(t.keep, true), tw(t.keep, false)],
                ["shares", "Shares", "공유"],
                ["likes", "Likes", "좋아요"],
                ["comments", "Comments", "댓글"],
              ] as const
            ).map(([k, e, ko]) => (
              <th key={k} className={TH}>
                <span data-tip={note(k, en, t.yt)} className={TIP_LABEL}>
                  {en ? e : ko}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {posts.map((p) => {
            const reel = p.type === "reel";
            return (
              <tr key={p.code} data-post={p.code} className="border-b border-line last:border-b-0 hover:bg-panel2/60">
                <td className="py-2.5 pl-0 pr-2.5 align-middle">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="contents lg:hidden lg:[[data-aside=closed]_&]:contents">{cover(p, "w-10")}</span>
                    {(
                      <button type="button" data-post={p.code} onClick={() => onOpen(p)} className="hit relative hidden flex-none cursor-pointer items-center gap-1.5 whitespace-nowrap border-0 bg-transparent p-0 font-mono text-xs text-ink-soft lg:inline-flex lg:[[data-aside=closed]_&]:hidden">
                        <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />
                        {`#${p.n} ${kind(p)}`}
                      </button>
                    )}
                    <div className="min-w-0 flex-1 lg:hidden lg:[[data-aside=closed]_&]:block">
                      {head(p)}
                      {!reel && !t.yt && (
                        <p className="m-0 mt-1 font-mono text-xs text-muted">{special(p).map(([k, val]) => `${k} ${val}`).join(" · ")}</p>
                      )}
                    </div>
                  </div>
                </td>
                <td className={`${TD} relative text-ink`}>
                  {v(p.latest.views)}
                  {/* 재생 수끼리 비교하는 막대 — 게시물별 재생 그래프를 대신한다. 숫자 줄 높이를 늘리지 않게 숫자 아래에 띄운다 (옆 칸 숫자와 가운데가 어긋났다) */}
                  <span className="absolute inset-x-2.5 top-[calc(50%+13px)] block h-1 rounded-full bg-panel2" aria-hidden>
                    <span className="block h-1 rounded-full" style={{ width: `${Math.max(4, ((p.latest.views ?? 0) / maxViews) * 100)}%`, background: colorOf(p) }} />
                  </span>
                </td>
                <td className={`${TD} text-ink`}>{v(t.yt ? p.latest.engaged : p.latest.reach)}</td>
                {rates && <td className={`${TD} ${reel ? toneCls(tone[`skip-${p.code}`]) : "text-muted"}`}>{reel ? v(p.latest.skipRate, "%") : "—"}</td>}
                {/* 유튜브 영상은 평균 시청이 있다 — 인스타 사진에만 없다 */}
                {rates && <td className={`${TD} ${reel ? toneCls(tone[`watch-${p.code}`]) : t.yt ? "text-ink" : "text-muted"}`}>{reel || t.yt ? v(p.latest.avgWatch, sec) : "—"}</td>}
                {t.yt && rates && <td className={`${TD} text-ink`}>{v(p.latest.avgPct, "%")}</td>}
                <td className={`${TD} text-ink`}>{v(t.keepOf(p.latest))}</td>
                <td className={`${TD} text-ink`}>{v(p.latest.shares)}</td>
                <td className={`${TD} text-ink`}>{v(p.latest.likes)}</td>
                <td className={`${TD} text-ink`}>{v(p.latest.comments)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* 좁은 화면 — 줄마다 칸 넷 + 나머지 한 줄 */}
      <ul className="m-0 flex list-none flex-col p-0 md:hidden">
        {posts.map((p) => {
          const cells: [string, string, string?][] = [
            [t.yt || p.type === "reel" ? tw(t.plays, en) : en ? "Views" : "조회", v(p.latest.views)],
            [tw(t.reach, en), v(t.yt ? p.latest.engaged : p.latest.reach)],
            ...special(p),
          ];
          const cellTip = (["plays", "reach", ...(!rates ? ["saved", "likes"] : p.type === "reel" ? ["skip", "watch"] : t.yt ? ["watch", "pct"] : ["follows", "profile"])] as (keyof typeof NOTES)[]).map((k) => note(k, en, t.yt));
          const rest = [
            ...(t.yt && p.type === "reel" && rates ? ([[en ? "Avg viewed" : "시청 비율", p.latest.avgPct, "%"]] as const) : []),
            ...(rates ? ([[tw(t.keep, en), t.keepOf(p.latest)]] as const) : []),
            [en ? "Shares" : "공유", p.latest.shares],
            ...(rates ? ([[en ? "Likes" : "좋아요", p.latest.likes]] as const) : []),
            [en ? "Comments" : "댓글", p.latest.comments],
          ] as const;
          return (
            <li key={p.code} className="flex flex-col gap-2.5 border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
              <div className="flex min-w-0 gap-3">
                {cover(p, "w-11")}
                {head(p)}
              </div>
              <dl className="m-0 grid grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line">
                {cells.map(([k, val, tn], ci) => (
                  <div key={k} data-tip={cellTip[ci]} className="flex min-w-0 flex-col gap-0.5 bg-panel2 px-2 py-1.5">
                    <dt className="truncate text-2xs text-muted">{k}</dt>
                    <dd className={`m-0 font-mono text-sm font-bold tabular-nums ${toneCls(tn as "good" | "bad" | undefined)}`}>{val}</dd>
                  </div>
                ))}
              </dl>
              <p className="m-0 font-mono text-xs text-muted">{rest.map(([k, n, u]) => `${k} ${v(n, u)}`).join(" · ")}</p>
            </li>
          );
        })}
      </ul>
      {left > 0 && (
        <button
          type="button"
          onClick={() => setMore(true)}
          className={`${SMALL_BTN} self-center border border-line text-ink-soft hover:border-line-strong hover:text-ink`}
        >
          {en ? `Show ${left} more` : `${left}개 더 보기`}
        </button>
      )}
    </>
  );
}


// ---- 왼쪽 칸의 게시물 번호 목록 ----
//
// 그래프는 게시물을 #번호로만 부른다. 넓은 화면에서는 채널 카드 아래 빈 칸에 번호별 표지·캡션을 붙여 두어
// 그래프를 읽으면서 어느 게시물인지 옆에서 비교한다 (12/14). 좁은 화면은 왼쪽 칸이 없어 표가 그 일을 한다.

function PostKey({ posts, en, onOpen, hot }: { posts: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void; hot?: string | null }) {
  const t = useTerms();
  const caption = (p: InsightPostView) => (en ? (p.captionEn ?? p.caption) : p.caption).split("\n")[0];
  const listRef = useRef<HTMLUListElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // 그래프에서 가리킨 게시물이 목록에서 보이지 않으면 그 줄을 보이는 자리의 위·아래 가장자리에 겹쳐 띄운다 (12/16 시안 A안) —
  // 목록이 #최신부터라 #1처럼 오래된 줄은 목록 칸 스크롤 밑에 숨어 강조가 보이지 않았다. 목록을 움직이면 마우스를 옮길 때마다 흔들려 띄우기만 한다.
  // 보이는 자리는 목록 칸과 화면이 겹치는 곳이다 — 페이지를 위쪽에 두면 목록 칸 아래가 화면 밖이라, 칸 가장자리에 띄운 줄도 같이 잘렸다
  const [pin, setPin] = useState<{ edge: "top" | "bottom"; at: number } | null>(null);
  useEffect(() => {
    const place = () => {
      const ul = listRef.current;
      const box = boxRef.current;
      const li = hot ? ul?.querySelector<HTMLElement>(`[data-key="${hot}"]`) : null;
      if (!ul || !box || !li) return setPin(null);
      const u = ul.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const r = li.getBoundingClientRect();
      const head = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      const top = Math.max(u.top, head + 8);
      const bottom = Math.min(u.bottom, window.innerHeight - 8);
      if (r.top < top - 1) setPin({ edge: "top", at: Math.max(0, top - b.top) });
      else if (r.bottom > bottom + 1) setPin({ edge: "bottom", at: Math.max(0, b.bottom - bottom) });
      else setPin(null);
    };
    place();
    if (!hot) return;
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    const ul = listRef.current;
    ul?.addEventListener("scroll", place, { passive: true });
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      ul?.removeEventListener("scroll", place);
    };
  }, [hot]);
  const cover = (p: InsightPostView, button: boolean) =>
    button && postMedia(p, caption(p)) ? (
      <button
        type="button"
        data-post={p.code}
        onClick={() => onOpen(p)}
        aria-label={postMediaLabel(p, caption(p), en)}
        className={`group relative block ${t.yt && p.type !== "reel" ? "aspect-video" : POST_COVER} w-8 flex-none cursor-pointer overflow-hidden rounded-xs border-0 bg-panel2 p-0`}
      >
        {p.image && <Image src={p.image} alt="" fill sizes="32px" className="object-cover object-center transition-opacity duration-150 group-hover:opacity-85" />}
      </button>
    ) : (
      <div className={`relative ${t.yt && p.type !== "reel" ? "aspect-video" : POST_COVER} w-8 flex-none overflow-hidden rounded-xs bg-panel2`}>
        {p.image && <Image src={p.image} alt="" fill sizes="32px" className="object-cover object-center" />}
      </div>
    );
  const row = (p: InsightPostView, button: boolean) => (
    <>
      {cover(p, button)}
      <span className="flex w-9 flex-none items-center gap-1.5 font-mono text-xs tabular-nums text-ink-soft">
        <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />#{p.n}
      </span>
      <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-[1.5] text-ink-soft [overflow-wrap:anywhere] [word-break:keep-all]"><PhraseText text={captionTitle(caption(p))} /></span>
    </>
  );
  const pinned = pin ? posts.find((p) => p.code === hot) : undefined;
  return (
    <section className="flex min-h-0 flex-col gap-2 rounded-lg border border-line bg-panel p-4">
      <h2 className="m-0 text-sm font-medium text-ink">{en ? "Posts by number" : "번호별 게시물"}</h2>
      <div ref={boxRef} className="relative">
        <ul ref={listRef} className="m-0 flex max-h-[calc(100vh-520px)] min-h-[180px] list-none flex-col overflow-y-auto overflow-x-hidden p-0">
          {posts.map((p) => (
            <li key={p.code} data-key={p.code} className={`flex items-center gap-2.5 rounded-sm border-b border-line px-1.5 py-2 transition-colors last:border-b-0 ${hot === p.code ? "bg-panel2" : ""}`}>
              {row(p, true)}
            </li>
          ))}
        </ul>
        {pinned && pin && (
          <div
            aria-hidden
            style={pin.edge === "top" ? { top: pin.at } : { bottom: pin.at }}
            className="pointer-events-none absolute inset-x-0 z-10 flex items-center gap-2.5 rounded-sm border border-line-strong bg-panel2 px-1.5 py-2"
          >
            {row(pinned, false)}
          </div>
        )}
      </div>
    </section>
  );
}

// ---- 마우스를 올리면 뜨는 설명 ----
//
// 그래프의 막대·점은 <desc>에, 값 이름(숫자 칸·표 머리)은 data-tip에 설명을 둔다. 탭 칸 하나가 마우스 올림을 받아
// 그 요소 위에 말풍선을 띄운다 — 폰은 누르면 뜬다. 브라우저 기본 title 말풍선은 1초 넘게 늦게 뜨고 폰에선 안 떠서
// 그래프에 무엇이 그려졌는지 알 길이 없었다 (12/14).

interface Tip {
  text: string;
  x: number;
  y: number;
  below: boolean;
}

function tipOf(el: Element | null, root: Element): { text: string; el: Element } | undefined {
  for (let n = el; n && n !== root; n = n.parentElement) {
    const data = n.getAttribute("data-tip");
    if (data) return { text: data, el: n };
    const desc = n.querySelector(":scope > desc");
    if (desc?.textContent) return { text: desc.textContent, el: n };
  }
  return undefined;
}

function useHoverTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const cur = useRef<Element | null>(null);
  const show = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const hit = tipOf(e.target as Element, e.currentTarget);
    if (!hit) {
      cur.current = null;
      setTip(null);
      return;
    }
    if (hit.el === cur.current) return;
    cur.current = hit.el;
    const r = hit.el.getBoundingClientRect();
    const below = r.top < 140;
    setTip({ text: hit.text, x: r.left + r.width / 2, y: below ? r.bottom : r.top, below });
  }, []);
  const hide = useCallback(() => {
    cur.current = null;
    setTip(null);
  }, []);
  // 설명이 달린 곳 밖을 누르거나 스크롤하거나 Esc면 닫는다 (12/15) — 그래프 칸 밖을 눌러도 말풍선이 남아 있었다
  const onTip = useCallback((t: Element) => !!tipOf(t, document.body), []);
  useDismiss(!!tip, hide, onTip);
  // 손가락은 떼는 순간 pointerleave가 와서 말풍선이 바로 닫힌다 — 터치는 다음 누르기·스크롤로 닫는다
  const leave = useCallback((e: React.PointerEvent<HTMLElement>) => e.pointerType === "mouse" && hide(), [hide]);
  return { tip, handlers: { onPointerOver: show, onPointerDown: show, onPointerLeave: leave } };
}

function HoverBubble({ tip }: { tip: Tip | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!tip || !ref.current) return setLeft(null);
    const place = () => {
      if (!ref.current) return;
      fitBubble(ref.current);
      const w = ref.current.offsetWidth;
      setLeft(Math.min(Math.max(16, tip.x - w / 2), window.innerWidth - 16 - w));
    };
    place();
    return onFontsLoaded(place);
  }, [tip]);
  if (!tip || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className="pointer-events-none fixed z-50 w-max max-w-[min(360px,calc(100vw-32px))] rounded-md border border-line-strong bg-panel2 px-3 py-2 font-sans text-xs leading-[1.6] text-ink shadow-lg"
      style={{ left: left ?? tip.x, top: tip.y, transform: tip.below ? "translateY(8px)" : "translateY(calc(-100% - 8px))", visibility: left === null ? "hidden" : "visible" }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}

/** 값 이름 — 점선 밑줄을 긋고 data-tip에 뜻을 둔다 */
const TIP_LABEL = "cursor-help underline decoration-line-strong decoration-dotted decoration-1 underline-offset-[3px]";

const NOTES: Record<string, [string, string]> = {
  views7: ["최근 7일 동안 릴스, 게시물, 스토리가 화면에 나온 횟수", "Times your reels, posts and stories were shown in the last 7 days"],
  reach7: ["최근 7일 동안 한 번이라도 본 계정 수", "Accounts that saw anything in the last 7 days"],
  saves7: ["최근 7일 동안 저장된 횟수", "Saves in the last 7 days"],
  engaged7: ["최근 7일 동안 좋아요, 댓글, 저장, 공유를 한 계정 수", "Accounts that liked, commented, saved or shared in the last 7 days"],
  followers: ["지금 팔로워 수", "Current followers"],
  plays: ["재생된 횟수, 사진은 화면에 나온 횟수", "Plays, or times shown for photos"],
  reach: ["이 게시물을 본 계정 수", "Accounts that saw this post"],
  skip: ["재생한 사람 중 3초 안에 넘긴 비율. 낮을수록 좋습니다", "Share of plays skipped within 3 seconds. Lower is better"],
  watch: ["한 번 재생할 때 평균으로 본 시간", "Average time watched per play"],
  saved: ["저장된 횟수", "Saves"],
  shares: ["공유된 횟수", "Shares"],
  likes: ["좋아요 수", "Likes"],
  comments: ["댓글 수", "Comments"],
  follows: ["이 게시물을 보고 팔로우한 계정 수", "Accounts that followed from this post"],
  profile: ["이 게시물에서 프로필로 들어간 횟수", "Profile visits from this post"],
};
/** 유튜브에서 뜻이 다른 값 (scripts/channel-insights-youtube.ts) */
const NOTES_YT: Record<string, [string, string]> = {
  views7: ["최근 7일 동안 영상과 쇼츠가 조회된 횟수. 쇼츠는 재생이 시작될 때마다 셉니다", "Views of your videos and Shorts in the last 7 days. A Short counts each time it starts playing"],
  minutes7: ["최근 7일 동안 본 시간의 합", "Total watch time in the last 7 days"],
  subs7: ["최근 7일 동안 구독한 수와 구독을 취소한 수", "Subscribers gained and lost in the last 7 days"],
  engaged7: ["최근 7일 동안 좋아요, 댓글, 공유를 받은 수", "Likes, comments and shares in the last 7 days"],
  followers: ["지금 구독자 수", "Current subscribers"],
  plays: ["조회수. 쇼츠는 재생이 시작되거나 다시 시작될 때마다 셉니다", "Views. A Short counts each time it starts or restarts"],
  reach: ["첫 장면을 넘겨 실제로 본 조회", "Views that went past the first moments"],
  skip: ["조회 중 참여 조회가 되지 못한 비율 — 보지 않고 넘긴 몫으로 봅니다. 낮을수록 좋습니다", "Share of views that never became engaged views, read as swiped away. Lower is better"],
  watch: ["한 번 볼 때 평균으로 본 시간", "Average time watched per view"],
  pct: ["영상 길이 중 평균으로 본 비율", "Average share of the video watched"],
  saved: ["이 영상을 보고 구독한 수", "Subscribers gained from this video"],
};
const note = (k: keyof typeof NOTES, en: boolean, yt = false) => ((yt && NOTES_YT[k]) || NOTES[k])[en ? 1 : 0];

// ---- 읽을거리 (12/16) ----
//
// 그래프만 두면 무엇이 잘됐고 무엇이 약한지 읽는 몫이 보는 사람에게 간다. 그래프에 그린 값에서 규칙으로 문장을 만들어
// (lib/channel-insight-notes.ts) 줄마다 갈래 이름을 앞에 둔다. 문장 속 "#번호"는 그 게시물을 여는 버튼다.
const NOTE_KIND: Record<InsightNoteKind, { ko: string; en: string; color: string }> = {
  good: { ko: "잘된 것", en: "Worked", color: "text-accent" },
  weak: { ko: "약한 것", en: "Weak", color: "text-warn" },
  trend: { ko: "달라진 것", en: "Changed", color: "text-ink-soft" },
  try: { ko: "해 볼 것", en: "Try next", color: "text-ink-soft" },
};

const HIGHLIGHT_TEST = new RegExp(HIGHLIGHT_RE.source);

function NoteText({ text, posts, onOpen }: { text: string; posts: InsightPostView[]; onOpen: (p: InsightPostView) => void }) {
  // 형광펜(==…==)이 있으면 칠한 조각마다 칩을 그린다 — 번호 칩이 칠 안에 있어도 된다
  if (HIGHLIGHT_TEST.test(text)) return <HighlightText text={text} render={(s) => <NoteText text={s} posts={posts} onOpen={onOpen} />} />;
  // 잇따른 번호("#4·#5·#7")는 "·" 대신 칩 사이 간격으로 구분하고, 한 덩어리로 묶어 줄 끝에서 갈리지 않게 한다.
  // 칩 사이 12px에 칩 폭 32px로 칩마다 누르는 자리 44px가 서로 겹치지 않는다
  const runs: (string | InsightPostView[])[] = [];
  for (const part of text.split(/(#\d+)/)) {
    const m = part.match(/^#(\d+)$/);
    const p = m ? posts.find((x) => x.n === Number(m[1])) : undefined;
    const last = runs[runs.length - 1];
    if (p) {
      if (Array.isArray(last)) last.push(p);
      else runs.push([p]);
    } else if (part === "·" && Array.isArray(last)) continue; // 번호 사이 "·" — 문장은 "#4·#5"처럼만 쓴다
    else if (part) runs.push(part);
  }
  return (
    <>
      {runs.map((run, i) =>
        typeof run === "string" ? (
          // "11.2–15.2"가 줄 끝에서 갈리지 않게 범위 기호 앞뒤를 붙인다
          // 칩 바로 뒤 ")을"·"은"이 다음 줄로 떨어지지 않게 칩에 붙인다
          <span key={i}>{(typeof runs[i - 1] === "object" ? "\u2060" : "") + run.replace(/–/g, "\u2060–\u2060")}</span>
        ) : (
          <span key={i} className="mx-0.5 inline-flex gap-3 whitespace-nowrap align-[1px]">
            {run.map((p) => (
              <button
                key={p.n}
                type="button"
                data-post={p.code}
                onClick={() => onOpen(p)}
                aria-label={`#${p.n} ${captionTitle(p.caption.split("\n")[0])}`}
                className="hit inline-flex h-6 min-w-8 cursor-pointer items-center justify-center rounded-sm border border-line-strong bg-panel2 px-1.5 font-mono text-xs text-ink transition-colors duration-150 hover:border-ink-soft"
              >
                #{p.n}
              </button>
            ))}
          </span>
        ),
      )}
    </>
  );
}

function NoteRows({ notes, posts, en, onOpen }: { notes: InsightNote[]; posts: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {notes.map((x) => (
        <li key={x.kind} className="flex flex-col gap-1 border-b border-line py-2.5 first:pt-0 last:border-b-0 last:pb-0 sm:flex-row sm:gap-4">
          <span className={`flex-none text-sm font-medium sm:w-20 ${NOTE_KIND[x.kind].color}`}>{en ? NOTE_KIND[x.kind].en : NOTE_KIND[x.kind].ko}</span>
          <span className="min-w-0 text-sm leading-[1.7] text-ink-soft">
            <NoteText text={en ? x.en : x.ko} posts={posts} onOpen={onOpen} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 값에서 읽은 문장은 그 값을 그린 그래프·표 바로 아래에 둔다 — 한 판에 모으면 문장과 그래프를 오가며 맞춰 봐야 했다 (12/16) */
/** basis — 릴스가 적을 때 몇 편·언제 올린 값인지 (lib/channel-insight-notes.ts, 짧은 기간으로 단정하지 않으려고) */
function NoteBlock({ notes, posts, en, onOpen, basis }: { notes: InsightNote[]; posts: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void; basis?: { ko: string; en: string } }) {
  if (!notes.length) return null;
  return (
    <div className="mt-2 flex flex-col gap-3 border-t border-line pt-5">
      <h3 className="m-0 text-sm font-medium text-ink">{en ? "What the numbers say" : "값에서 읽은 것"}</h3>
      <NoteRows notes={notes} posts={posts} en={en} onOpen={onOpen} />
      {basis && <InfoNote>{en ? basis.en : basis.ko}</InfoNote>}
    </div>
  );
}

const youngNote = (young: number[], en: boolean) =>
  young.length
    ? en
      ? `${young.map((n) => `#${n}`).join(", ")} ${young.length > 1 ? "were" : "was"} posted under 3 days ago, so ${young.length > 1 ? "their" : "its"} values are still changing`
      : `${young.map((n) => `#${n}`).join("·")}${fixJosa("은", young[young.length - 1])} 올린 지 3일이 안 돼 값이 아직 바뀝니다`
    : undefined;

// ---- 탭 ----

/** 기준일 — 탭 줄 오른쪽에 둔다 (components/view-tabs.tsx `aside`). 좁은 화면은 날짜만 */
// ---- 구글 검색 ----

/** 날짜별 검색 노출 — 7일 치가 쌓인 뒤부터. 클릭은 막대 위 민트 점 */
function SearchDays({ days, en }: { days: SearchDay[]; en: boolean }) {
  return (
    <Measured minH={180}>
      {(W) => {
        const last = days.slice(W < 400 ? -14 : -28);
        const max = niceMax(Math.max(1, ...last.map((d) => d.impressions)));
        const L = 36;
        const R = 10;
        const T = 14;
        const B = 26;
        const H = W < 400 ? 170 : 200;
        const bw = (W - L - R) / last.length;
        const every = bw < 26 ? Math.ceil(26 / bw) : 1;
        const y = (n: number) => T + (H - T - B) * (1 - n / max);
        const ticks = [0, 0.5, 1].map((f) => Math.round(max * f));
        return (
          <Svg w={W} h={H} label={`${en ? "Search impressions by day" : "날짜별 검색 노출"}: ${last.map((d) => `${d.date} ${d.impressions}`).join(", ")}`}>
            {ticks.map((n) => (
              <g key={n}>
                <line x1={L} x2={W - R} y1={y(n)} y2={y(n)} stroke={GRID} />
                <Txt num x={L - 8} y={y(n) + 4} textAnchor="end" className="fill-muted">
                  {fmtNum(n)}
                </Txt>
              </g>
            ))}
            {last.map((d, i) => {
              const cx = L + bw * i + bw / 2;
              const w = Math.max(3, Math.min(28, bw - (bw < 20 ? 3 : 8)));
              return (
                <g key={d.date}>
                  {d.impressions > 0 && (
                    <path d={colPath(cx - w / 2, y(0), w, y(d.impressions))} fill={AXIS}>
                      <desc>{`${d.date} ${en ? "impressions" : "노출"} ${fmtNum(d.impressions)} · ${en ? "clicks" : "클릭"} ${fmtNum(d.clicks)}`}</desc>
                    </path>
                  )}
                  {d.clicks > 0 && <circle cx={cx} cy={y(d.impressions) - 7} r={3.5} fill="var(--color-accent)" />}
                  {(last.length - 1 - i) % every === 0 && (
                    <Txt x={cx} y={H - 8} textAnchor="middle">
                      {W < 400 || bw < 44 ? String(Number(d.date.slice(8))) : tick(d.date)}
                    </Txt>
                  )}
                </g>
              );
            })}
          </Svg>
        );
      }}
    </Measured>
  );
}

/** 검색어·게시물 목록 — 이름 칸 하나와 숫자 칸 셋. 칸은 세로선으로 나눈다 */
function SearchTable({ title, head, rows, en }: { title: string; head: string; rows: { key: string; name: ReactNode; s: SearchSums }[]; en: boolean }) {
  const TH = "border-l border-line px-2 py-2 text-center text-xs font-normal text-muted whitespace-nowrap";
  const TD = "border-l border-line px-2 py-2.5 text-center font-mono text-sm tabular-nums whitespace-nowrap align-middle";
  return (
    <section className="min-w-0">
    <h3 className="mb-2 text-sm font-medium text-ink">{title}</h3>
    <table className="w-full table-fixed border-collapse border-y border-line-strong">
      <colgroup>
        <col />
        <col className="w-[52px] sm:w-[72px]" />
        <col className="w-[52px] sm:w-[72px]" />
        <col className="w-[52px] sm:w-[72px]" />
      </colgroup>
      <thead>
        <tr className="border-b border-line bg-panel2">
          <th className="px-2 py-2 text-center text-xs font-normal text-muted">{head}</th>
          {(["impressions", "clicks", "position"] as const).map((k) => (
            <th key={k} className={TH}>
              <span data-tip={SEARCH_TIP[k][en ? 1 : 0]} className={TIP_LABEL}>
                {SEARCH_NAME[k][en ? 1 : 0]}
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-b border-line">
            <td className="min-w-0 px-2 py-2.5 text-sm text-ink [overflow-wrap:anywhere]">{r.name}</td>
            <td className={TD}>{fmtNum(r.s.impressions)}</td>
            <td className={TD}>{fmtNum(r.s.clicks)}</td>
            <td className={TD}>{r.s.position !== undefined ? r.s.position.toFixed(1) : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </section>
  );
}

const SEARCH_NAME = {
  impressions: ["노출", "Impr."],
  clicks: ["클릭", "Clicks"],
  position: ["순위", "Rank"],
} as const;
const SEARCH_TIP = {
  impressions: ["구글 검색 결과에 나온 횟수", "Times shown in Google Search results"],
  clicks: ["검색 결과에서 눌린 횟수", "Times clicked from Google Search results"],
  position: ["검색 결과에서 평균 몇 번째에 나왔나 (작을수록 위)", "Average position in results (lower is higher up)"],
} as const;

function SearchPanel({ search, posts, en, onOpen }: { search: ChannelSearch; posts: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void }) {
  const w = search.window;
  const ctr = ctrOf(w);
  // 값이 28일보다 짧게 쌓였으면 쌓인 첫날부터라고 적는다 — 28일이라고만 적으면 비어 있는 날까지 센 것처럼 읽힌다
  const first = search.days[0]?.date;
  const from = first && first > w.from ? first : w.from;
  const sinceNote = en ? `${tick(from)}–${tick(w.to)}${from === w.from ? " · 28 days" : ""}` : `${tick(from)}–${tick(w.to)}${from === w.from ? " 28일" : " 값"}`;
  const byCode = new Map(posts.map((p) => [p.code, p]));
  const pageRows = search.pages.map((pg) => {
    const p = pg.code ? byCode.get(pg.code) : undefined;
    const name = p ? (
      <button type="button" data-post={p.code} onClick={() => onOpen(p)} className="hit relative flex min-w-0 items-baseline gap-1.5 text-left text-ink hover:text-accent focus-visible:outline-2 focus-visible:outline-accent">
        <span className="flex-none font-mono text-xs text-muted">#{p.n}</span>
        <span className="line-clamp-2 min-w-0">{captionTitle(en ? (p.captionEn ?? p.caption) : p.caption)}</span>
      </button>
    ) : pg.code ? (
      <span className="text-muted">{en ? "Other post" : "다른 게시물"}</span>
    ) : (
      <span>{en ? "Profile" : "프로필"}</span>
    );
    return { key: pg.url, name, s: pg };
  });
  const kpi: [string, string, string, ReactNode?][] = [
    [en ? "Impressions" : "노출", SEARCH_TIP.impressions[en ? 1 : 0], fmtNum(w.impressions)],
    [en ? "Clicks" : "클릭", SEARCH_TIP.clicks[en ? 1 : 0], fmtNum(w.clicks), ctr !== undefined ? (en ? `CTR ${ctr}%` : `클릭률 ${ctr}%`) : undefined],
    [en ? "Avg. rank" : "평균 순위", SEARCH_TIP.position[en ? 1 : 0], w.position !== undefined ? w.position.toFixed(1) : "—"],
  ];
  return (
    <Panel title={en ? "Google Search" : "구글 검색"} note={sinceNote} edged>
      <div className="grid grid-cols-3 border-y border-line">
        {kpi.map(([name, tip, v, sub], i) => (
          <div key={name} className={`flex min-w-0 flex-col gap-1 py-2.5 ${i ? "border-l border-line px-3 sm:px-4" : "pr-3"}`}>
            <span className="text-xs text-muted">
              <span data-tip={tip} className={TIP_LABEL}>
                {name}
              </span>
            </span>
            <span className="font-mono text-lg font-bold text-ink">{v}</span>
            {sub && <span className="text-xs text-muted">{sub}</span>}
          </div>
        ))}
      </div>
      {search.days.length >= 7 && <SearchDays days={search.days} en={en} />}
      {(search.queries.length > 0 || pageRows.length > 0) && (
        <div className="grid gap-x-8 gap-y-8 [grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr))]">
          {search.queries.length > 0 && (
            <SearchTable title={en ? "Top search terms" : "많이 나온 검색어"} head={en ? "Search term" : "검색어"} rows={search.queries.slice(0, 10).map((q) => ({ key: q.query, name: q.query, s: q }))} en={en} />
          )}
          {pageRows.length > 0 && (
            <SearchTable title={en ? "Shown in search" : "검색에 나온 곳"} head={en ? "Post" : "게시물"} rows={pageRows.slice(0, 10)} en={en} />
          )}
        </div>
      )}
    </Panel>
  );
}

export function InsightsAsOf({ updatedAt, platform }: { updatedAt: string; platform?: InsightPlatform }) {
  const { lang } = useLang();
  const d = md(kstDay(updatedAt));
  // 유튜브는 값이 굳은 사흘 전 날까지만 적는다 (scripts/channel-insights-youtube.ts)
  const yt = platform === "youtube";
  return lang === "en" ? (
    <>
      As of {d}
      <span>{yt ? " · values up to 3 days ago" : " · last 2 days still counting"}</span>
    </>
  ) : (
    <>
      {d} 기준
      <span>{yt ? " · 사흘 전까지의 값" : " · 최근 2일은 집계 중"}</span>
    </>
  );
}

export function ChannelInsights({ channel, data: raw, known }: { channel: string; data: InsightsView; known?: Pick<ChannelPostRef, "permalink" | "postedAt" | "n">[] }) {
  const { lang } = useLang();
  // 관리자가 방금 숨긴 게시물은 방문자 화면의 그래프·카드에서 뺀다 (components/live-hidden.tsx)
  const live = useLiveHidden();
  const admin = usePrivate() != null;
  const data = admin ? raw : { ...raw, posts: raw.posts.filter((p) => !live.cpost.has(`${channel}/${p.code}`)) };
  const en = lang === "en";
  const t = data.platform === "youtube" ? YT : IG;
  const w = data.week;
  const colored = data.posts.filter((p) => p.color).sort((a, b) => a.n - b.n);
  // 1,000 재생당 반응은 30일 안 게시물을 모두 세운다 — 색이 있는 최근 4개만 세우던 때는 앞 게시물을 볼 수 없었다 (12/16). 앞 것은 회색
  const allByN = [...data.posts].sort((a, b) => a.n - b.n);
  const latestDay = data.posts.map((p) => p.latestDay).sort().at(-1) ?? kstDay(data.updatedAt);
  const reelsBoth = data.posts.filter((p) => p.type === "reel" && p.latest.skipRate !== undefined && p.latest.avgWatch !== undefined);
  const with7 = data.posts.filter((p) => p.reach7 !== undefined);
  const followerDays = data.days.filter((d) => d.followers !== undefined);
  const hasLines = colored.some((p) => p.series.filter((s) => s.views !== undefined).length >= 2);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  const cohorts = buildCohorts(data);
  const captionOf = (p: InsightPostView) => (en ? (p.captionEn ?? p.caption) : p.caption).split("\n")[0];
  const open = (p: InsightPostView) => {
    const m = postMedia(p, captionOf(p));
    const vid = `${channel}/${p.code}`;
    setMedia(m && p.code && !live.cpost.has(vid) ? { ...m, share: shareCpostPath(vid) } : m);
  };

  // 카드의 3초 이탈·평균 시청 색 — 릴스가 둘 이상일 때 가장 좋은 값은 민트, 가장 나쁜 값은 주황
  const tone: Record<string, "good" | "bad" | undefined> = {};
  const reels = data.posts.filter((p) => p.type === "reel");
  const mark = (key: string, get: (p: InsightPostView) => number | undefined, lowIsGood: boolean) => {
    const xs = reels.filter((p) => get(p) !== undefined).sort((a, b) => (get(a) ?? 0) - (get(b) ?? 0));
    if (xs.length < 2) return;
    tone[`${key}-${(lowIsGood ? xs[0] : xs[xs.length - 1]).code}`] = "good";
    tone[`${key}-${(lowIsGood ? xs[xs.length - 1] : xs[0]).code}`] = "bad";
  };
  mark("skip", (p) => p.latest.skipRate, true);
  mark("watch", (p) => p.latest.avgWatch, false);

  // 기간 버튼 (12/19) — 누적·최근 30일·최근 7일. 숫자 칸과 게시물별 값이 같은 기간을 따른다
  const [period, setPeriod] = useState<InsightPeriod>("7");
  const periodName = (k: InsightPeriod) => (k === "all" ? (en ? "All time" : "누적") : en ? `Last ${k} days` : `최근 ${k}일`);
  const saves1k = per1k(w.saves, w.views);
  const fFirst = followerDays[0]?.followers;
  const fLast = followerDays[followerDays.length - 1]?.followers;
  const pw = data.prevWeek;
  const kpiTip = t.yt ? (["views7", "minutes7", "subs7", "engaged7", "followers"] as const) : (["views7", "reach7", "saves7", "engaged7", "followers"] as const);
  const net = w.subsGained !== undefined ? w.subsGained - (w.subsLost ?? 0) : undefined;
  const reacted = t.yt ? (w.likes ?? 0) + (w.comments ?? 0) + (w.shares ?? 0) : undefined;
  const pReacted = t.yt && pw ? (pw.likes ?? 0) + (pw.comments ?? 0) + (pw.shares ?? 0) : undefined;
  const followerKpi: [string, string, number | undefined, ReactNode, number | undefined] = [
    tw(t.followers, false),
    tw(t.followers, true),
    data.followers,
    followerDays.length >= 2 && fFirst !== undefined && fLast !== undefined
      ? en
        ? `${fLast - fFirst >= 0 ? "+" : ""}${fLast - fFirst} · since ${md(followerDays[0].date)}`
        : `${fLast - fFirst >= 0 ? "+" : ""}${fLast - fFirst} · ${md(followerDays[0].date)}부터`
      : en
        ? `tracking since ${md(kstDay(data.updatedAt))}`
        : `${md(kstDay(data.updatedAt))}부터 기록`,
    undefined,
  ];
  const ytKpis: [string, string, number | undefined, ReactNode, number | undefined][] = [
    ["7일 조회", "7-day views", w.views, w.engagedViews !== undefined ? (en ? `engaged ${fmtNum(w.engagedViews)}` : `참여 조회 ${fmtNum(w.engagedViews)}`) : undefined, pw?.views],
    ["시청 시간", "Watch time", w.minutes !== undefined ? Math.round(w.minutes) : undefined, en ? "minutes" : "분", pw?.minutes],
    ["구독 증감", "Subscribers", net, en ? `+${w.subsGained ?? 0} · −${w.subsLost ?? 0}` : `+${w.subsGained ?? 0} · −${w.subsLost ?? 0}`, undefined],
    ["반응", "Reactions", reacted, en ? `likes ${w.likes ?? "—"} · comments ${w.comments ?? "—"} · shares ${w.shares ?? "—"}` : `좋아요 ${w.likes ?? "—"} · 댓글 ${w.comments ?? "—"} · 공유 ${w.shares ?? "—"}`, pReacted],
    followerKpi,
  ];
  const igKpis: [string, string, number | undefined, ReactNode, number | undefined][] = [
    ["7일 조회", "7-day views", w.views, en ? "reels, posts and stories" : "릴스·게시물·스토리 합", pw?.views],
    ["도달한 계정", "Accounts reached", w.reach, en ? "unique accounts" : "중복 없이", pw?.reach],
    [
      "저장",
      "Saves",
      w.saves,
      saves1k !== undefined ? (
        en ? (
          <span>
            <b className="font-medium text-accent">{saves1k}</b> per 1,000 views
          </span>
        ) : (
          // 숫자에 단위를 붙인다 — 줄이 꺾여 "15.8"만 따로 남으면 비율(%)로 읽혔다 (12/16)
          <span>
            1,000 조회당 <b className="whitespace-nowrap font-medium text-accent">{saves1k}개</b>
          </span>
        )
      ) : undefined,
      pw?.saves,
    ],
    ["반응한 계정", "Accounts engaged", w.engaged, en ? `likes ${w.likes ?? "—"} · shares ${w.shares ?? "—"}` : `좋아요 ${w.likes ?? "—"} · 공유 ${w.shares ?? "—"}`, pw?.engaged],
    followerKpi,
  ];
  // 최근 30일은 계정 합(밤 실행이 7일 합과 같은 값을 30일로 묻는다), 누적은 기록한 게시물을 더한 값 — 계정 전체 누적은 플랫폼이 주지 않는다
  const m = data.month;
  const tot = data.total;
  const nPosts = data.totalPosts ?? data.posts.length;
  const sumNote = en ? `${nPosts} posts summed` : `게시물 ${nPosts}개 합`;
  const monthKpis: [string, string, number | undefined, ReactNode, number | undefined][] = t.yt
    ? [
        ["30일 조회", "30-day views", m?.views, m?.engagedViews !== undefined ? (en ? `engaged ${fmtNum(m.engagedViews)}` : `참여 조회 ${fmtNum(m.engagedViews)}`) : undefined, undefined],
        ["시청 시간", "Watch time", m?.minutes !== undefined ? Math.round(m.minutes) : undefined, en ? "minutes" : "분", undefined],
        ["구독 증감", "Subscribers", m?.subsGained !== undefined ? m.subsGained - (m.subsLost ?? 0) : undefined, m ? `+${m.subsGained ?? 0} · −${m.subsLost ?? 0}` : undefined, undefined],
        ["반응", "Reactions", m ? (m.likes ?? 0) + (m.comments ?? 0) + (m.shares ?? 0) : undefined, m ? (en ? `likes ${m.likes ?? "—"} · comments ${m.comments ?? "—"}` : `좋아요 ${m.likes ?? "—"} · 댓글 ${m.comments ?? "—"}`) : undefined, undefined],
        followerKpi,
      ]
    : [
        ["30일 조회", "30-day views", m?.views, en ? "reels, posts and stories" : "릴스·게시물·스토리 합", undefined],
        ["도달한 계정", "Accounts reached", m?.reach, en ? "unique accounts" : "중복 없이", undefined],
        ["저장", "Saves", m?.saves, per1k(m?.saves, m?.views) !== undefined ? (en ? `${per1k(m?.saves, m?.views)} per 1,000 views` : `1,000 조회당 ${per1k(m?.saves, m?.views)}개`) : undefined, undefined],
        ["반응한 계정", "Accounts engaged", m?.engaged, m ? (en ? `likes ${m.likes ?? "—"} · shares ${m.shares ?? "—"}` : `좋아요 ${m.likes ?? "—"} · 공유 ${m.shares ?? "—"}`) : undefined, undefined],
        followerKpi,
      ];
  const allKpis: [string, string, number | undefined, ReactNode, number | undefined][] = t.yt
    ? [
        ["누적 조회", "Total views", tot.views, sumNote, undefined],
        ["참여 조회", "Engaged views", tot.engagedViews, sumNote, undefined],
        ["구독 늘린 수", "Subscribers gained", tot.subsGained, en ? "from videos" : "영상에서", undefined],
        ["반응", "Reactions", (tot.likes ?? 0) + (tot.comments ?? 0) + (tot.shares ?? 0), en ? `likes ${tot.likes ?? 0} · comments ${tot.comments ?? 0}` : `좋아요 ${tot.likes ?? 0} · 댓글 ${tot.comments ?? 0}`, undefined],
        followerKpi,
      ]
    : [
        ["누적 조회", "Total views", tot.views, sumNote, undefined],
        ["도달 합", "Reach summed", tot.reach, en ? "same account counted per post" : "게시물마다 따로 센 합", undefined],
        ["저장", "Saves", tot.saves, per1k(tot.saves, tot.views) !== undefined ? (en ? `${per1k(tot.saves, tot.views)} per 1,000 views` : `1,000 조회당 ${per1k(tot.saves, tot.views)}개`) : undefined, undefined],
        ["반응", "Reactions", tot.interactions, en ? `likes ${tot.likes ?? 0} · shares ${tot.shares ?? 0}` : `좋아요 ${tot.likes ?? 0} · 공유 ${tot.shares ?? 0}`, undefined],
        followerKpi,
      ];
  // 칸 말풍선도 기간을 따른다 — 7일 문장을 30일로 바꾸고, 누적은 게시물을 더한 값이라 따로 쓴다
  const ALL_TIPS: [string, string][] = t.yt
    ? [
        ["기록한 영상의 조회 합", "Views of tracked videos, summed"],
        ["기록한 영상의 참여 조회 합", "Engaged views of tracked videos, summed"],
        ["기록한 영상을 보고 구독한 수의 합", "Subscribers gained from tracked videos"],
        ["기록한 영상이 받은 좋아요, 댓글, 공유의 합", "Likes, comments and shares on tracked videos"],
      ]
    : [
        ["기록한 게시물의 재생·조회 합. 스토리는 빠집니다", "Plays and views of tracked posts, summed. Stories are not included"],
        ["게시물마다 본 계정 수를 더한 값. 같은 계정이 여러 게시물을 보면 여러 번 셉니다", "Accounts reached per post, added up. One account that saw several posts counts several times"],
        ["기록한 게시물이 저장된 횟수의 합", "Saves on tracked posts"],
        ["기록한 게시물의 좋아요, 댓글, 공유, 저장 합", "Likes, comments, shares and saves on tracked posts"],
      ];
  const kpiNote = (i: number) => {
    const base = note(kpiTip[i], en, t.yt);
    if (period === "7" || kpiTip[i] === "followers") return base;
    if (period === "30") return base.replace("최근 7일", "최근 30일").replace("last 7 days", "last 30 days");
    return ALL_TIPS[i][en ? 1 : 0];
  };
  const kpis = period === "all" ? allKpis : period === "30" ? monthKpis : t.yt ? ytKpis : igKpis;
  // 게시물별 값 — 기간을 고르면 그 기간에 늘어난 값만. 평균 시청·이탈은 빼서 구할 수 없어 누적에서만 보인다
  const tablePosts = period === "all" ? data.posts : data.posts.map((p) => ({ ...p, latest: p.gain[period] ?? {} }));

  const { notes: allNotes, young, basis } = insightNotes(data);
  // 다음에 할 것이 있으면 규칙의 "해 볼 것"은 그 판이 대신한다
  const notes = data.plan ? allNotes.filter((x) => x.kind !== "try") : allNotes;
  // 넘긴 비율·평균 시청을 읽은 문장은 산점도 아래, 산점도가 아직 없으면(릴스 5편 미만) 게시물별 표 아래에. 시기별 변화는 게시물별 표 아래
  const showScatter = reelsBoth.length >= 5;
  const scatterNotes = showScatter ? notes.filter((x) => x.kind !== "trend") : [];
  const tableNotes = showScatter ? notes.filter((x) => x.kind === "trend") : notes;

  const hover = useHoverTip();
  const [hot, setHot] = useState<string | null>(null);
  // 이 탭이 보일 때만(숨은 탭은 폭 0) 왼쪽 칸에 번호 목록을 띄운다
  const [rootRef, rootW] = useWidth<HTMLDivElement>();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById("channel-aside")), []);
  return (
    <TermsCtx.Provider value={t}>
    {/* 게시물을 가리키는 자리(번호 칩·점·막대·표 줄, data-post)에 마우스를 올리면 왼쪽 번호별 게시물 목록의 같은 줄 바탕을 바꾼다 —
        넓은 화면에서 표·그래프의 번호가 어느 게시물인지 목록과 맞춰 보게 (12/16, 처음엔 게시물별 값 표에만 있었다) */}
    <div
      ref={rootRef}
      className="flex flex-col gap-6"
      {...hover.handlers}
      onMouseOver={(e) => setHot((e.target as Element).closest?.("[data-post]")?.getAttribute("data-post") ?? null)}
      onMouseLeave={() => setHot(null)}
    >
      <HoverBubble tip={hover.tip} />
      {slot && rootW > 0 && data.posts.length > 0 && createPortal(<PostKey posts={data.posts} en={en} onOpen={open} hot={hot} />, slot)}
      <SubBar
        control={
          <div role="group" aria-label={en ? "Period" : "기간"} className={SEG_WRAP}>
            {INSIGHT_PERIODS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={period === k}
                onClick={() => {
                  setPeriod(k);
                  track("sort", { tab: "insights", value: `period:${k}` });
                }}
                className={segBtn(period === k)}
              >
                {periodName(k)}
              </button>
            ))}
          </div>
        }
        info={<InsightsAsOf updatedAt={data.updatedAt} platform={data.platform} />}
      />
      {/* 좁은 화면은 두 칸씩, 칸 수가 홀수면 마지막 칸은 한 줄 전체. 넓은 화면은 다섯 칸이면 위 셋·아래 둘 — 한 줄에 다섯을 두던 때는 칸이 128px라 설명과 "지난 7일보다" 줄이 두 줄로 꺾였다 */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-6">
        {kpis.map(([ko, enL, n, d, prev], i) => {
          // 7일 전에 읽은 7일 합과 비교한다 — 값이 쌓이기 전에는 그리지 않는다
          const diff = n !== undefined && prev ? Math.round(((n - prev) / prev) * 100) : undefined;
          return (
            <div key={ko} className={`flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-panel px-3 py-3 sm:px-4 sm:py-3.5 ${kpis.length % 2 === 1 && i === kpis.length - 1 ? "col-span-2" : "col-span-1"} ${kpis.length === 5 && i >= 3 ? "md:col-span-3" : kpis.length === 4 ? "md:col-span-3" : "md:col-span-2"}`}>
              <span className="text-sm text-muted">
                <span data-tip={kpiNote(i)} className={TIP_LABEL}>
                  {en ? enL : ko}
                </span>
              </span>
              <span className="font-mono text-xl font-bold text-ink">{n === undefined ? "—" : fmtNum(n)}</span>
              {/* " · "로 나눈 덩어리째 줄을 넘긴다 — "+6"이나 숫자 하나만 다음 줄로 떨어지지 않게 */}
              {d && (
                <span className="flex flex-wrap gap-x-1 text-xs text-muted">
                  {typeof d === "string"
                    ? d.split(" · ").map((t, ti, all) => (
                        <span key={ti} className="inline-block">{ti < all.length - 1 ? `${t} ·` : t}</span>
                      ))
                    : d}
                </span>
              )}
              {diff !== undefined && (
                <span className={`font-mono text-xs ${diff > 0 ? "text-accent" : diff < 0 ? "text-warn" : "text-muted"}`}>
                  {en ? `${diff > 0 ? "+" : ""}${diff}% vs prior week` : `지난 7일보다 ${diff > 0 ? "+" : ""}${diff}%`}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {data.plan && (
        <Panel title={en ? "What to do next" : "다음에 할 것"} note={en ? `Suggested on ${data.plan.at}` : `${data.plan.at}에 쓴 제안`}>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {data.plan.items.map((x, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-[3px] flex h-5 w-5 flex-none items-center justify-center rounded-full bg-accent font-mono text-2xs font-bold text-bg" aria-hidden>
                  {i + 1}
                </span>
                <span className="min-w-0 text-sm leading-[1.7] text-ink">
                  <NoteText text={en ? x.en : x.ko} posts={data.posts} onOpen={open} />
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      {/* 유튜브는 굳기 전 지금 값을 따로 판에 — 아래 표는 사흘 전까지의 확정값이다 (components/channel-live-now.tsx) */}
      {data.platform === "youtube" && known && (
        <LiveNow channel={channel} known={known} colors={Object.fromEntries(data.posts.filter((p) => p.color).map((p) => [p.code, p.color as number]))} />
      )}
      {(data.posts.length > 0 || cohorts.length > 0 || hasLines) && (
      <Group label={en ? "Posts" : "게시물"}>
      {data.posts.length > 0 && (
        <Panel title={en ? "Each post" : "게시물별 값"} note={[
            period === "all" ? (en ? `Values as of ${md(latestDay)}` : `${md(latestDay)} 기준 값`) : en ? `Gained in the ${periodName(period).toLowerCase()} to ${md(latestDay)}` : `${md(latestDay)}까지 ${periodName(period)} 동안 늘어난 값`,
            youngNote(young, en),
          ].filter(Boolean).join(" · ")}>
<PostTable posts={tablePosts} tone={period === "all" ? tone : {}} en={en} onOpen={open} rates={period === "all"} />
          <NoteBlock notes={tableNotes} posts={data.posts} en={en} onOpen={open} basis={scatterNotes.length ? undefined : basis} />
        </Panel>
      )}
      {cohorts.length > 0 && (
        <Panel
          title={en ? `${tw(t.reel, true)}s by week posted: cumulative ${t.yt ? "views" : "plays"}` : `올린 주별 ${tw(t.reel, false)} 누적 ${tw(t.plays, false)}`}
          note={en ? "Empty: that day hasn't come yet, or it was before tracking began" : "빈 칸: 아직 그날째가 안 됐거나 기록을 시작하기 전"}
          edged
        >
          <CohortTable cohorts={cohorts} en={en} onOpen={open} />
        </Panel>
      )}
      {hasLines && (
        <Panel title={en ? `Cumulative ${t.yt ? "views" : "plays"} by days since posting` : `올린 뒤 며칠째 누적 ${tw(t.plays, false)}`}>
          <CumulativeViews posts={colored} en={en} />
        </Panel>
      )}
      </Group>
      )}
      {(showScatter || allByN.length > 0) && (
      <Group label={en ? `${tw(t.reel, true)}s: watching` : `${tw(t.reel, false)} 시청`}>
      {showScatter && (
        <Panel title={en ? `${tw(t.reel, true)}s: ${t.yt ? "swiped away" : "skip rate"} and watch time` : `${tw(t.reel, false)} ${tw(t.skip, false)}과 평균 시청`}>
<SkipWatchScatter reels={reelsBoth} en={en} onOpen={open} notes={<NoteBlock notes={scatterNotes} posts={data.posts} en={en} onOpen={open} basis={basis} />} />
        </Panel>
      )}
      {allByN.length > 0 && (
        <Panel
          title={en ? `Reactions per 1,000 ${t.yt ? "views" : "plays"}` : `1,000 ${tw(t.plays, false)}당 반응`}
          note={
            en
              ? `Under 100 ${t.yt ? "views" : "plays"}: — · shared scale`
              : `${tw(t.plays, false)} 100 미만은 — · 네 칸 같은 눈금`
          }
          edged
        >
          <ReactionMultiples posts={allByN} en={en} />
        </Panel>
      )}
      </Group>
      )}
      {(data.days.some((d) => d.reach !== undefined) || with7.length >= 20) && (
      <Group label={en ? "Account" : "계정"}>
      {data.days.some((d) => d.reach !== undefined) && (
        <Panel title={tw(followerDays.length >= 2 ? t.dayFollowTitle : t.dayTitle, en)} note={en ? "Mint tick: posting day" : "민트 눈금: 게시한 날"}>
          {followerDays.length >= 2 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: AXIS }} />
                {`${tw(t.dayValue, en)} · ${en ? "left axis" : "왼쪽 축"}`}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <svg aria-hidden width="16" height="8" viewBox="0 0 16 8">
                  <line x1="0" x2="16" y1="4" y2="4" stroke="var(--color-accent)" strokeWidth="2" />
                  <circle cx="8" cy="4" r="3" fill="var(--color-accent)" />
                </svg>
                {`${tw(t.followers, en)} · ${en ? "right axis" : "오른쪽 축"}`}
              </span>
            </div>
          )}
          <ReachColumns days={data.days} posts={data.posts} en={en} onOpen={open} />
        </Panel>
      )}
      {with7.length >= 20 && (
        <Panel title={en ? `${tw(t.reach7, true)} by weekday and time posted` : `올린 요일·시간대별 ${tw(t.reach7, false)}`}>
          <PostTimeMatrix posts={with7} en={en} />
        </Panel>
      )}
      </Group>
      )}
      {data.search && <SearchPanel search={data.search} posts={data.posts} en={en} onOpen={open} />}
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </div>
    </TermsCtx.Provider>
  );
}
