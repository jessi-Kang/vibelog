"use client";
/**
 * 채널 페이지 "성과" 탭 — 밤 실행이 쌓은 인스타 성과 값(lib/channel-insights.ts)을 숫자 칸·그래프·게시물 카드로 그린다.
 * 시안은 /channel-log/insights-mock의 insights.html(확정)과 charts.html(값이 쌓이면 섞는 그래프 4종, 12/12).
 *
 * 그래프는 칸의 실제 폭을 재서 그 폭의 viewBox로 그린다 — 고정 viewBox를 늘리면 글자까지 같이 커지고 줄어든다.
 * 값이 모자란 그래프는 그리지 않는다(지어낸 값·빈 축을 두지 않는다): 누적 재생 선은 같은 게시물을 이틀 넘게 읽은 뒤,
 * 산점도는 릴스 5개부터, 요일·시간 칸은 7일 값이 있는 게시물 20개부터, 팔로워 선은 7일 치부터.
 * 식별색은 최근 게시물 4개에만 주고(--color-post-1..4), 그보다 오래된 게시물은 회색이다 — 색을 돌려 쓰지 않는다.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { useLang } from "./lang";
import { fmtNum } from "@/lib/format";
import { multiKind, type InsightPostView, type InsightsView } from "@/lib/channel-insights";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { shareCpostPath } from "./share";
import { POST_COVER, PlayMark, StackMark, postMedia, postMediaLabel } from "./channel-posts-grid";
import { useLiveHidden } from "./live-hidden";
import { usePrivate } from "./private-data";

const POST_COLOR = ["var(--color-line-strong)", "var(--color-post-1)", "var(--color-post-2)", "var(--color-post-3)", "var(--color-post-4)"];
const colorOf = (p: InsightPostView) => POST_COLOR[p.color ?? 0];
const GRID = "var(--color-line)";
const AXIS = "var(--color-line-strong)";
const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000);
const kstDay = (iso: string) => kst(iso).toISOString().slice(0, 10);
const md = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}`;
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
const rowPath = (x: number, y: number, w: number, h: number) =>
  w > 4 ? `M${x},${y} h${w - 4} q4,0 4,4 v${h - 8} q0,4 -4,4 h${-(w - 4)} Z` : `M${x},${y} h${w} v${h} h${-w} Z`;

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
        <h3 className="m-0 text-base font-medium text-ink">{title}</h3>
        {tag && <span className="whitespace-nowrap rounded-full border border-line-strong px-2 text-2xs text-muted">{tag}</span>}
      </div>
      {children}
      {note && <p className="m-0 text-xs leading-[1.7] text-muted">{note}</p>}
    </section>
  );
}

const Grid2 = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))]">{children}</div>
);

// ---- 막대 ----

interface Row {
  key: string;
  label: string;
  v: number;
  color: string;
}

function HBars({ rows, max, unit = "", avg, avgLabel, label }: { rows: Row[]; max: number; unit?: string; avg?: number; avgLabel?: string; label: string }) {
  const show = (v: number) => `${v >= 1000 ? fmtNum(v) : v}${unit}`;
  const rowH = 34;
  const T = 6;
  const H = T + rows.length * rowH + (avg !== undefined ? 22 : 4);
  return (
    <Measured minH={H}>
      {(W) => {
        const L = 72;
        const R = 52;
        const x = (v: number) => L + ((W - L - R) * Math.min(v, max)) / max;
        return (
          <Svg w={W} h={H} label={`${label}: ${rows.map((r) => `${r.label} ${show(r.v)}`).join(", ")}`}>
            {rows.map((r, i) => {
              const y = T + i * rowH + 8;
              return (
                <g key={r.key}>
                  <Txt x={0} y={y + 12} className="fill-ink-soft" fontSize={12.5}>
                    {r.label}
                  </Txt>
                  <rect x={L} y={y} width={W - L - R} height={16} rx={4} fill="var(--color-panel2)" />
                  <path d={rowPath(L, y, Math.max(4, x(r.v) - L), 16)} fill={r.color}>
                    <title>{`${r.label} ${show(r.v)}`}</title>
                  </path>
                  <Txt num x={W - 4} y={y + 12} textAnchor="end">
                    {show(r.v)}
                  </Txt>
                </g>
              );
            })}
            {avg !== undefined && (
              <g>
                <line x1={x(avg)} x2={x(avg)} y1={T} y2={T + rows.length * rowH + 4} stroke="var(--color-ink-soft)" strokeWidth={1.5} strokeDasharray="3 3" />
                <Txt x={x(avg)} y={T + rows.length * rowH + 18} textAnchor="middle">{`${avgLabel} ${avg}${unit}`}</Txt>
              </g>
            )}
          </Svg>
        );
      }}
    </Measured>
  );
}

function ReachColumns({ days, posts, en }: { days: InsightsView["days"]; posts: InsightPostView[]; en: boolean }) {
  const last = days.filter((d) => d.reach !== undefined).slice(-7);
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
              const w = Math.min(36, bw - 10);
              const n = d.reach ?? 0;
              const ps = byDay.get(d.date) ?? [];
              return (
                <g key={d.date}>
                  {n > 0 && (
                    <path d={colPath(cx - w / 2, y(0), w, y(n))} fill={AXIS}>
                      <title>{`${md(d.date)} ${en ? "accounts reached" : "도달한 계정"} ${fmtNum(n)}`}</title>
                    </path>
                  )}
                  {n >= max * 0.05 && (
                    <Txt num x={cx} y={y(n) - 6} textAnchor="middle">
                      {W < 400 ? compact(n) : fmtNum(n)}
                    </Txt>
                  )}
                  <Txt x={cx} y={H - 8} textAnchor="middle">
                    {W < 400 ? String(Number(d.date.slice(8))) : md(d.date)}
                  </Txt>
                  {ps.map((p, j) => (
                    <circle key={p.code} cx={cx - (ps.length - 1) * 6 + j * 12} cy={12} r={5} fill={colorOf(p)} stroke="var(--color-panel)" strokeWidth={2}>
                      <title>{`#${p.n} ${en ? "posted" : "게시"}`}</title>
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
                            <title>{`#${p.n} · ${en ? `${enName} per 1,000 plays` : `1,000 재생당 ${ko}`} ${v}`}</title>
                          </path>
                        )}
                        <Txt num x={x0 + bw / 2} y={top - 5} textAnchor="middle">
                          {v === undefined ? "—" : v}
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
                      <title>{`#${p.n} · ${s.age}${en ? "d" : "일째"} ${fmtNum(s.views ?? 0)}`}</title>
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

function SkipWatchScatter({ reels, en }: { reels: InsightPostView[]; en: boolean }) {
  const pts = reels.map((p) => ({ p, sx: p.latest.skipRate ?? 0, wy: p.latest.avgWatch ?? 0 }));
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((d) => d.sx)) / 10) * 10 - 10);
  const x1 = Math.min(100, Math.ceil(Math.max(...pts.map((d) => d.sx)) / 10) * 10 + 10);
  const y1 = niceMax(Math.max(...pts.map((d) => d.wy)) * 1.1);
  const ax = mean(pts.map((d) => d.sx));
  const ay = mean(pts.map((d) => d.wy));
  return (
    <Measured minH={260}>
      {(W) => {
        const H = W < 400 ? 230 : 260;
        const L = 44;
        const R = 12;
        const T = 12;
        const B = 34;
        const x = (v: number) => L + ((W - L - R) * (v - x0)) / (x1 - x0);
        const y = (v: number) => T + (H - T - B) * (1 - v / y1);
        return (
          <Svg w={W} h={H} label={`${en ? "Reels: 3-second skip rate and average watch time" : "릴스 3초 이탈과 평균 시청"}: ${pts.map((d) => `#${d.p.n} ${d.sx}% ${d.wy}${en ? "s" : "초"}`).join(", ")}`}>
            {/* 평균보다 덜 넘기고 오래 본 자리 */}
            <rect x={L} y={T} width={Math.max(0, x(ax) - L)} height={Math.max(0, y(ay) - T)} fill="var(--color-accent-soft)" />
            <Txt x={L + 6} y={T + 16} className="fill-accent">
              {en ? "fewer skips, longer watch" : "덜 넘기고 오래 봄"}
            </Txt>
            {[x0, (x0 + x1) / 2, x1].map((v) => (
              <Txt key={v} num x={x(v)} y={H - 18} textAnchor="middle" className="fill-muted">{`${v}%`}</Txt>
            ))}
            <Txt x={(L + W - R) / 2} y={H - 2} textAnchor="middle">
              {en ? "skipped within 3 seconds" : "3초 안에 넘긴 비율"}
            </Txt>
            {[0, y1 / 2, y1].map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} />
                <Txt num x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-muted">{`${v}${en ? "s" : "초"}`}</Txt>
              </g>
            ))}
            {pts.map((d) =>
              d.p.color ? (
                <circle key={d.p.code} cx={x(d.sx)} cy={y(d.wy)} r={6} fill={colorOf(d.p)} stroke="var(--color-panel)" strokeWidth={2}>
                  <title>{`#${d.p.n} · ${d.sx}% · ${d.wy}${en ? "s" : "초"}`}</title>
                </circle>
              ) : (
                <circle key={d.p.code} cx={x(d.sx)} cy={y(d.wy)} r={5} fill="none" stroke="var(--color-muted)" strokeWidth={1.5}>
                  <title>{`#${d.p.n} · ${d.sx}% · ${d.wy}${en ? "s" : "초"}`}</title>
                </circle>
              ),
            )}
            {pts
              .filter((d) => d.p.color)
              .map((d) => (
                <Txt key={d.p.code} x={x(d.sx) + 9} y={y(d.wy) + 4} className="fill-ink-soft">{`#${d.p.n}`}</Txt>
              ))}
          </Svg>
        );
      }}
    </Measured>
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
                      <title>{v === undefined ? `${en ? DOW_EN[di] : DOW_KO[di]} ${h}${en ? "h" : "시"} —` : `${en ? DOW_EN[di] : DOW_KO[di]} ${h}${en ? "h" : "시"} · ${fmtNum(v)}`}</title>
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
                {md(d.date)}
              </Txt>
            ))}
            <polyline points={pts.map((d) => `${x(d.date)},${y(d.followers)}`).join(" ")} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />
            {pts.map((d) => (
              <circle key={d.date} cx={x(d.date)} cy={y(d.followers)} r={8} fill="transparent">
                <title>{`${md(d.date)} ${en ? "followers" : "팔로워"} ${d.followers}`}</title>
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
                  <title>{`#${p.n} ${en ? "posted" : "게시"} ${md(kstDay(p.postedAt))}`}</title>
                </circle>
              ))}
          </Svg>
        );
      }}
    </Measured>
  );
}

