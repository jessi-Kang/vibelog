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
import { captionTitle } from "@/lib/caption-title";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useLang } from "./lang";
import { fmtNum } from "@/lib/format";
import { multiKind, type InsightPostView, type InsightsView } from "@/lib/channel-insights";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { shareCpostPath } from "./share";
import { POST_COVER, PlayMark, StackMark, postMedia, postMediaLabel } from "./channel-posts-grid";
import { useLiveHidden } from "./live-hidden";
import { usePrivate } from "./private-data";
import { InfoNote } from "./ui";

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

function Panel({ title, tag, note, children }: { title: ReactNode; tag?: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-panel p-3 sm:p-[18px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="m-0 text-base font-medium text-ink">{title}</h2>
        {tag && <span className="whitespace-nowrap rounded-full border border-line-strong px-2 text-2xs text-muted">{tag}</span>}
      </div>
      {children}
      {note && <InfoNote divided>{note}</InfoNote>}
    </section>
  );
}

const Grid2 = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))]">{children}</div>
);

// ---- 막대 ----

/** 날짜별 도달은 쌓인 날을 30일까지 그린다 — 7일만 그리던 때는 그 전 날이 쌓여 있어도 화면에서 볼 길이 없었다 (12/14) */
const REACH_DAYS = 30;

function ReachColumns({ days, posts, en }: { days: InsightsView["days"]; posts: InsightPostView[]; en: boolean }) {
  const last = days.filter((d) => d.reach !== undefined).slice(-REACH_DAYS);
  const byDay = new Map<string, InsightPostView[]>();
  for (const p of [...posts].reverse()) byDay.set(kstDay(p.postedAt), [...(byDay.get(kstDay(p.postedAt)) ?? []), p]);
  const max = niceMax(Math.max(...last.map((d) => d.reach ?? 0)));
  return (
    <Measured minH={250}>
      {(W) => {
        const H = W < 400 ? 200 : 250;
        const L = 44;
        const R = 10;
        const T = 30;
        const B = 30;
        const bw = (W - L - R) / last.length;
        // 칸이 좁으면 날짜는 몇 칸 걸러 적고, 막대 위 숫자는 빼고 툴팁으로만 둔다
        const every = bw < 26 ? Math.ceil(26 / bw) : 1;
        const y = (n: number) => T + (H - T - B) * (1 - n / max);
        const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
        return (
          <Svg w={W} h={H} label={`${en ? "Accounts reached by day" : "날짜별 도달한 계정"}: ${last.map((d) => `${md(d.date)} ${d.reach}`).join(", ")}`}>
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
              const w = Math.max(3, Math.min(36, bw - (bw < 20 ? 3 : 10)));
              const n = d.reach ?? 0;
              const ps = byDay.get(d.date) ?? [];
              return (
                <g key={d.date}>
                  {n > 0 && (
                    <path d={colPath(cx - w / 2, y(0), w, y(n))} fill={AXIS}>
                      <desc>{`${md(d.date)} ${en ? "accounts reached" : "도달한 계정"} ${fmtNum(n)}${ps.length ? ` · ${en ? "posted" : "게시"} ${ps.map((q) => `#${q.n}`).join(" ")}` : ""}`}</desc>
                    </path>
                  )}
                  {n >= max * 0.05 && bw >= 30 && (
                    <Txt num x={cx} y={y(n) - 6} textAnchor="middle">
                      {W < 400 ? compact(n) : fmtNum(n)}
                    </Txt>
                  )}
                  {(last.length - 1 - i) % every === 0 && (
                    <Txt x={cx} y={H - 8} textAnchor="middle">
                      {W < 400 || bw < 44 ? String(Number(d.date.slice(8))) : tick(d.date)}
                    </Txt>
                  )}
                  {ps.map((p, j) => (
                    <circle key={p.code} cx={cx - (ps.length - 1) * 6 + j * 12} cy={12} r={5} fill={colorOf(p)} stroke="var(--color-panel)" strokeWidth={2}>
                      <desc>{`#${p.n} ${en ? "posted this day" : "이날 게시"}`}</desc>
                    </circle>
                  ))}
                </g>
              );
            })}
          </Svg>
        );
      }}
    </Measured>
  );
}

const REACTIONS = [
  ["saved", "저장", "Saves"],
  ["shares", "공유", "Shares"],
  ["comments", "댓글", "Comments"],
  ["likes", "좋아요", "Likes"],
] as const;

