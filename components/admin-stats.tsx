"use client";
/**
 * 방문 기록 화면 (12/19, 시안 2) — 관리자만 본다. 집계는 /api/private/stats(lib/stats.ts).
 *
 * 칸마다 그래프 하나 + 그래프에서 읽은 한 줄 + 펼쳐 보는 원데이터 표. 그래프는 칸 폭을 재서 그린다.
 * 읽은 문장은 값이 적을 때(방문 20 미만 등) 쓰지 않는다 — 적은 값으로 단정하지 않으려고.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DayRow, PageDetail, PageRow, Stats, StatRange } from "@/lib/stats";
import { fmtNum } from "@/lib/format";
import { Arrow, ChevronDown, ChevronRight, InfoIcon, SEG_WRAP, XMark, segBtn } from "./ui";

const RANGES: StatRange[] = [7, 30, 90, 0];
const MIN_READ = 20; // 읽은 문장을 쓰는 최소 방문 수

/** 번호 점 색 — 사이트 식별색 토큰만 쓴다 */
const SERIES = [
  "var(--color-post-1)",
  "var(--color-post-2)",
  "var(--color-post-3)",
  "var(--color-post-4)",
  "var(--color-rest)",
  "var(--color-preview)",
  "var(--color-warn)",
  "var(--color-accent)",
];

const TAB_LABEL: Record<string, string> = {
  logs: "글",
  devlog: "글",
  shorts: "쇼츠",
  posts: "게시물",
  insights: "성과",
  worklog: "작업 기록",
  notes: "메모",
  research: "리서치",
  design: "디자인 가이드",
};

// ── 숫자 ──────────────────────────────────────────────

const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);
const pctText = (v: number) => `${Math.round(v * 100)}%`;
function duration(sec: number): string {
  const s = Math.round(sec);
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}분 ${r}초` : `${m}분`;
}
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, "0")}`;
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

function sum(rows: DayRow[]) {
  const t = { visits: 0, single: 0, views: 0, sec: 0, leaves: 0, postViews: 0, postEnds: 0 };
  for (const r of rows) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += r[k];
  return t;
}

type Kpi = { name: string; value: string; delta: string | null; good: boolean; series: number[] };

function kpis(s: Stats): Kpi[] {
  const c = sum(s.daily);
  const p = sum(s.prevDaily);
  const hasPrev = p.visits > 0;
  const rel = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : 0);
  const sign = (v: number, unit = "") => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v)}${unit}`;
  const prevWord = `앞 ${s.days}일보다 `;
  const mk = (name: string, value: string, diff: number, unit: string, higherIsGood: boolean, series: number[], first = false): Kpi => ({
    name,
    value,
    delta: hasPrev ? `${first ? prevWord : ""}${sign(diff, unit)}` : null,
    good: higherIsGood ? diff >= 0 : diff <= 0,
    series,
  });
  const ppv = ratio(c.views, c.visits);
  const pppv = ratio(p.views, p.visits);
  const avg = ratio(c.sec, c.leaves);
  const pavg = ratio(p.sec, p.leaves);
  const bounce = ratio(c.single, c.visits);
  const pbounce = ratio(p.single, p.visits);
  const read = ratio(c.postEnds, c.postViews);
  const pread = ratio(p.postEnds, p.postViews);
  return [
    mk("방문", fmtNum(c.visits), rel(c.visits, p.visits), "%", true, s.daily.map((d) => d.visits), true),
    mk("페이지 열기", fmtNum(c.views), rel(c.views, p.views), "%", true, s.daily.map((d) => d.views)),
    mk("방문당 페이지", ppv.toFixed(1), Math.round((ppv - pppv) * 10) / 10, "", true, s.daily.map((d) => ratio(d.views, d.visits))),
    mk("평균 본 시간", duration(avg), Math.round(avg - pavg), "초", true, s.daily.map((d) => ratio(d.sec, d.leaves))),
    mk("한 페이지만 보고 나감", pctText(bounce), Math.round((bounce - pbounce) * 100), "%p", false, s.daily.map((d) => ratio(d.single, d.visits))),
    mk("글 끝까지 읽음", pctText(read), Math.round((read - pread) * 100), "%p", true, s.daily.map((d) => ratio(d.postEnds, d.postViews))),
  ];
}

// ── 바탕 부품 ─────────────────────────────────────────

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

function Measured({ minH, children }: { minH: number; children: (w: number) => ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div ref={ref} className="min-w-0" style={{ minHeight: w ? undefined : minH }}>
      {w > 0 && children(w)}
    </div>
  );
}

function Panel({ title, guide, full, children }: { title: string; guide?: string; full?: boolean; children: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col rounded-[10px] border border-line bg-panel px-4 pb-4 pt-[18px] md:px-[18px] md:pb-[18px] ${full ? "lg:col-span-2" : ""}`}>
      <h2 className="m-0 text-base font-semibold text-ink">{title}</h2>
      {guide && (
        <p className="m-0 mb-4 mt-1 flex items-start gap-1.5 text-xs leading-[1.6] text-muted">
          <InfoIcon size={14} className="mt-[2px]" />
          <span className="min-w-0">{guide}</span>
        </p>
      )}
      {!guide && <div className="mb-4" />}
      {children}
    </section>
  );
}

function Read({ children }: { children: ReactNode }) {
  return <p className="m-0 mt-4 rounded-lg bg-panel2 px-3 py-2.5 text-sm leading-[1.6] text-ink-soft [&_b]:font-semibold [&_b]:text-ink">{children}</p>;
}

/**
 * 기록이 없을 때의 칸 — 칸 제목과 안내는 그대로 두고 그래프 자리만 이 상자가 채운다. 칸째 빼고 상자 하나만
 * 남기던 때는 무엇이 나올 화면인지 알 수 없어 오류처럼 보였다 (12/19). 상자는 그래프가 설 높이만큼 늘리고
 * 글은 가로·세로 가운데에 둔다 — 탭 빈 화면(components/ui.tsx EmptyState fill)과 같은 기준.
 * 칸 아래 여백은 칸 좌우 여백과 같다(Panel pb).
 * `fill`은 칸 없이 페이지 전체가 빈 때(불러오는 중·오류)로, 브라우저 화면 아래까지 늘린다.
 */
function Empty({ children = "이 기간에 쌓인 기록이 없습니다.", fill }: { children?: ReactNode; fill?: boolean }) {
  return (
    <p
      role="status"
      className={`m-0 flex flex-1 items-center justify-center rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted ${
        fill ? "" : "min-h-[160px]"
      }`}
    >
      {children}
    </p>
  );
}