// ---- 게시물 카드 ----

function PostCard({ p, tone, en, onOpen }: { p: InsightPostView; tone: Record<string, "good" | "bad" | undefined>; en: boolean; onOpen: (p: InsightPostView) => void }) {
  const s = p.latest;
  const reel = p.type === "reel";
  const caption = (en ? (p.captionEn ?? p.caption) : p.caption).split("\n")[0];
  const v = (n: number | undefined, unit = "") => (n === undefined ? "—" : `${fmtNum(n)}${unit}`);
  const cells: [string, string, string, string?][] = reel
    ? [
        ["재생", "Plays", v(s.views)],
        ["도달", "Reach", v(s.reach)],
        ["저장", "Saves", v(s.saved)],
        ["공유", "Shares", v(s.shares)],
        ["좋아요", "Likes", v(s.likes)],
        ["댓글", "Comments", v(s.comments)],
        ["3초 이탈", "3s skip", v(s.skipRate, "%"), tone[`skip-${p.code}`]],
        ["평균 시청", "Avg watch", v(s.avgWatch, en ? "s" : "초"), tone[`watch-${p.code}`]],
      ]
    : [
        ["조회", "Views", v(s.views)],
        ["도달", "Reach", v(s.reach)],
        ["저장", "Saves", v(s.saved)],
        ["공유", "Shares", v(s.shares)],
        ["좋아요", "Likes", v(s.likes)],
        ["댓글", "Comments", v(s.comments)],
        ["팔로우", "Follows", v(s.follows)],
        ["프로필", "Profile", v(s.profileVisits)],
      ];
  const t = kst(p.postedAt);
  const when = `${t.getUTCMonth() + 1}.${t.getUTCDate()} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  const kind = reel ? (en ? "Reel" : "릴스") : p.count ? multiKind(p.count, p.videos, en) : en ? "Photo" : "사진";
  return (
    <article className="grid items-start gap-3 rounded-lg border border-line bg-panel p-3 [grid-template-areas:'img_head'_'mx_mx'_'when_when'] [grid-template-columns:56px_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-2.5 sm:p-4 sm:[grid-template-areas:'img_head'_'img_mx'_'img_when'] sm:[grid-template-columns:150px_minmax(0,1fr)]">
      {/* 표지를 누르면 게시물 탭과 같은 팝업으로 게시물을 본다 — 성과를 읽다 무슨 게시물이었는지 궁금해지는 자리다 (12/12) */}
      {postMedia(p, caption) ? (
        <button
          type="button"
          onClick={() => onOpen(p)}
          aria-label={postMediaLabel(p, caption, en)}
          className={`group relative block ${POST_COVER} w-full cursor-pointer overflow-hidden rounded-md border-0 bg-panel2 p-0 [grid-area:img]`}
        >
          {p.image && <Image src={p.image} alt="" fill sizes="(min-width: 640px) 150px, 56px" className="object-cover object-center transition-opacity duration-150 group-hover:opacity-85" />}
          {(p.type === "reel" || (p.count ?? 0) > 1) && (
            <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white sm:right-1.5 sm:top-1.5 sm:h-6 sm:w-6">
              {p.type === "reel" ? <PlayMark /> : <StackMark />}
            </span>
          )}
        </button>
      ) : (
        <div className={`relative ${POST_COVER} w-full overflow-hidden rounded-md bg-panel2 [grid-area:img]`}>
          {p.image && <Image src={p.image} alt="" fill sizes="(min-width: 640px) 150px, 56px" className="object-cover object-center" />}
        </div>
      )}
      <div className="flex min-w-0 flex-col gap-1.5 [grid-area:head]">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted">
          <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />
          <span>{`#${p.n} ${kind}`}</span>
          <span>{when}</span>
        </div>
        {/* 캡션은 일본어가 많다 — 띄어쓰기 없는 글이 keep-all에 묶여 카드 밖으로 나가지 않게 글자 단위로 끊는다 */}
        <p className="m-0 text-md font-medium leading-[1.45] text-ink [overflow-wrap:anywhere] [word-break:normal]">{caption}</p>
      </div>
      <dl className="m-0 grid min-w-0 grid-cols-4 gap-px overflow-hidden rounded-md border border-line bg-line [grid-area:mx]">
        {cells.map(([ko, enL, val, tn]) => (
          <div key={ko} className="flex min-w-0 flex-col gap-0.5 bg-panel2 px-2.5 py-2">
            <dt className="text-2xs text-muted">{en ? enL : ko}</dt>
            <dd className={`m-0 font-mono text-md font-bold ${tn === "good" ? "text-accent" : tn === "bad" ? "text-warn" : "text-ink"}`}>{val}</dd>
          </div>
        ))}
      </dl>
      <span className="text-xs text-muted [grid-area:when]">{en ? `Values as of ${md(p.latestDay)}` : `${md(p.latestDay)} 기준 값`}</span>
    </article>
  );
}