function ReactionMultiples({ posts, en }: { posts: InsightPostView[]; en: boolean }) {
  const vals = REACTIONS.map(([k]) => posts.map((p) => per1k(p.latest[k], p.latest.views)));
  const known = vals.flat().filter((v): v is number => v !== undefined);
  // 네 칸이 같은 높이 자를 쓴다 — 칸끼리도 비교되게
  const gmax = Math.max(1, ...known) * 1.15;
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 sm:[grid-template-columns:repeat(auto-fit,minmax(130px,1fr))]">
      {REACTIONS.map(([k, ko, enName], mi) => (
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
                <Svg w={W} h={H} label={`${en ? `${enName} per 1,000 plays` : `1,000 재생당 ${ko}`}: ${posts.map((p, i) => `#${p.n} ${vals[mi][i] ?? "—"}`).join(", ")}`}>
                  <line x1={0} x2={W} y1={H - B} y2={H - B} stroke={AXIS} />
                  {posts.map((p, i) => {
                    const v = vals[mi][i];
                    const x0 = gap + i * (bw + gap);
                    const top = H - B - ((H - B - T) * (v ?? 0)) / gmax;
                    return (
                      <g key={p.code}>
                        {v !== undefined && v > 0 && (
                          <path d={colPath(x0, H - B, bw, top)} fill={colorOf(p)}>
                            <desc>{`#${p.n} · ${en ? `${enName} per 1,000 plays` : `1,000 재생당 ${ko}`} ${v}`}</desc>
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
      ))}
    </div>
  );
}

// ---- 값이 쌓이면 나오는 그래프 ----

function CumulativeViews({ posts, en }: { posts: InsightPostView[]; en: boolean }) {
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
          <Svg w={W} h={H} label={`${en ? "Cumulative plays by days since posting" : "올린 뒤 며칠째 누적 재생"}: ${lines.map((p) => `#${p.n} ${p.series.map((s) => `${s.age}${en ? "d" : "일째"} ${s.views ?? "—"}`).join(" ")}`).join(", ")}`}>
            {ticks.map((n) => (
              <g key={n}>
                <line x1={L} x2={W - R} y1={y(n)} y2={y(n)} stroke={GRID} />
                <Txt num x={L - 8} y={y(n) + 4} textAnchor="end" className="fill-muted">
                  {compact(n)}
                </Txt>
              </g>
            ))}
            {Array.from({ length: Math.floor(maxAge / step) + 1 }, (_, i) => i * step).map((a) => (
              <Txt key={a} x={x(a)} y={H - 8} textAnchor="middle">
                {a === 0 ? (en ? "day 0" : "0일") : String(a)}
              </Txt>
            ))}
            {lines.map((p) => {
              const pts = p.series.filter((s) => s.views !== undefined);
              return (
                <g key={p.code}>
                  <polyline points={pts.map((s) => `${x(s.age)},${y(s.views ?? 0)}`).join(" ")} fill="none" stroke={colorOf(p)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.map((s) => (
                    <circle key={s.age} cx={x(s.age)} cy={y(s.views ?? 0)} r={8} fill="transparent">
                      <desc>{`#${p.n} · ${en ? `day ${s.age}, ${fmtNum(s.views ?? 0)} plays so far` : `올린 뒤 ${s.age}일째 누적 재생 ${fmtNum(s.views ?? 0)}`}`}</desc>
                    </circle>
                  ))}
                </g>
              );
            })}
            {ends.map((e) => (
              <Txt key={e.p.code} x={e.x + 6} y={e.y + 4} className="fill-ink-soft" fontSize={12.5}>{`#${e.p.n}`}</Txt>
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
  good: { ko: "좋음", en: "Strong", tipKo: "3초 안에 덜 넘기고 오래 본 릴스", tipEn: "Fewer early skips and longer watch", color: "var(--color-accent)", soft: "rgba(94, 225, 195, 0.12)" },
  hook: { ko: "훅 약함", en: "Weak hook", tipKo: "초반에 많이 넘겼지만 남은 사람은 오래 본 릴스", tipEn: "Many skipped early, but those who stayed watched long", color: "var(--color-preview)", soft: "rgba(127, 176, 255, 0.10)" },
  body: { ko: "전개 약함", en: "Weak middle", tipKo: "초반은 버텼지만 중간에 나간 릴스", tipEn: "Held the first seconds, then people left", color: "var(--color-rest)", soft: "rgba(184, 166, 232, 0.10)" },
  both: { ko: "둘 다 약함", en: "Both weak", tipKo: "바로 넘기고 짧게 본 릴스", tipEn: "Skipped early and watched briefly", color: "var(--color-warn)", soft: "rgba(255, 180, 84, 0.10)" },
};
const QUAD_ORDER: Quad[] = ["good", "hook", "body", "both"];
const median = (xs: number[]) => {
  const a = [...xs].sort((m, n) => m - n);
  const h = Math.floor(a.length / 2);
  return Math.round((a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2) * 10) / 10;
};

function SkipWatchScatter({ reels, en, onOpen }: { reels: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void }) {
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
  const groups = QUAD_ORDER.map((q) => ({ q, items: pts.filter((d) => d.q === q).sort((m, n) => n.p.n - m.p.n) })).filter((g) => g.items.length);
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
          const fs = W < 400 ? 11.5 : 12.5;
          const quadRect: Record<Quad, [number, number, number, number]> = {
            good: [L, T, bx - L, by - T],
            hook: [bx, T, W - R - bx, by - T],
            body: [L, by, bx - L, H - B - by],
            both: [bx, by, W - R - bx, H - B - by],
          };
          // 눈금은 5·10 단위로 — 범위를 넷으로 나누면 59%·76%처럼 어중간한 값이 나왔다
          const step = x1 - x0 > 30 ? 10 : 5;
          const xt = Array.from({ length: Math.floor((x1 - x0) / step) + 1 }, (_, k) => Math.ceil(x0 / step) * step + k * step).filter((v) => v <= x1);
          return (
            <Svg w={W} h={H} label={`${en ? "Reels: 3-second skip rate and average watch time" : "릴스 3초 이탈과 평균 시청"}: ${pts.map((d) => `#${d.p.n} ${d.sx}% ${d.wy}${sec} ${en ? QUAD[d.q].en : QUAD[d.q].ko}`).join(", ")}`}>
              {QUAD_ORDER.map((q) => {
                const [qx, qy, qw, qh] = quadRect[q];
                const top = q === "good" || q === "hook";
                const left = q === "good" || q === "body";
                return (
                  <g key={q}>
                    <rect x={qx} y={qy} width={Math.max(0, qw)} height={Math.max(0, qh)} fill={QUAD[q].soft}>
                      <desc>{en ? QUAD[q].tipEn : QUAD[q].tipKo}</desc>
                    </rect>
                    {qw > 56 && qh > 24 && (
                      <Txt x={left ? qx + 8 : qx + qw - 8} y={top ? qy + 18 : qy + qh - 9} textAnchor={left ? "start" : "end"} fontSize={fs} style={{ fill: QUAD[q].color }}>
                        {en ? QUAD[q].en : QUAD[q].ko}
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
                <Txt key={v} num x={x(v)} y={H - B + 16} textAnchor="middle" className="fill-muted">{`${v}%`}</Txt>
              ))}
              <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke={AXIS} />
              {/* 기준선 — 값을 선 끝에 적는다 */}
              <line x1={bx} x2={bx} y1={T} y2={H - B} stroke="var(--color-line-strong)" strokeDasharray="4 4" />
              <line x1={L} x2={W - R} y1={by} y2={by} stroke="var(--color-line-strong)" strokeDasharray="4 4" />
              <Txt num x={W - R - 4} y={by - 5} textAnchor="end" className="fill-ink-soft" fontSize={11}>
                {`${en ? "median" : "기준"} ${ay}${sec}`}
                <desc>{en ? `Median average watch time of this channel's reels: ${ay}s` : `이 채널 릴스 평균 시청의 중앙값 ${ay}초`}</desc>
              </Txt>
              <Txt num x={bx + 5} y={T + 14} className="fill-ink-soft" fontSize={11}>
                {`${en ? "median" : "기준"} ${ax}%`}
                <desc>{en ? `Median 3-second skip rate of this channel's reels: ${ax}%` : `이 채널 릴스 3초 이탈의 중앙값 ${ax}%`}</desc>
              </Txt>
              {side ? (
                <>
                  <text x={14} y={(T + H - B) / 2} transform={`rotate(-90 14 ${(T + H - B) / 2})`} textAnchor="middle" fontSize={fs} className="fill-ink-soft font-medium">
                    {en ? "Avg watch (s) · higher is better" : "평균 시청(초) · 높을수록 좋음"}
                  </text>
                  <text x={(L + W - R) / 2} y={H - 6} textAnchor="middle" fontSize={fs} className="fill-ink-soft font-medium">
                    {en ? "Skipped within 3 seconds (%) · lower is better" : "3초 안에 넘긴 비율(%) · 낮을수록 좋음"}
                  </text>
                </>
              ) : (
                <>
                  <text x={L} y={T - 10} fontSize={fs} className="fill-ink-soft font-medium">
                    {en ? "Avg watch (s) · higher is better" : "평균 시청(초) · 높을수록 좋음"}
                  </text>
                  <text x={W - R} y={H - 4} textAnchor="end" fontSize={fs} className="fill-ink-soft font-medium">
                    {en ? "Skipped within 3 seconds (%) · lower is better" : "3초 안에 넘긴 비율(%) · 낮을수록 좋음"}
                  </text>
                </>
              )}
              {pts.map((d, i) => {
                const q = pos[i];
                // 조금 민 점은 선이 원 사이 티끌처럼 보여 긋지 않는다 — 원래 자리가 원에서 6px 넘게 벗어날 때만 (12/15)
                const moved = Math.hypot(q.cx - q.ox, q.cy - q.oy) > r + 6;
                return (
                  <g key={d.p.code}>
                    {moved && (
                      <>
                        <line x1={q.ox} y1={q.oy} x2={q.cx} y2={q.cy} stroke={QUAD[d.q].color} strokeOpacity={0.7} />
                        <circle cx={q.ox} cy={q.oy} r={2} fill={QUAD[d.q].color} />
                      </>
                    )}
                    <circle cx={q.cx} cy={q.cy} r={r} fill={QUAD[d.q].color} stroke="var(--color-panel)" strokeWidth={2}>
                      <desc>{`#${d.p.n} · ${en ? QUAD[d.q].en : QUAD[d.q].ko} · ${en ? "3s skip" : "3초 이탈"} ${d.sx}% · ${en ? "avg watch" : "평균 시청"} ${d.wy}${sec}`}</desc>
                    </circle>
                    <text x={q.cx} y={q.cy + 4} textAnchor="middle" fontSize={11.5} className="pointer-events-none fill-accent-ink font-mono font-bold">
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
      <h3 className="-mb-2 m-0 text-sm font-medium text-ink">{en ? "Values by number" : "번호별 값"}</h3>
      {/* 그래프와 목록은 다른 정보다 — 선으로 떼고, 칸별 묶음은 각자 테두리 안에 둔다 (축 이름과 목록 머리가 붙어 한 덩어리로 읽혔다) */}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.q} className="flex min-w-0 flex-col gap-1 rounded-md border border-line bg-panel2/40 px-3 pt-2.5 pb-1">
            <span data-tip={en ? QUAD[g.q].tipEn : QUAD[g.q].tipKo} className={`self-start text-xs font-medium ${TIP_LABEL}`} style={{ color: QUAD[g.q].color }}>
              {en ? QUAD[g.q].en : QUAD[g.q].ko}
            </span>
            <ul className="m-0 flex list-none flex-col p-0">
              {g.items.map((d) => (
                <li key={d.p.code} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onOpen(d.p)}
                    className="flex min-h-[44px] w-full min-w-0 cursor-pointer items-start gap-2.5 border-0 bg-transparent px-0 py-2 text-left font-sans transition-colors duration-150 hover:bg-panel2"
                  >
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full font-mono text-2xs font-bold text-accent-ink" style={{ background: QUAD[g.q].color }}>
                      {d.p.n}
                    </span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm text-ink">{title(d.p)}</span>
                      <span className="flex flex-wrap gap-x-3 font-mono text-xs tabular-nums text-muted">
                        {[
                          `${en ? "skip" : "이탈"} ${d.sx}%`,
                          `${en ? "watch" : "시청"} ${d.wy}${sec}`,
                          `${en ? "reach" : "도달"} ${fmtNum(d.p.latest.reach ?? 0)}`,
                          `${en ? "saves" : "저장"} ${fmtNum(d.p.latest.saved ?? 0)}`,
                        ].map((t) => (
                          <span key={t} className="whitespace-nowrap">{t}</span>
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
          <Svg w={W} h={H} label={`${en ? "Average 7-day reach by weekday and time posted" : "올린 요일·시간대별 7일 평균 도달"}: ${[...avg].map(([k, v]) => { const [d, s] = k.split("-").map(Number); return `${en ? DOW_EN[d] : DOW_KO[d]} ${SLOTS[s]}${en ? "h" : "시"} ${v}`; }).join(", ")}`}>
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
              {en ? "less reach" : "적게 감"}
            </Txt>
            <rect x={gx} y={H - 22} width={gw} height={12} fill="url(#ramp)" />
            <Txt x={gx + gw + 8} y={H - 12}>
              {en ? "more reach" : "멀리 감"}
            </Txt>
          </Svg>
        );
      }}
    </Measured>
  );
}

function FollowerLine({ days, posts, en }: { days: InsightsView["days"]; posts: InsightPostView[]; en: boolean }) {
  const pts = days.filter((d) => d.followers !== undefined) as { date: string; followers: number }[];
  const fmax = Math.max(...pts.map((d) => d.followers));
  const max = fmax < 100 ? 120 : niceMax(fmax * 1.1);
  const first = pts[0].date;
  const span = Math.max(1, (Date.parse(pts[pts.length - 1].date) - Date.parse(first)) / 86400_000);
  const age = (day: string) => (Date.parse(day) - Date.parse(first)) / 86400_000;
  return (
    <Measured minH={240}>
      {(W) => {
        const H = W < 400 ? 210 : 240;
        const L = 40;
        const R = 12;
        const T = 22;
        const B = 30;
        const x = (d: string) => L + ((W - L - R) * age(d)) / span;
        const y = (v: number) => T + (H - T - B) * (1 - v / max);
        const lastPt = pts[pts.length - 1];
        const tickDays = [pts[0], pts[Math.floor(pts.length / 2)], lastPt];
        return (
          <Svg w={W} h={H} label={`${en ? "Followers by day" : "날짜별 팔로워"}: ${pts.map((d) => `${md(d.date)} ${d.followers}`).join(", ")}`}>
            {[0, max / 2, max].map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} />
                <Txt num x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-muted">
                  {Math.round(v)}
                </Txt>
              </g>
            ))}
            {fmax < 100 && (
              <g>
                <line x1={L} x2={W - R} y1={y(100)} y2={y(100)} stroke="var(--color-ink-soft)" strokeDasharray="4 4" />
                <Txt x={W - R} y={y(100) - 6} textAnchor="end">
                  {en ? "100 · age & country data" : "100명 · 나이·나라 값 제공"}
                </Txt>
              </g>
            )}
            {tickDays.map((d) => (
              <Txt key={d.date} x={x(d.date)} y={H - 8} textAnchor="middle">
                {tick(d.date)}
              </Txt>
            ))}
            <polyline points={pts.map((d) => `${x(d.date)},${y(d.followers)}`).join(" ")} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />
            {pts.map((d) => (
              <circle key={d.date} cx={x(d.date)} cy={y(d.followers)} r={8} fill="transparent">
                <desc>{`${md(d.date)} ${en ? "followers" : "팔로워"} ${d.followers}`}</desc>
              </circle>
            ))}
            <Txt num x={x(lastPt.date)} y={y(lastPt.followers) - 10} textAnchor="end">
              {lastPt.followers}
            </Txt>
            {posts
              .filter((p) => kstDay(p.postedAt) >= first)
              .map((p, i, all) => (
                // 같은 날 올린 게시물은 위로 쌓는다 — 한 점에 겹치면 하나만 보였다
                <circle key={p.code} cx={x(kstDay(p.postedAt))} cy={H - B - 10 * all.slice(0, i).filter((q) => kstDay(q.postedAt) === kstDay(p.postedAt)).length} r={4} fill={colorOf(p)} stroke="var(--color-panel)" strokeWidth={2}>
                  <desc>{`#${p.n} ${en ? "posted" : "게시"} ${md(kstDay(p.postedAt))}`}</desc>
                </circle>
              ))}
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

function PostTable({ posts: all, tone, en, onOpen }: { posts: InsightPostView[]; tone: Record<string, "good" | "bad" | undefined>; en: boolean; onOpen: (p: InsightPostView) => void }) {
  const [more, setMore] = useState(false);
  const posts = more ? all : all.slice(0, TABLE_ROWS);
  const left = all.length - posts.length;
  const v = (n: number | undefined, unit = "") => (n === undefined ? "—" : `${fmtNum(n)}${unit}`);
  const sec = en ? "s" : "초";
  const toneCls = (t?: "good" | "bad") => (t === "good" ? "text-accent" : t === "bad" ? "text-warn" : "text-ink");
  const maxViews = Math.max(1, ...all.map((p) => p.latest.views ?? 0));
  const caption = (p: InsightPostView) => (en ? (p.captionEn ?? p.caption) : p.caption).split("\n")[0];
  const kind = (p: InsightPostView) => (p.type === "reel" ? (en ? "Reel" : "릴스") : p.count ? multiKind(p.count, p.videos, en) : en ? "Photo" : "사진");
  const when = (p: InsightPostView) => {
    const t = kst(p.postedAt);
    return `${kstDay(p.postedAt)} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  };
  const cover = (p: InsightPostView, cls: string) =>
    postMedia(p, caption(p)) ? (
      <button
        type="button"
        onClick={() => onOpen(p)}
        aria-label={postMediaLabel(p, caption(p), en)}
        className={`group relative block ${POST_COVER} ${cls} flex-none cursor-pointer overflow-hidden rounded-sm border-0 bg-panel2 p-0`}
      >
        {p.image && <Image src={p.image} alt="" fill sizes="56px" className="object-cover object-center transition-opacity duration-150 group-hover:opacity-85" />}
        {(p.type === "reel" || (p.count ?? 0) > 1) && (
          <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-white [&_svg]:h-2.5 [&_svg]:w-2.5">
            {p.type === "reel" ? <PlayMark /> : <StackMark />}
          </span>
        )}
      </button>
    ) : (
      <div className={`relative ${POST_COVER} ${cls} flex-none overflow-hidden rounded-sm bg-panel2`}>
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
      <p className="m-0 line-clamp-2 text-sm leading-[1.45] text-ink [overflow-wrap:anywhere] [word-break:normal]">{captionTitle(caption(p))}</p>
    </div>
  );
  // 릴스와 사진이 다른 값 둘 — 릴스는 3초 이탈·평균 시청, 사진은 팔로우·프로필 방문
  const special = (p: InsightPostView): [string, string, string?][] =>
    p.type === "reel"
      ? [
          [en ? "3s skip" : "3초 이탈", v(p.latest.skipRate, "%"), tone[`skip-${p.code}`]],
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
                ["plays", "Plays", "재생"],
                ["reach", "Reach", "도달"],
                ["skip", "3s skip", "3초 이탈"],
                ["watch", "Avg watch", "평균 시청"],
                ["saved", "Saves", "저장"],
                ["shares", "Shares", "공유"],
                ["likes", "Likes", "좋아요"],
                ["comments", "Comments", "댓글"],
              ] as const
            ).map(([k, e, ko]) => (
              <th key={k} className={TH}>
                <span data-tip={note(k, en)} className={TIP_LABEL}>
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
              <tr key={p.code} className="border-b border-line last:border-b-0">
                <td className="py-2.5 pl-0 pr-2.5 align-middle">
                  <div className="flex min-w-0 gap-3">
                    {cover(p, "w-10")}
                    <div className="min-w-0 flex-1">
                      {head(p)}
                      {!reel && (
                        <p className="m-0 mt-1 font-mono text-xs text-muted">{special(p).map(([k, val]) => `${k} ${val}`).join(" · ")}</p>
                      )}
                    </div>
                  </div>
                </td>
                <td className={`${TD} relative text-ink`}>
                  {v(p.latest.views)}
                  {/* 재생 수끼리 견주는 막대 — 게시물별 재생 그래프를 대신한다. 숫자 줄 높이를 늘리지 않게 숫자 아래에 띄운다 (옆 칸 숫자와 가운데가 어긋났다) */}
                  <span className="absolute inset-x-2.5 top-[calc(50%+13px)] block h-1 rounded-full bg-panel2" aria-hidden>
                    <span className="block h-1 rounded-full" style={{ width: `${Math.max(4, ((p.latest.views ?? 0) / maxViews) * 100)}%`, background: colorOf(p) }} />
                  </span>
                </td>
                <td className={`${TD} text-ink`}>{v(p.latest.reach)}</td>
                <td className={`${TD} ${reel ? toneCls(tone[`skip-${p.code}`]) : "text-muted"}`}>{reel ? v(p.latest.skipRate, "%") : "—"}</td>
                <td className={`${TD} ${reel ? toneCls(tone[`watch-${p.code}`]) : "text-muted"}`}>{reel ? v(p.latest.avgWatch, sec) : "—"}</td>
                <td className={`${TD} text-ink`}>{v(p.latest.saved)}</td>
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
            [p.type === "reel" ? (en ? "Plays" : "재생") : en ? "Views" : "조회", v(p.latest.views)],
            [en ? "Reach" : "도달", v(p.latest.reach)],
            ...special(p),
          ];
          const cellTip = (["plays", "reach", ...(p.type === "reel" ? ["skip", "watch"] : ["follows", "profile"])] as (keyof typeof NOTES)[]).map((k) => note(k, en));
          const rest = [
            [en ? "Saves" : "저장", p.latest.saved],
            [en ? "Shares" : "공유", p.latest.shares],
            [en ? "Likes" : "좋아요", p.latest.likes],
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
              <p className="m-0 font-mono text-xs text-muted">{rest.map(([k, n]) => `${k} ${v(n)}`).join(" · ")}</p>
            </li>
          );
        })}
      </ul>
      {left > 0 && (
        <button
          type="button"
          onClick={() => setMore(true)}
          className="hit relative min-h-11 cursor-pointer self-center rounded-md border border-line bg-transparent px-4 font-sans text-sm text-ink-soft transition-colors duration-150 hover:border-line-strong hover:text-ink"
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
// 그래프를 읽으면서 어느 게시물인지 옆에서 견준다 (12/14). 좁은 화면은 왼쪽 칸이 없어 표가 그 일을 한다.

function PostKey({ posts, en, onOpen }: { posts: InsightPostView[]; en: boolean; onOpen: (p: InsightPostView) => void }) {
  const caption = (p: InsightPostView) => (en ? (p.captionEn ?? p.caption) : p.caption).split("\n")[0];
  return (
    <section className="flex min-h-0 flex-col gap-2 rounded-lg border border-line bg-panel p-4">
      <h2 className="m-0 text-sm font-medium text-ink">{en ? "Posts by number" : "번호별 게시물"}</h2>
      <ul className="m-0 flex max-h-[calc(100vh-520px)] min-h-[180px] list-none flex-col overflow-y-auto p-0">
        {posts.map((p) => (
          <li key={p.code} className="flex items-center gap-2.5 border-b border-line py-2 last:border-b-0">
            {postMedia(p, caption(p)) ? (
              <button
                type="button"
                onClick={() => onOpen(p)}
                aria-label={postMediaLabel(p, caption(p), en)}
                className={`group relative block ${POST_COVER} w-8 flex-none cursor-pointer overflow-hidden rounded-xs border-0 bg-panel2 p-0`}
              >
                {p.image && <Image src={p.image} alt="" fill sizes="32px" className="object-cover object-center transition-opacity duration-150 group-hover:opacity-85" />}
              </button>
            ) : (
              <div className={`relative ${POST_COVER} w-8 flex-none overflow-hidden rounded-xs bg-panel2`}>
                {p.image && <Image src={p.image} alt="" fill sizes="32px" className="object-cover object-center" />}
              </div>
            )}
            <span className="flex w-9 flex-none items-center gap-1.5 font-mono text-xs tabular-nums text-ink-soft">
              <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />#{p.n}
            </span>
            <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-[1.5] text-ink-soft [overflow-wrap:anywhere] [word-break:normal]">{captionTitle(caption(p))}</span>
          </li>
        ))}
      </ul>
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
  useEffect(() => {
    if (!tip) return;
    window.addEventListener("scroll", hide, { passive: true });
    return () => window.removeEventListener("scroll", hide);
  }, [tip, hide]);
  // 손가락은 떼는 순간 pointerleave가 와서 말풍선이 바로 닫힌다 — 터치는 다음 누르기·스크롤로 닫는다
  const leave = useCallback((e: React.PointerEvent<HTMLElement>) => e.pointerType === "mouse" && hide(), [hide]);
  return { tip, handlers: { onPointerOver: show, onPointerDown: show, onPointerLeave: leave } };
}

function HoverBubble({ tip }: { tip: Tip | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!tip || !ref.current) return setLeft(null);
    const w = ref.current.offsetWidth;
    setLeft(Math.min(Math.max(16, tip.x - w / 2), window.innerWidth - 16 - w));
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
  views7: ["최근 7일 동안 릴스·게시물·스토리가 화면에 나온 횟수", "Times your reels, posts and stories were shown in the last 7 days"],
  reach7: ["최근 7일 동안 한 번이라도 본 계정 수", "Accounts that saw anything in the last 7 days"],
  saves7: ["최근 7일 동안 저장된 횟수", "Saves in the last 7 days"],
  engaged7: ["최근 7일 동안 좋아요·댓글·저장·공유를 한 계정 수", "Accounts that liked, commented, saved or shared in the last 7 days"],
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
const note = (k: keyof typeof NOTES, en: boolean) => NOTES[k][en ? 1 : 0];

// ---- 탭 ----

/** 기준일 — 탭 줄 오른쪽에 둔다 (components/view-tabs.tsx `aside`). 좁은 화면은 날짜만 */
export function InsightsAsOf({ updatedAt }: { updatedAt: string }) {
  const { lang } = useLang();
  const d = md(kstDay(updatedAt));
  return lang === "en" ? (
    <>
      As of {d}
      <span className="hidden sm:inline"> · last 2 days still counting</span>
    </>
  ) : (
    <>
      {d} 기준
      <span className="hidden sm:inline"> · 최근 2일은 집계 중</span>
    </>
  );
}

export function ChannelInsights({ channel, data: raw }: { channel: string; data: InsightsView }) {
  const { lang } = useLang();
  // 관리자가 방금 숨긴 게시물은 방문자 화면의 그래프·카드에서 뺀다 (components/live-hidden.tsx)
  const live = useLiveHidden();
  const admin = usePrivate() != null;
  const data = admin ? raw : { ...raw, posts: raw.posts.filter((p) => !live.cpost.has(`${channel}/${p.code}`)) };
  const en = lang === "en";
  const w = data.week;
  const colored = data.posts.filter((p) => p.color).sort((a, b) => a.n - b.n);
  const latestDay = data.posts.map((p) => p.latestDay).sort().at(-1) ?? kstDay(data.updatedAt);
  const reelsBoth = data.posts.filter((p) => p.type === "reel" && p.latest.skipRate !== undefined && p.latest.avgWatch !== undefined);
  const with7 = data.posts.filter((p) => p.reach7 !== undefined);
  const followerDays = data.days.filter((d) => d.followers !== undefined);
  const hasLines = colored.some((p) => p.series.filter((s) => s.views !== undefined).length >= 2);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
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

  const saves1k = per1k(w.saves, w.views);
  const fFirst = followerDays[0]?.followers;
  const fLast = followerDays[followerDays.length - 1]?.followers;
  const pw = data.prevWeek;
  const kpiTip = ["views7", "reach7", "saves7", "engaged7", "followers"] as const;
  const kpis: [string, string, number | undefined, ReactNode, number | undefined][] = [
    ["7일 조회", "7-day views", w.views, en ? "reels, posts and stories" : "릴스·게시물·스토리 합", pw?.views],
    ["도달한 계정", "Accounts reached", w.reach, en ? "unique accounts" : "중복 없이", pw?.reach],
    [
      "저장",
      "Saves",
      w.saves,
      saves1k !== undefined ? (
        en ? (
          <>
            <b className="font-medium text-accent">{saves1k}</b> per 1,000 views
          </>
        ) : (
          <>
            1,000 조회당 <b className="font-medium text-accent">{saves1k}</b>
          </>
        )
      ) : undefined,
      pw?.saves,
    ],
    ["반응한 계정", "Accounts engaged", w.engaged, en ? `likes ${w.likes ?? "—"} · shares ${w.shares ?? "—"}` : `좋아요 ${w.likes ?? "—"} · 공유 ${w.shares ?? "—"}`, pw?.engaged],
    [
      "팔로워",
      "Followers",
      data.followers,
      followerDays.length >= 2 && fFirst !== undefined && fLast !== undefined
        ? en
          ? `${fLast - fFirst >= 0 ? "+" : ""}${fLast - fFirst} · since ${md(followerDays[0].date)}`
          : `${fLast - fFirst >= 0 ? "+" : ""}${fLast - fFirst} · ${md(followerDays[0].date)}부터`
        : en
          ? `tracking since ${md(kstDay(data.updatedAt))}`
          : `${md(kstDay(data.updatedAt))}부터 기록`,
      undefined,
    ],
  ];

  const hover = useHoverTip();
  // 이 탭이 보일 때만(숨은 탭은 폭 0) 왼쪽 칸에 번호 목록을 띄운다
  const [rootRef, rootW] = useWidth<HTMLDivElement>();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById("channel-aside")), []);
  return (
    <div ref={rootRef} className="flex flex-col gap-3.5" {...hover.handlers}>
      <HoverBubble tip={hover.tip} />
      {slot && rootW > 0 && data.posts.length > 0 && createPortal(<PostKey posts={data.posts} en={en} onOpen={open} />, slot)}
      {/* 좁은 화면은 5칸을 2+3으로 — 마지막 칸 하나만 다음 줄에 남지 않게. 넓은 화면은 한 줄 */}
      <div className="grid grid-cols-6 gap-2 sm:gap-3 md:grid-cols-5">
        {kpis.map(([ko, enL, n, d, prev], i) => {
          // 7일 전에 읽은 7일 합과 견준다 — 값이 쌓이기 전에는 그리지 않는다
          const diff = n !== undefined && prev ? Math.round(((n - prev) / prev) * 100) : undefined;
          return (
            <div key={ko} className={`flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-panel px-3 py-3 sm:px-4 sm:py-3.5 md:col-span-1 ${i < 2 ? "col-span-3" : "col-span-2"}`}>
              <span className="text-sm text-muted">
                <span data-tip={note(kpiTip[i], en)} className={TIP_LABEL}>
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

      {data.posts.length > 0 && (
        <Panel title={en ? "Each post" : "게시물별 값"} note={en ? `Values as of ${md(latestDay)}` : `${md(latestDay)} 기준 값`}>
          <PostTable posts={data.posts} tone={tone} en={en} onOpen={open} />
        </Panel>
      )}

      {data.days.some((d) => d.reach !== undefined) && (
        <Panel title={en ? "Accounts reached by day, and posts" : "날짜별 도달한 계정과 게시"} note={en ? "Dots: days with a post" : "점: 게시한 날"}>
          <ReachColumns days={data.days} posts={data.posts} en={en} />
        </Panel>
      )}

      {hasLines && (
        <Panel title={en ? "Cumulative plays by days since posting" : "올린 뒤 며칠째 누적 재생"}>
          <CumulativeViews posts={colored} en={en} />
        </Panel>
      )}

      {reelsBoth.length >= 5 && (
        <Panel title={en ? "Reels: skip rate and watch time" : "릴스 3초 이탈과 평균 시청"}>
          <SkipWatchScatter reels={reelsBoth} en={en} onOpen={open} />
        </Panel>
      )}

      {colored.length > 0 && (
        <Panel
          title={en ? "Reactions per 1,000 plays" : "1,000 재생당 반응"}
          note={
            en
              ? "Under 100 plays: — · shared scale"
              : "재생 100 미만은 — · 네 칸 같은 눈금"
          }
        >
          <ReactionMultiples posts={colored} en={en} />
        </Panel>
      )}

      {(with7.length >= 20 || followerDays.length >= 7) && (
        <Grid2>
          {with7.length >= 20 && (
            <Panel title={en ? "7-day reach by weekday and time posted" : "올린 요일·시간대별 7일 도달"}>
              <PostTimeMatrix posts={with7} en={en} />
            </Panel>
          )}
          {followerDays.length >= 7 && (
            <Panel title={en ? "Followers by day" : "날짜별 팔로워"}>
              <FollowerLine days={data.days} posts={data.posts} en={en} />
            </Panel>
          )}
        </Grid2>
      )}

      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </div>
  );
}