function Raw({ head, rows, hideXs = [] }: { head: string[]; rows: (string | number)[][]; hideXs?: number[] }) {
  return (
    // 칸 아래 줄: 칸이 옆 칸 높이로 늘어나도 맨 아래에 붙고, 위 구분선과 칸 아래 끝 사이 가운데에 글자가 온다
    <div className="-mb-4 mt-auto pt-4 md:-mb-[18px]">
    <details className="group border-t border-line">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 rounded text-sm text-ink-soft hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        원데이터 보기
        <ChevronDown size={16} className="transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="overflow-x-auto pb-4 md:pb-[18px]">
        <table className="w-full border-collapse text-xs md:text-sm">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th
                  key={h}
                  scope="col"
                  className={`whitespace-nowrap border-b border-line px-1 py-2 font-medium text-muted md:px-1.5 ${i ? "text-right" : "text-left"} ${hideXs.includes(i) ? "max-[520px]:hidden" : ""}`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} className="[&:last-child>td]:border-b-0">
                {r.map((c, i) => (
                  <td
                    key={i}
                    className={`border-b border-line px-1 py-2 tabular-nums md:px-1.5 ${i ? "text-right text-ink-soft" : "text-left text-ink"} ${hideXs.includes(i) ? "max-[520px]:hidden" : ""}`}
                  >
                    {typeof c === "number" ? fmtNum(c) : c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string; line?: boolean; dot?: boolean }[] }) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-ink-soft">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <i
            className={`inline-block ${it.line ? "h-[3px] w-3.5 rounded-sm" : it.dot ? "size-2.5 rounded-full" : "size-2.5 rounded-sm"}`}
            style={{ background: it.color }}
          />
          {it.label}
        </span>
      ))}
    </div>
  );
}

function NumBadge({ n, color }: { n: number; color: string }) {
  return (
    <b className="inline-flex size-5 flex-none items-center justify-center rounded-full text-2xs font-bold text-bg" style={{ background: color }}>
      {n}
    </b>
  );
}

const AX = { fontSize: 11, fill: "var(--color-muted)" } as const;

// ── 맨 위 숫자 ────────────────────────────────────────

function Spark({ data, w, color }: { data: number[]; w: number; color: string }) {
  const h = 30;
  // 값이 없어도 선이 그려질 자리를 비우지 않는다 — 빈 칸은 오류로 보였다
  if (data.length < 2 || data.every((v) => v === 0))
    return (
      <svg width={w} height={h} aria-hidden className="block">
        <line x1={1} x2={w - 1} y1={h - 3} y2={h - 3} stroke="var(--color-line-strong)" strokeWidth={1.5} strokeDasharray="3 4" strokeLinecap="round" />
      </svg>
    );
  const mn = Math.min(...data);
  const mx = Math.max(...data);
  const sx = (w - 4) / (data.length - 1);
  const pts = data.map((v, i) => [i * sx + 1, h - 3 - ((v - mn) / (mx - mn || 1)) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} aria-hidden className="block">
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}

function KpiRow({ items, all }: { items: Kpi[]; all?: string }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-[10px] border border-line bg-panel md:grid-cols-3 lg:grid-cols-6">
      {items.map((k, i) => (
        <div
          key={k.name}
          className={`min-w-0 border-line p-3 md:p-[18px] ${i % 2 ? "border-l" : ""} ${i >= 2 ? "border-t" : ""} md:border-l md:border-t-0 md:[&:nth-child(3n+1)]:border-l-0 md:[&:nth-child(n+4)]:border-t lg:border-t-0 lg:[&:nth-child(n)]:border-l lg:[&:nth-child(1)]:border-l-0 lg:[&:nth-child(n+4)]:border-t-0`}
        >
          <span className="block text-sm text-ink-soft">{k.name}</span>
          <b className="mt-1 block text-xl font-bold tabular-nums text-ink">{k.value}</b>
          <span className={`block text-xs ${k.delta == null ? "text-muted" : k.good ? "text-accent" : "text-warn"}`}>{k.delta ?? all ?? "앞 기간 기록 없음"}</span>
          <div className="mt-2">
            <Measured minH={30}>{(w) => <Spark data={k.series} w={w} color={k.good || k.delta == null ? "var(--color-accent)" : "var(--color-warn)"} />}</Measured>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── 날짜별 방문 ───────────────────────────────────────

function DailyChart({ rows, w }: { rows: DayRow[]; w: number }) {
  const h = w < 520 ? 170 : 220;
  const pl = 34;
  const pr = 34;
  const pt = 18;
  const pb = 24;
  const top = Math.max(4, ...rows.map((r) => r.views));
  const step = top <= 10 ? 2 : top <= 50 ? 10 : top <= 250 ? 50 : 10 ** Math.floor(Math.log10(top));
  const mx = Math.ceil(top / step) * step;
  const ticks = Array.from({ length: mx / step + 1 }, (_, i) => i * step);
  const n = rows.length;
  const x = (i: number) => pl + (n > 1 ? (i * (w - pl - pr)) / (n - 1) : (w - pl - pr) / 2);
  const y = (v: number) => pt + (h - pt - pb) * (1 - v / mx);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const visits = rows.map((r) => r.visits);
  const views = rows.map((r) => r.views);
  const labelEvery = Math.max(1, Math.ceil(n / (w < 520 ? 4 : 8)));
  const pk = visits.indexOf(Math.max(...visits));
  return (
    <svg width={w} height={h} role="img" aria-label="날짜별 방문과 페이지 열기" className="block">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pl} x2={w - pr} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
          <text x={pl - 6} y={y(t) + 4} textAnchor="end" {...AX}>
            {t}
          </text>
        </g>
      ))}
      {rows.map((r, i) =>
        i % labelEvery === 0 || i === n - 1 ? (
          <text key={r.date} x={x(i)} y={h - 6} textAnchor="middle" {...AX}>
            {md(r.date)}
          </text>
        ) : null,
      )}
      <path d={`${path(visits)} L${x(n - 1)} ${y(0)} L${x(0)} ${y(0)}Z`} fill="var(--color-accent)" opacity={0.12} />
      <path d={path(views)} fill="none" stroke="var(--color-post-1)" strokeWidth={2} strokeLinejoin="round" />
      <path d={path(visits)} fill="none" stroke="var(--color-accent)" strokeWidth={2.5} strokeLinejoin="round" />
      {rows.map((r, i) =>
        r.post ? (
          <circle key={r.date} cx={x(i)} cy={y(r.visits)} r={4.5} fill="var(--color-warn)" stroke="var(--color-panel)" strokeWidth={2}>
            <title>{`${md(r.date)} 글이 나온 날`}</title>
          </circle>
        ) : null,
      )}
      {visits[pk] > 0 && (
        <text x={x(pk)} y={y(visits[pk]) - 10} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--color-ink)">
          {visits[pk]}
        </text>
      )}
      <text x={w - pr + 6} y={y(views[n - 1]) + 4} fontSize={12} fill="var(--color-post-1)">
        {views[n - 1]}
      </text>
      <text x={w - pr + 6} y={y(visits[n - 1]) + (Math.abs(y(visits[n - 1]) - y(views[n - 1])) < 12 ? 16 : 4)} fontSize={12} fill="var(--color-accent)">
        {visits[n - 1]}
      </text>
    </svg>
  );
}