// ---- 탭 ----

export function ChannelInsights({ channel, data: raw }: { channel: string; data: InsightsView }) {
  const { lang } = useLang();
  // 관리자가 방금 숨긴 게시물은 방문자 화면의 그래프·카드에서 뺀다 (components/live-hidden.tsx)
  const live = useLiveHidden();
  const admin = usePrivate() != null;
  const data = admin ? raw : { ...raw, posts: raw.posts.filter((p) => !live.cpost.has(`${channel}/${p.code}`)) };
  const en = lang === "en";
  const w = data.week;
  const colored = data.posts.filter((p) => p.color).sort((a, b) => a.n - b.n);
  const coloredReels = colored.filter((p) => p.type === "reel");
  const skipRows = coloredReels.filter((p) => p.latest.skipRate !== undefined);
  const watchRows = coloredReels.filter((p) => p.latest.avgWatch !== undefined);
  const reelsBoth = data.posts.filter((p) => p.type === "reel" && p.latest.skipRate !== undefined && p.latest.avgWatch !== undefined);
  const with7 = data.posts.filter((p) => p.reach7 !== undefined);
  const followerDays = data.days.filter((d) => d.followers !== undefined);
  const hasLines = colored.some((p) => p.series.filter((s) => s.views !== undefined).length >= 2);
  const kindOf = (p: InsightPostView) => (p.type === "reel" ? (en ? "Reel" : "릴스") : en ? "Photo" : "사진");
  const row = (p: InsightPostView, v: number): Row => ({ key: p.code, label: `#${p.n} ${kindOf(p)}`, v, color: colorOf(p) });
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
  const kpis: [string, string, number | undefined, ReactNode][] = [
    ["7일 조회", "7-day views", w.views, en ? "reels, posts and stories" : "릴스·게시물·스토리 합"],
    ["도달한 계정", "Accounts reached", w.reach, en ? "unique accounts" : "중복 없이"],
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
    ],
    ["반응한 계정", "Accounts engaged", w.engaged, en ? `likes ${w.likes ?? "—"} · shares ${w.shares ?? "—"}` : `좋아요 ${w.likes ?? "—"} · 공유 ${w.shares ?? "—"}`],
    [
      "팔로워",
      "Followers",
      data.followers,
      followerDays.length >= 2 && fFirst !== undefined && fLast !== undefined
        ? en
          ? `${fLast - fFirst >= 0 ? "+" : ""}${fLast - fFirst} since ${md(followerDays[0].date)}`
          : `${md(followerDays[0].date)}부터 ${fLast - fFirst >= 0 ? "+" : ""}${fLast - fFirst}`
        : en
          ? `tracking since ${md(kstDay(data.updatedAt))}`
          : `${md(kstDay(data.updatedAt))}부터 기록`,
    ],
  ];

  return (
    <div className="flex flex-col gap-3.5">
      {/* 기준일은 화면 전체에 걸린 보조 표기 — 작은 글자로 KPI 위 오른쪽에 따로 둔다. 범례와 같은 크기로 붙어 있어 어디까지가 범례인지 갈리지 않았다 (12/12) */}
      <p className="m-0 self-end font-sans text-xs text-muted">
        {en
          ? `As of ${md(kstDay(data.updatedAt))} · last 2 days still counting`
          : `${md(kstDay(data.updatedAt))} 기준 · 최근 2일은 집계 중`}
      </p>
      {/* 5칸을 2+3으로 — 한 줄에 다 안 들어가는 폭에서 마지막 칸 하나만 다음 줄에 남지 않게 */}
      <div className="grid grid-cols-6 gap-2 sm:gap-3">
        {kpis.map(([ko, enL, n, d], i) => (
          <div key={ko} className={`flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-panel px-3 py-3 sm:px-4 sm:py-3.5 ${i < 2 ? "col-span-3" : "col-span-2"}`}>
            <span className="text-sm text-muted">{en ? enL : ko}</span>
            <span className="font-mono text-xl font-bold text-ink">{n === undefined ? "—" : fmtNum(n)}</span>
            {d && <span className="text-xs text-muted">{d}</span>}
          </div>
        ))}
      </div>

      {/* 그래프 색 범례 — 아래 그래프들이 같이 쓰는 색이라 KPI와 그래프 사이에 테두리 칸으로 묶는다 */}
      {colored.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-line px-3 py-2.5 sm:px-4">
          <span className="text-xs text-muted">{en ? "Chart colors" : "그래프 색"}</span>
          <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-sm text-ink-soft">
            {colored.map((p) => (
              <li key={p.code} className="flex min-w-0 max-w-full">
                {/* 그래프의 #번호가 어떤 게시물인지 — 범례를 누르면 그 게시물을 팝업으로 연다 */}
                {postMedia(p, captionOf(p)) ? (
                  <button
                    type="button"
                    onClick={() => open(p)}
                    aria-label={postMediaLabel(p, `#${p.n} ${captionOf(p)}`, en)}
                    className="hit relative flex min-w-0 max-w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-left text-sm text-ink-soft transition-colors duration-150 hover:text-ink"
                  >
                    <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />
                    <span className="truncate underline decoration-line-strong decoration-1 underline-offset-[3px]">
                      <span className="font-mono tabular-nums text-ink">#{p.n}</span> {captionOf(p)}
                    </span>
                  </button>
                ) : (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 flex-none rounded-xs" style={{ background: colorOf(p) }} aria-hidden />
                    <span className="truncate">
                      <span className="font-mono tabular-nums text-ink">#{p.n}</span> {captionOf(p)}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Grid2>
        {colored.length > 0 && (
          <Panel title={en ? "Plays per post so far" : "게시물별 재생 · 지금까지"}>
            <HBars
              label={en ? "Plays per post" : "게시물별 재생"}
              rows={colored.map((p) => row(p, p.latest.views ?? 0))}
              max={niceMax(Math.max(...colored.map((p) => p.latest.views ?? 0)))}
            />
          </Panel>
        )}
        {data.days.some((d) => d.reach !== undefined) && (
          <Panel
            title={en ? "Accounts reached by day, and posts" : "날짜별 도달한 계정과 게시"}
            note={en ? "Dots: days with a post" : "점: 게시한 날"}
          >
            <ReachColumns days={data.days} posts={data.posts} en={en} />
          </Panel>
        )}
      </Grid2>

      {hasLines && (
        <Panel title={en ? "Cumulative plays by days since posting" : "올린 뒤 며칠째 누적 재생"}>
          <CumulativeViews posts={colored} en={en} />
        </Panel>
      )}

      {(skipRows.length > 0 || watchRows.length > 0) && (
        <Grid2>
          {skipRows.length > 0 && (
            <Panel title={en ? "Skipped within 3 seconds · reels" : "3초 안에 넘긴 비율 · 릴스"} tag={en ? "Meta estimate" : "Meta 추정치"}>
              <HBars
                label={en ? "Skipped within 3 seconds" : "3초 안에 넘긴 비율"}
                rows={skipRows.map((p) => row(p, p.latest.skipRate ?? 0))}
                max={100}
                unit="%"
                avg={skipRows.length > 1 ? mean(skipRows.map((p) => p.latest.skipRate ?? 0)) : undefined}
                avgLabel={en ? `average of ${skipRows.length} reels` : `릴스 ${skipRows.length}개 평균`}
              />
            </Panel>
          )}
          {watchRows.length > 0 && (
            <Panel title={en ? "Average watch time · reels" : "평균 시청 시간 · 릴스"}>
              <HBars
                label={en ? "Average watch time" : "평균 시청 시간"}
                rows={watchRows.map((p) => row(p, p.latest.avgWatch ?? 0))}
                max={niceMax(Math.max(...watchRows.map((p) => p.latest.avgWatch ?? 0)))}
                unit={en ? "s" : "초"}
                avg={watchRows.length > 1 ? mean(watchRows.map((p) => p.latest.avgWatch ?? 0)) : undefined}
                avgLabel={en ? `average of ${watchRows.length} reels` : `릴스 ${watchRows.length}개 평균`}
              />
            </Panel>
          )}
        </Grid2>
      )}

      {reelsBoth.length >= 5 && (
        <Panel title={en ? "Reels: skip rate and watch time" : "릴스 3초 이탈과 평균 시청"}>
          <SkipWatchScatter reels={reelsBoth} en={en} />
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

      {data.posts.length > 0 && (
        <section className="mt-2 flex flex-col gap-3">
          <h3 className="m-0 text-base font-medium text-ink">{en ? "Each post" : "게시물별 값"}</h3>
          <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr))]">
            {data.posts.map((p) => (
              <PostCard key={p.code} p={p} tone={tone} en={en} onOpen={open} />
            ))}
          </div>
        </section>
      )}
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </div>
  );
}