function dailyRead(rows: DayRow[], total: number): ReactNode {
  if (total < MIN_READ) return null;
  const pk = rows.reduce((a, b) => (b.visits > a.visits ? b : a));
  const after = new Set<string>();
  rows.forEach((r, i) => {
    if (r.post) {
      after.add(r.date);
      if (rows[i + 1]) after.add(rows[i + 1].date);
    }
  });
  const a = rows.filter((r) => after.has(r.date));
  const b = rows.filter((r) => !after.has(r.date));
  let cmp: ReactNode = null;
  if (a.length >= 3 && b.length >= 3) {
    const av = sum(a).visits / a.length;
    const bv = sum(b).visits / b.length;
    const diff = bv > 0 ? Math.round(((av - bv) / bv) * 100) : 0;
    if (Math.abs(diff) >= 10)
      cmp = (
        <>
          {" "}
          글이 나온 날과 그다음 날은 하루 평균 <b>{av.toFixed(0)}</b>번으로, 나머지 날보다 {Math.abs(diff)}% {diff > 0 ? "많습니다" : "적습니다"}.
        </>
      );
  }
  return (
    <Read>
      방문이 가장 많은 날은{" "}
      <b>
        {md(pk.date)} ({fmtNum(pk.visits)})
      </b>
      입니다.{cmp}
    </Read>
  );
}

// ── 가로 막대 ─────────────────────────────────────────

function Bar({ pct, color, label, inside }: { pct: number; color: string; label: string; inside?: boolean }) {
  const w = Math.max(0, Math.min(100, pct));
  const showIn = inside && w > 45;
  return (
    <div className="relative h-[22px] rounded bg-panel2">
      <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${w}%`, background: color }} />
      <span
        className={`absolute inset-y-0 flex items-center whitespace-nowrap text-xs tabular-nums ${showIn ? "font-bold text-bg" : "text-ink"}`}
        style={showIn ? { left: 6 } : { left: `calc(${w}% + 6px)` }}
      >
        {label}
      </span>
    </div>
  );
}

function Sources({ s }: { s: Stats }) {
  const total = s.sources.reduce((a, r) => a + r.visits, 0);
  if (!total) return <Empty />;
  const top = s.sources.slice(0, 6);
  const rest = s.sources.slice(6);
  if (rest.length)
    top.push(
      rest.reduce((a, r) => ({ ...a, visits: a.visits + r.visits, views: a.views + r.views, single: a.single + r.single, sec: a.sec + r.sec, leaves: a.leaves + r.leaves }), {
        label: `그 밖 ${rest.length}곳`,
        visits: 0,
        views: 0,
        single: 0,
        sec: 0,
        leaves: 0,
      }),
    );
  const mx = Math.max(...top.map((r) => r.visits));
  const avg = ratio(
    s.sources.reduce((a, r) => a + r.views, 0),
    total,
  );
  const pmx = Math.max(avg, ...top.map((r) => ratio(r.views, r.visits))) * 1.15 || 1;
  const enough = s.sources.filter((r) => r.visits >= 5);
  const deep = enough.length >= 2 ? enough.reduce((a, b) => (ratio(b.views, b.visits) > ratio(a.views, a.visits) ? b : a)) : null;
  return (
    <>
      <Legend items={[{ label: "방문", color: "var(--color-accent)" }, { label: "방문당 페이지", color: "var(--color-post-1)" }]} />
      <div className="grid grid-cols-[minmax(80px,36%)_1fr] items-center gap-x-2.5 gap-y-2 text-sm md:grid-cols-[minmax(96px,34%)_1fr]">
        {top.map((r) => {
          const pp = ratio(r.views, r.visits);
          return (
            <div key={r.label} className="contents">
              <div className="truncate text-ink">{r.label}</div>
              <div className="min-w-0">
                <Bar pct={(r.visits / mx) * 100} color="var(--color-accent)" label={`${fmtNum(r.visits)} · ${pctText(r.visits / total)}`} inside />
                <div className="relative mt-[3px] h-2">
                  <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${(pp / pmx) * 100}%`, background: "var(--color-post-1)" }} />
                  <div className="absolute -inset-y-[3px] border-l border-dashed border-ink-soft" style={{ left: `${(avg / pmx) * 100}%` }} />
                  <span className="absolute -top-[3px] whitespace-nowrap text-2xs tabular-nums text-post-1" style={{ left: `calc(${(pp / pmx) * 100}% + 6px)` }}>
                    {pp.toFixed(1)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {total >= MIN_READ && (
        <Read>
          가장 많이 들어오는 곳은 <b>{s.sources[0].label}</b>입니다.
          {deep && deep.label !== s.sources[0].label && (
            <>
              {" "}
              방문당 페이지는 <b>{deep.label}</b>이 {ratio(deep.views, deep.visits).toFixed(1)}로 가장 높습니다.
            </>
          )}
        </Read>
      )}
      <Raw
        head={["들어온 곳", "방문", "방문당 페이지", "한 페이지만", "평균 시간"]}
        rows={s.sources.map((r) => [r.label, r.visits, ratio(r.views, r.visits).toFixed(1), pctText(ratio(r.single, r.visits)), mmss(ratio(r.sec, r.leaves))])}
        hideXs={[3]}
      />
    </>
  );
}

function Funnel({ s }: { s: Stats }) {
  const f = s.funnel;
  if (!f.visits) return <Empty />;
  const steps: [string, number][] = [
    ["들어온 방문", f.visits],
    ["글을 엶", f.post],
    ["글을 절반 넘게 읽음", f.half],
    ["글을 끝까지 읽음", f.end],
  ];
  // 단계마다 앞 단계에 든 방문만 센다(글을 엶 → 절반 → 끝) — 두 페이지 이상은 글을 열지 않은 방문도 들어 단계로 두지 않는다
  let worst = -1;
  let worstDrop = 0;
  steps.forEach((st, i) => {
    if (!i) return;
    const drop = 1 - ratio(st[1], steps[i - 1][1]);
    if (drop > worstDrop) {
      worstDrop = drop;
      worst = i;
    }
  });
  return (
    <>
      <div className="flex flex-col gap-2">
        {steps.map(([name, n], i) => {
          const drop = i ? 1 - ratio(n, steps[i - 1][1]) : 0;
          return (
            <div key={name}>
              {i > 0 && drop > 0 && (
                <div
                  className={`mb-1 pl-[calc(min(36%,140px)+10px)] text-xs ${i === worst && f.visits >= MIN_READ ? "font-bold text-warn" : "text-muted"}`}
                >
                  {pctText(drop)} 빠짐
                </div>
              )}
              <div className="grid grid-cols-[minmax(0,min(36%,140px))_1fr] items-center gap-2.5 text-sm">
                <span className="text-ink">{name}</span>
                <div className="min-w-0">
                  <div
                    className="flex h-[30px] items-center whitespace-nowrap rounded px-2 text-xs font-bold tabular-nums text-bg"
                    style={{
                      width: `${Math.max(ratio(n, f.visits) * 100, 14)}%`,
                      background: "var(--color-accent)",
                    }}
                  >
                    {fmtNum(n)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {f.visits >= MIN_READ && worst > 0 && (
        <Read>
          가장 많이 빠지는 곳은{" "}
          <b>
            {steps[worst - 1][0]}에서 {steps[worst][0]}로 갈 때
          </b>
          입니다.
        </Read>
      )}
      <Raw
        head={["단계", "방문", "앞 단계 대비", "처음 대비"]}
        rows={steps.map(([name, n], i) => [name, n, i ? pctText(ratio(n, steps[i - 1][1])) : "", pctText(ratio(n, f.visits))])}
      />
    </>
  );
}

function Ctr({ s }: { s: Stats }) {
  const rows = s.ctr.filter((r) => r.imp > 0).slice(0, 8);
  if (!rows.length) return <Empty />;
  const ti = s.ctr.reduce((a, r) => a + r.imp, 0);
  const tc = s.ctr.reduce((a, r) => a + r.click, 0);
  const avg = ratio(tc, ti);
  const mx = Math.max(avg, ...rows.map((r) => ratio(r.click, r.imp))) * 1.4 || 1;
  const enough = rows.filter((r) => r.imp >= 50);
  const best = enough.length >= 2 ? enough.reduce((a, b) => (ratio(b.click, b.imp) > ratio(a.click, a.imp) ? b : a)) : null;
  const worst = enough.length >= 2 ? enough.reduce((a, b) => (ratio(b.click, b.imp) < ratio(a.click, a.imp) ? b : a)) : null;
  return (
    <>
      <div className="grid grid-cols-[minmax(80px,36%)_1fr] items-center gap-x-2.5 gap-y-2.5 text-sm md:grid-cols-[minmax(96px,34%)_1fr]">
        {rows.map((r) => {
          const p = ratio(r.click, r.imp);
          return (
            <div key={r.at} className="contents">
              <div className="min-w-0">
                <div className="truncate text-ink">{r.label}</div>
                <div className="text-2xs text-muted">노출 {fmtNum(r.imp)}</div>
              </div>
              <div className="relative min-w-0">
                <Bar pct={(p / mx) * 100} color={p >= avg ? "var(--color-accent)" : "var(--color-warn)"} label={`${(p * 100).toFixed(1)}%`} />
                <div className="absolute -inset-y-[3px] border-l border-dashed border-ink-soft" style={{ left: `${(avg / mx) * 100}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3">
        <Legend items={[{ label: "평균보다 높음", color: "var(--color-accent)" }, { label: "평균보다 낮음", color: "var(--color-warn)" }]} />
      </div>
      {best && worst && best.at !== worst.at && (
        <Read>
          <b>{best.label}</b>가 가장 잘 눌리고, <b>{worst.label}</b>는 가장 덜 눌립니다.
        </Read>
      )}
      <Raw head={["자리", "노출", "클릭", "클릭률"]} rows={s.ctr.map((r) => [r.label, r.imp, r.click, r.imp ? `${(ratio(r.click, r.imp) * 100).toFixed(1)}%` : "—"])} />
    </>
  );
}

// ── 요일·시간대 ───────────────────────────────────────

const WD = ["월", "화", "수", "목", "금", "토", "일"];

function Heat({ s }: { s: Stats }) {
  const all = s.heat.flat();
  const total = all.reduce((a, b) => a + b, 0);
  if (!total) return <Empty />;
  const mx = Math.max(...all);
  const byHour = Array.from({ length: 24 }, (_, h) => s.heat.reduce((a, row) => a + row[h], 0));
  let peak = 0;
  let peakSum = -1;
  for (let h = 0; h < 24; h++) {
    const v = byHour[h] + byHour[(h + 1) % 24] + byHour[(h + 2) % 24];
    if (v > peakSum) {
      peakSum = v;
      peak = h;
    }
  }
  const weekday = s.heat.slice(0, 5).flat().reduce((a, b) => a + b, 0) / 5;
  const weekend = s.heat.slice(5).flat().reduce((a, b) => a + b, 0) / 2;
  const grid = "grid grid-cols-[18px_repeat(24,minmax(0,1fr))] gap-px text-2xs text-muted md:grid-cols-[22px_repeat(24,minmax(0,1fr))] md:gap-0.5";
  return (
    <>
      <div className={grid} role="img" aria-label="요일과 시간대별 방문 수">
        {s.heat.map((row, d) => (
          <div key={d} className="contents">
            <span className="flex items-center">{WD[d]}</span>
            {row.map((v, h) => (
              <div
                key={h}
                className="aspect-square rounded-[2px]"
                style={v ? { background: "var(--color-accent)", opacity: 0.12 + (0.88 * v) / mx } : { background: "var(--color-panel2)" }}
                title={`${WD[d]} ${h}시 ${v}`}
              />
            ))}
          </div>
        ))}
      </div>
      <div className={`${grid} mt-1`} aria-hidden>
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h}>{h % 6 === 0 ? h : ""}</span>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-2xs text-muted" aria-hidden>
        적음
        {[0.12, 0.35, 0.6, 0.85, 1].map((o) => (
          <i key={o} className="inline-block h-2.5 w-3.5 rounded-[2px] bg-accent" style={{ opacity: o }} />
        ))}
        많음
      </div>
      {total >= MIN_READ && (
        <Read>
          방문은{" "}
          <b>
            {peak}–{(peak + 3) % 24}시
          </b>
          에 가장 많고, 하루 평균으로는 {weekend > weekday * 1.1 ? "주말" : weekday > weekend * 1.1 ? "평일" : "평일과 주말이 비슷하게"}
          {weekend > weekday * 1.1 || weekday > weekend * 1.1 ? "이 더 많습니다." : " 들어옵니다."}
        </Read>
      )}
      <Raw
        head={["요일", "0–5시", "6–11시", "12–17시", "18–23시", "합"]}
        rows={s.heat.map((r, d) => [WD[d], ...[0, 6, 12, 18].map((a) => r.slice(a, a + 6).reduce((x, y) => x + y, 0)), r.reduce((x, y) => x + y, 0)])}
      />
    </>
  );
}

// ── 페이지 산점도 ─────────────────────────────────────

/** 눌러서 보는 페이지 하나의 기록 — 어디서 왔고, 어디까지 읽었고, 읽은 뒤 어디로 갔나 (12/30) */
function DetailBars({ title, rows, total }: { title: string; rows: { label: string; n: number; href?: string }[]; total: number }) {
  return (
    <div className="min-w-0">
      <h4 className="m-0 mb-2 text-sm font-semibold text-ink">{title}</h4>
      {rows.length ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[minmax(0,46%)_1fr] items-center gap-3 text-xs">
              <span className="truncate text-ink-soft" title={r.label}>
                {r.label}
              </span>
              <span className="flex items-center gap-2">
                <span className="h-2 flex-1 overflow-hidden rounded bg-line">
                  <span className="block h-full rounded bg-accent" style={{ width: `${Math.min(1, ratio(r.n, total)) * 100}%` }} />
                </span>
                <span className="w-9 flex-none text-right tabular-nums text-ink">{pctText(Math.min(1, ratio(r.n, total)))}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-xs text-muted">없음</p>
      )}
    </div>
  );
}

function PageDetailView({ row, days, titleId, onClose }: { row: PageRow; days: StatRange; titleId?: string; onClose?: () => void }) {
  const [d, setD] = useState<PageDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetch(`/api/private/stats?days=${days}&page=${encodeURIComponent(row.path)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: PageDetail) => alive && setD(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [row.path, days]);
  const sec = ratio(row.sec, row.leaves);
  const end = ratio(row.ends, row.people);
  const cur = d?.path === row.path ? d : null;
  // 연 사람이 적으면 평균과 비교하지 않는다 — 한두 명이 오래 본 것을 잘된 글로 읽게 된다
  const avg = row.people >= 10 ? cur?.avg : null;
  const cells: [string, string, string | null, boolean][] = [
    ["방문", fmtNum(row.people), null, true],
    ["평균 본 시간", duration(sec), avg ? `글 평균 ${duration(avg.sec)}` : null, !avg || sec >= avg.sec],
    ["끝까지 읽음", pctText(end), avg ? `글 평균 ${pctText(avg.end)}` : null, !avg || end >= avg.end],
  ];
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h3 id={titleId} className="m-0 text-base font-semibold leading-[1.5] text-ink">
            {row.title ?? row.label}
          </h3>
          {onClose && (
            <button type="button" onClick={onClose} aria-label="닫기" className="hit relative mt-0.5 flex size-6 flex-none items-center justify-center rounded text-muted hover:text-ink">
              <XMark size={18} />
            </button>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-4 text-xs text-muted">
          {row.title && <span>{row.label}</span>}
          <a href={row.path} target="_blank" rel="noopener" className="inline-flex min-h-[44px] items-center gap-1 text-accent hover:underline">
            페이지 열기 <Arrow dir="out" />
          </a>
        </div>
        <dl className="m-0 mt-1 grid grid-cols-3 rounded-lg border border-line">
          {cells.map(([name, value, cmp, good], i) => (
            <div key={name} className={`min-w-0 border-line px-2.5 py-3 md:px-3 ${i ? "border-l" : ""}`}>
              <dt className="text-xs text-ink-soft">{name}</dt>
              <dd className={`m-0 mt-0.5 whitespace-nowrap text-base font-bold tabular-nums md:text-lg ${good ? "text-ink" : "text-warn"}`}>{value}</dd>
              {cmp && <dd className="m-0 text-xs text-muted">{cmp}</dd>}
            </div>
          ))}
        </dl>
      </div>
      {failed ? (
        <p className="m-0 text-sm text-muted">기록을 불러오지 못했습니다.</p>
      ) : !cur ? (
        <p className="m-0 min-h-[240px] text-sm text-muted">불러오는 중</p>
      ) : (
        <>
          <DetailBars title="읽은 깊이" total={cur.people} rows={[25, 50, 75, 100].map((p, i) => ({ label: p === 100 ? "끝까지" : `${p}% 지점`, n: cur.depth[i] }))} />
          <DetailBars title="들어온 곳" total={cur.people} rows={cur.from} />
          <DetailBars title="읽은 뒤 간 곳" total={cur.people} rows={cur.next} />
          <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-ink-soft [&_b]:ml-1 [&_b]:font-semibold [&_b]:tabular-nums [&_b]:text-ink">
            <span>
              영상·사진 연 방문<b>{fmtNum(cur.media)}</b>
            </span>
            <span>
              공유<b>{fmtNum(cur.shares)}</b>
            </span>
            <span>
              바깥 링크 누름<b>{fmtNum(cur.outs)}</b>
            </span>
          </p>
        </>
      )}
    </div>
  );
}

function PagesScatter({ s }: { s: Stats }) {
  const [onlyPosts, setOnlyPosts] = useState(true);
  const [picked, setPicked] = useState<string | null>(null);
  const [mock, setMock] = useState("a");
  useEffect(() => setMock(new URLSearchParams(location.search).get("v") ?? "a"), []);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = onlyPosts ? s.posts : s.pages;
  const open = list.find((p) => p.path === picked) ?? null;
  // 점이 겹치면 뒤에 깔린 점이 안 보인다 — 점이나 아래 목록 줄에 올린 것을 맨 앞으로 꺼내 그린다 (12/19)
  const [hot, setHot] = useState<number | null>(null);
  const pages = list.slice(0, 8);
  const toggle = (
    <div role="group" aria-label="보는 페이지" className={`${SEG_WRAP} mb-4`}>
      {[true, false].map((v) => (
        <button key={String(v)} type="button" aria-pressed={onlyPosts === v} onClick={() => setOnlyPosts(v)} className={segBtn(onlyPosts === v)}>
          {v ? "글" : "전체 페이지"}
        </button>
      ))}
    </div>
  );
  if (!pages.length)
    return (
      <>
        {toggle}
        <Empty />
      </>
    );
  // 점은 많이 열린 8개까지, 목록은 12개까지
  const rows = list.map((p) => ({ ...p, avg: ratio(p.sec, p.leaves), read: ratio(p.ends, p.people) }));
  const pts = rows.slice(0, 8);
  const allSec = pts.reduce((a, p) => a + p.sec, 0);
  const allLeaves = pts.reduce((a, p) => a + p.leaves, 0);
  const ax = ratio(allSec, allLeaves);
  const ay = ratio(
    pts.reduce((a, p) => a + p.ends, 0),
    pts.reduce((a, p) => a + p.people, 0),
  );
  // 가장 오래 머문 점이 오른쪽 끝에 붙지 않게 15% 여유를 두고 분 단위로 올린다
  const xm = Math.max(60, Math.ceil((Math.max(...pts.map((p) => p.avg), ax) * 1.15) / 60) * 60);
  const ym = Math.min(1, Math.max(0.2, Math.ceil((Math.max(...pts.map((p) => p.read), ay) * 1.1) / 0.2) * 0.2));
  const maxViews = Math.max(...pts.map((p) => p.views));
  const enough = pts.filter((p) => p.people > 10);
  const bestRead = enough.length >= 2 ? enough.reduce((a, b) => (b.read > a.read ? b : a)) : null;
  const most = pts[0];
  // 넓은 화면의 오른쪽 칸은 비워 두지 않는다 — 고르기 전에는 1번
  const shown = open ?? rows[0];
  const xStep = xm <= 180 ? 60 : xm <= 600 ? 120 : 300;
  return (
    <>
      {toggle}
      <Measured minH={240}>
        {(w) => {
          const h = w < 520 ? 240 : 300;
          const pl = 40;
          const pr = 16;
          const pt = 14;
          const pb = 34;
          const x = (v: number) => pl + (v / xm) * (w - pl - pr);
          const y = (v: number) => pt + (1 - v / ym) * (h - pt - pb);
          const quads: [number, number, number, number, string, string, "start" | "end", number, number][] = [
            [x(ax), pt, w - pr - x(ax), y(ay) - pt, "var(--color-accent)", "오래·끝까지 읽음", "end", w - pr - 6, pt + 14],
            [pl, pt, x(ax) - pl, y(ay) - pt, "var(--color-post-1)", "짧게·끝까지", "start", pl + 6, pt + 14],
            [x(ax), y(ay), w - pr - x(ax), h - pb - y(ay), "var(--color-post-3)", "오래·중간에 나감", "end", w - pr - 6, y(ay) + 15],
            [pl, y(ay), x(ax) - pl, h - pb - y(ay), "var(--color-warn)", "짧게·중간에 나감", "start", pl + 6, y(ay) + 15],
          ];
          const yTicks = Array.from({ length: Math.round(ym / 0.2) + 1 }, (_, i) => i * 0.2);
          const xTicks = Array.from({ length: Math.floor(xm / xStep) + 1 }, (_, i) => i * xStep);
          return (
            <svg width={w} height={h} role="img" aria-label="페이지별 머문 시간과 끝까지 읽은 비율" className="block">
              {quads.map((q) => (
                <g key={q[5]}>
                  <rect x={q[0]} y={q[1]} width={Math.max(0, q[2])} height={Math.max(0, q[3])} fill={q[4]} opacity={0.07} />
                  <text x={q[7]} y={q[8]} fontSize={12} fill={q[4]} textAnchor={q[6]}>
                    {q[5]}
                  </text>
                </g>
              ))}
              <line x1={x(ax)} x2={x(ax)} y1={pt} y2={h - pb} stroke="var(--color-ink-soft)" strokeDasharray="3 3" />
              <line x1={pl} x2={w - pr} y1={y(ay)} y2={y(ay)} stroke="var(--color-ink-soft)" strokeDasharray="3 3" />
              {yTicks.map((t) => (
                <text key={t} x={pl - 6} y={y(t) + 4} textAnchor="end" {...AX}>
                  {Math.round(t * 100)}%
                </text>
              ))}
              {xTicks.map((t) => (
                <text key={t} x={x(t)} y={h - pb + 16} textAnchor="middle" {...AX}>
                  {t === 0 ? "0분" : `${t / 60}분`}
                </text>
              ))}
              <text x={w - pr} y={h - 4} textAnchor="end" {...AX}>
                평균 머문 시간
              </text>
              {pts
                .map((p, i) => ({ p, i }))
                .sort((a, b) => (a.i === hot ? 1 : b.i === hot ? -1 : 0))
                .map(({ p, i }) => {
                const r = w < 520 ? 6 + Math.sqrt(p.views / maxViews) * 8 : 7 + Math.sqrt(p.views / maxViews) * 13;
                // 큰 점이 그래프 칸 밖으로 잘리지 않게 칸 안으로 민다
                const cx = Math.min(w - pr - r, Math.max(pl + r, x(p.avg)));
                const cy = Math.min(h - pb - r, Math.max(pt + r, y(p.read)));
                return (
                  <g key={p.path} onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)} className="cursor-default">
                    <circle cx={cx} cy={cy} r={r} fill={SERIES[i]} opacity={hot === i ? 1 : 0.88} stroke={hot === i ? "var(--color-ink)" : undefined} strokeWidth={hot === i ? 1.5 : undefined}>
                      <title>{p.label}</title>
                    </circle>
                    <text x={cx} y={cy + 4} fontSize={w < 520 ? 10 : 11} fontWeight={700} fill="var(--color-bg)" textAnchor="middle">
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          );
        }}
      </Measured>
      <div className={`mt-4 border-t border-line pt-3 ${mock === "a" ? "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6" : ""}`}>
        <ol className={`m-0 list-none p-0 ${mock === "a" ? "" : "grid grid-cols-1 gap-x-6 md:grid-cols-2"}`}>
          {rows.map((p, i) => {
            const on = mock === "a" && shown?.path === p.path;
            return (
              <li key={p.path} onPointerEnter={() => setHot(i)} onPointerLeave={() => setHot(null)} className="min-w-0">
                <button
                  type="button"
                  aria-expanded={mock === "a" ? open?.path === p.path : undefined}
                  aria-haspopup={mock === "b" ? "dialog" : undefined}
                  onClick={() => {
                    if (mock === "b") {
                      setPicked(p.path);
                      dialog.current?.showModal();
                    } else setPicked(picked === p.path ? null : p.path);
                  }}
                  className={`flex min-h-[56px] w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 ${on ? (open ? "bg-panel2" : "lg:bg-panel2") : ""} ${hot === i ? "bg-panel2" : ""}`}
                >
                  <NumBadge n={i + 1} color={SERIES[i] ?? "var(--color-muted)"} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-ink">{p.title ?? p.label}</span>
                    {p.title && <span className="block truncate text-xs text-muted">{p.label}</span>}
                    <span className="block truncate text-xs tabular-nums text-ink-soft">
                      방문 {fmtNum(p.people)}, 평균 {duration(p.avg)}, 끝까지 {pctText(p.read)}
                    </span>
                  </span>
                  {mock === "a" && <ChevronDown size={16} className={`flex-none text-muted transition-transform duration-150 motion-reduce:transition-none lg:hidden ${open?.path === p.path ? "rotate-180" : ""}`} />}
                  <ChevronRight size={16} className={`flex-none text-muted ${mock === "a" ? "max-lg:hidden" : ""}`} />
                </button>
                {mock === "a" && open?.path === p.path && (
                  <div className="mb-3 mt-1 rounded-lg border border-line p-4 lg:hidden">
                    <PageDetailView row={p} days={s.days} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {mock === "a" && shown && (
          <div className="rounded-lg border border-line p-[18px] max-lg:hidden">
            <PageDetailView row={shown} days={s.days} />
          </div>
        )}
      </div>
      {mock === "b" && (
        <dialog
          ref={dialog}
          aria-labelledby="page-detail-title"
          onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
          onClose={() => setPicked(null)}
          className="m-auto max-h-[86dvh] w-[min(560px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-line bg-panel p-0 text-ink backdrop:bg-bg-deep/70"
        >
          {open && (
            <div className="p-[18px]">
              <PageDetailView row={open} days={s.days} titleId="page-detail-title" onClose={() => dialog.current?.close()} />
            </div>
          )}
        </dialog>
      )}
      {s.funnel.visits >= MIN_READ && (
        <Read>
          가장 많이 열린 곳은 <b>1</b>번 {most.label}입니다.
          {bestRead && (
            <>
              {" "}
              방문이 10번 넘은 것 중 끝까지 읽은 비율은 <b>{pts.indexOf(bestRead) + 1}</b>번이 {pctText(bestRead.read)}로 가장 높습니다.
            </>
          )}
        </Read>
      )}
      <Raw
        head={["번호", "페이지", "열기", "평균 시간", "끝까지"]}
        rows={list.map((p, i) => [i + 1, p.title ?? p.label, p.views, mmss(ratio(p.sec, p.leaves)), pctText(ratio(p.ends, p.people))])}
        hideXs={[0]}
      />
    </>
  );
}

// ── 쇼츠·게시물 시청 ──────────────────────────────────

function Retention({ s }: { s: Stats }) {
  const vids = s.media.slice(0, 5);
  if (!vids.length) return <Empty />;
  const xs = [0, 25, 50, 75, 100];
  const curve = (v: Stats["media"][number]) => [1, ratio(v.p25, v.opens), ratio(v.p50, v.opens), ratio(v.p75, v.opens), ratio(v.p100, v.opens)].map((p) => Math.min(1, p));
  const enough = vids.filter((v) => v.opens >= 10);
  const best = enough.length >= 2 ? enough.reduce((a, b) => (ratio(b.p100, b.opens) > ratio(a.p100, a.opens) ? b : a)) : null;
  return (
    <>
      <Measured minH={200}>
        {(w) => {
          const h = 200;
          const pl = 36;
          const pr = 34;
          const pt = 12;
          const pb = 26;
          const x = (v: number) => pl + (v / 100) * (w - pl - pr);
          const y = (v: number) => pt + (1 - v) * (h - pt - pb);
          return (
            <svg width={w} height={h} role="img" aria-label="영상별 시청 유지 곡선" className="block">
              {[0, 0.5, 1].map((t) => (
                <g key={t}>
                  <line x1={pl} x2={w - pr} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
                  <text x={pl - 6} y={y(t) + 4} textAnchor="end" {...AX}>
                    {t * 100}%
                  </text>
                </g>
              ))}
              {xs.map((t) => (
                <text key={t} x={x(t)} y={h - 6} textAnchor={t === 0 ? "start" : t === 100 ? "end" : "middle"} {...AX}>
                  {t === 0 ? "시작" : `${t}%`}
                </text>
              ))}
              {vids.map((v, i) => {
                const c = curve(v);
                const d = c.map((p, j) => `${j ? "L" : "M"}${x(xs[j]).toFixed(1)} ${y(p).toFixed(1)}`).join("");
                return (
                  <g key={v.id}>
                    <path d={d} fill="none" stroke={SERIES[i]} strokeWidth={2.5} strokeLinejoin="round" />
                    {c.map((p, j) =>
                      j ? (
                        <circle key={j} cx={x(xs[j])} cy={y(p)} r={3} fill={SERIES[i]}>
                          <title>{`${v.label} ${xs[j]}% 지점 ${pctText(p)}`}</title>
                        </circle>
                      ) : null,
                    )}
                    <circle cx={x(100) + 20} cy={y(c[4])} r={9} fill={SERIES[i]} />
                    <text x={x(100) + 20} y={y(c[4]) + 4} fontSize={11} fontWeight={700} fill="var(--color-bg)" textAnchor="middle">
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          );
        }}
      </Measured>
      <ol className="m-0 mt-3 grid list-none grid-cols-1 gap-x-4 gap-y-1.5 p-0 text-xs text-ink-soft">
        {vids.map((v, i) => (
          <li key={v.id} className="flex min-w-0 items-baseline gap-2">
            <NumBadge n={i + 1} color={SERIES[i]} />
            <span className="min-w-0">
              <span className="text-ink">{v.label}</span>{" "}
              <span className="tabular-nums">
                열기 {fmtNum(v.opens)} · 끝까지 {pctText(ratio(v.p100, v.opens))}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {best && (
        <Read>
          끝까지 본 비율은 <b>{vids.indexOf(best) + 1}</b>번이 {pctText(ratio(best.p100, best.opens))}로 가장 높습니다.
        </Read>
      )}
      <Raw head={["영상", "열기", "25%", "50%", "75%", "100%"]} rows={s.media.map((v) => [v.label, v.opens, v.p25, v.p50, v.p75, v.p100])} />
    </>
  );
}

// ── 그 밖의 행동 ──────────────────────────────────────

type Part = { label: string; n: number; color: string; dim?: boolean };

function Stack({ title, total, parts }: { title: string; total: number; parts: Part[] }) {
  const sumParts = parts.reduce((a, p) => a + p.n, 0);
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex justify-between text-sm">
        <span className="text-ink">{title}</span>
        <em className="not-italic tabular-nums text-muted">{fmtNum(total)}</em>
      </div>
      {sumParts > 0 ? (
        <>
          <div className="flex h-6 gap-0.5 overflow-hidden rounded">
            {parts
              .filter((p) => p.n > 0)
              .map((p) => (
                <span
                  key={p.label}
                  className={`flex min-w-0 items-center justify-center overflow-hidden whitespace-nowrap text-2xs font-bold ${p.dim ? "text-ink-soft" : "text-bg"}`}
                  style={{ flex: p.n, background: p.color }}
                  title={`${p.label} ${p.n}`}
                >
                  {p.n / sumParts > 0.2 ? `${p.label} ${fmtNum(p.n)}` : ""}
                </span>
              ))}
          </div>
          <div className="mt-1.5">
            <Legend items={parts.map((p) => ({ label: `${p.label} ${fmtNum(p.n)}`, color: p.color }))} />
          </div>
        </>
      ) : (
        <div className="h-6 rounded bg-panel2" />
      )}
    </div>
  );
}

function Etc({ s }: { s: Stats }) {
  const tabs = s.tabs.slice(0, 5);
  const shares = s.shares.slice(0, 5);
  const any = s.tabs.length + s.shares.length + s.search.open + s.lang.switched + s.lang.startEn > 0;
  if (!any) return <Empty />;
  const tabTotal = s.tabs.reduce((a, t) => a + t.n, 0);
  const shareTotal = s.shares.reduce((a, t) => a + t.n, 0);
  const picked = Math.min(s.search.picked, s.search.open);
  return (
    <>
      <Stack title="탭 누르기" total={tabTotal} parts={tabs.map((t, i) => ({ label: TAB_LABEL[t.key] ?? t.key, n: t.n, color: SERIES[i] }))} />
      <Stack title="공유" total={shareTotal} parts={shares.map((t, i) => ({ label: t.key, n: t.n, color: SERIES[i] }))} />
      <Stack
        title="검색 열기"
        total={s.search.open}
        parts={[
          { label: "결과 누름", n: picked, color: "var(--color-accent)" },
          { label: "안 누름", n: s.search.open - picked, color: "var(--color-line-strong)", dim: true },
        ]}
      />
      <Stack
        title="영어로 본 방문"
        total={s.lang.switched + s.lang.startEn}
        parts={[
          { label: "영어로 바꿈", n: s.lang.switched, color: "var(--color-post-1)" },
          { label: "처음부터 영어", n: s.lang.startEn, color: "var(--color-post-4)" },
        ]}
      />
      <Raw
        head={["행동", "횟수", "나눠 보기"]}
        rows={[
          ["탭 누르기", tabTotal, s.tabs.map((t) => `${TAB_LABEL[t.key] ?? t.key} ${t.n}`).join(", ") || "없음"],
          ["공유", shareTotal, s.shares.map((t) => `${t.key} ${t.n}`).join(", ") || "없음"],
          ["검색 열기", s.search.open, `결과 누름 ${picked}`],
          ["영어로 본 방문", s.lang.switched + s.lang.startEn, `바꿈 ${s.lang.switched}, 처음부터 ${s.lang.startEn} (전체 방문 ${s.lang.sessions})`],
        ]}
      />
    </>
  );
}

// ── 화면 ──────────────────────────────────────────────

export function AdminStats() {
  const [days, setDays] = useState<StatRange>(30);
  const [data, setData] = useState<Stats | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "nodb" | "error">("loading");

  useEffect(() => {
    let alive = true;
    setState("loading");
    fetch(`/api/private/stats?days=${days}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as Stats | null;
        if (!alive) return;
        setData(j);
        setState(j ? "ok" : "nodb");
      })
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, [days]);

  const k = useMemo(() => (data ? kpis(data) : []), [data]);
  const total = data ? sum(data.daily).visits : 0;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-2xl font-bold text-ink">방문 기록</h1>
        <div role="group" aria-label="기간" className={SEG_WRAP}>
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={days === r}
              onClick={() => setDays(r)}
              className={segBtn(days === r)}
            >
              {r === 0 ? "전체" : `${r}일`}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="sr-only">
        {state === "loading" ? "불러오는 중" : state === "ok" ? days === 0 ? "전체 기록" : `최근 ${days}일 기록` : ""}
      </div>

      {state === "error" && <Empty fill>기록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</Empty>}
      {state === "nodb" && <Empty fill>방문 기록을 쌓을 DB가 연결되어 있지 않습니다.</Empty>}
      {state === "loading" && !data && <Empty fill>불러오는 중</Empty>}

      {data && state !== "error" && state !== "nodb" && (
        <div className={`flex flex-col gap-4 transition-opacity duration-150 motion-reduce:transition-none ${state === "loading" ? "opacity-60" : ""}`}>
          <KpiRow items={k} all={data.days === 0 ? `${md(data.from)}부터` : undefined} />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel title="날짜별 방문" guide="선 위 점은 글이 나온 날입니다" full>
                <Legend
                  items={[
                    { label: "방문", color: "var(--color-accent)", line: true },
                    { label: "페이지 열기", color: "var(--color-post-1)", line: true },
                    { label: "글이 나온 날", color: "var(--color-warn)", dot: true },
                  ]}
                />
                <Measured minH={170}>{(w) => <DailyChart rows={data.daily} w={w} />}</Measured>
                {dailyRead(data.daily, total)}
                <Raw
                  head={["날짜", "방문", "페이지 열기", "평균 시간", "글"]}
                  rows={[...data.daily].reverse().map((d) => [md(d.date), d.visits, d.views, mmss(ratio(d.sec, d.leaves)), d.post ? "나옴" : ""])}
                  hideXs={[3]}
                />
              </Panel>
              <Panel title="유입 경로" guide="막대는 방문 수, 점선은 전체 평균 방문당 페이지입니다">
                <Sources s={data} />
              </Panel>
              <Panel title="방문 흐름" guide="들어온 방문이 어디까지 가는지">
                <Funnel s={data} />
              </Panel>
              <Panel title="자리별 클릭률" guide="화면에 보인 횟수 중 누른 비율, 점선은 전체 평균입니다">
                <Ctr s={data} />
              </Panel>
              <Panel title="요일·시간대별 방문" guide="진할수록 방문이 많습니다">
                <Heat s={data} />
              </Panel>
              <Panel title="페이지별 머문 시간과 끝까지 읽은 비율" guide="점 크기는 열린 횟수, 가운데 선은 보인 페이지들의 평균입니다" full>
                <PagesScatter s={data} />
              </Panel>
              <Panel title="쇼츠·게시물 시청" guide="팝업을 연 사람 중 그 지점까지 본 비율">
                <Retention s={data} />
              </Panel>
              <Panel title="그 밖의 행동" guide="탭 누르기, 공유, 검색, 언어 바꾸기를 몇 번 했는지">
                <Etc s={data} />
              </Panel>
            </div>
        </div>
      )}
    </div>
  );
}
