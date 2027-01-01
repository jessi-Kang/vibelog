"use client";
/** 방문 기록 화면의 스터디노트 칸 (2027-01-01) — 날짜별 방문과 다운로드, 학습지별 다운로드, 유입 경로 */
import type { StatRange } from "@/lib/stats";
import { studynoteDays, type StudynoteDay, type StudynoteStats } from "@/lib/studynote-stats";
import { fmtNum } from "@/lib/format";
import { HitColumns } from "./hover-tip";
import { GridLine, XAxis } from "./chart-axis";
import { Bar, Empty, Legend, Measured, Panel, Raw } from "./stats-parts";

/** 들어온 곳 이름 — 그 사이트의 통계 화면과 같은 말을 쓴다 */
const SRC: Record<string, string> = {
  yt: "유튜브 채널",
  "yt-post": "유튜브 게시글",
  "yt-comment": "유튜브 댓글",
  youtube: "유튜브 다른 곳",
  ig: "인스타 프로필",
  instagram: "인스타 다른 곳",
  x: "X 글",
  direct: "직접 접속",
  other: "다른 사이트",
};
const srcName = (k: string) => (Object.hasOwn(SRC, k) ? SRC[k] : k);
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const AX = { fontSize: 12, fill: "var(--color-muted)" } as const;

function Columns({ rows, w }: { rows: StudynoteDay[]; w: number }) {
  const h = w < 520 ? 180 : 220;
  const pl = 34;
  const pt = 22;
  const pb = 24;
  const top = Math.max(4, ...rows.map((r) => Math.max(r.visits, r.clicks)));
  const pow = 10 ** Math.floor(Math.log10(top / 4));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => top / s <= 4) ?? pow * 10);
  const mx = Math.ceil(top / step) * step;
  const y = (v: number) => pt + (h - pt - pb) * (1 - v / mx);
  const slot = (w - pl) / rows.length;
  const bw = Math.min(56, (slot * 0.7) / 2);
  const every = Math.max(1, Math.ceil(rows.length / (w < 520 ? 5 : 10)));
  return (
    <svg width={w} height={h} role="img" aria-label="날짜별 학습지 방문과 다운로드 누름" className="block">
      {Array.from({ length: Math.round(mx / step) + 1 }, (_, i) => i * step).map((t) => (
        <g key={t}>
          {t > 0 && <GridLine x1={pl} x2={w} y={y(t)} />}
          <text x={pl - 6} y={y(t) + 4} textAnchor="end" {...AX}>
            {t}
          </text>
        </g>
      ))}
      {rows.map((r, i) => {
        const cx = pl + slot * (i + 0.5);
        return (
          <g key={r.date}>
            <rect x={cx - bw - 1} y={y(r.visits)} width={bw} height={y(0) - y(r.visits)} rx={2} fill="var(--color-accent)" />
            <rect x={cx + 1} y={y(r.clicks)} width={bw} height={y(0) - y(r.clicks)} rx={2} fill="var(--color-post-1)" />
            {bw >= 24 && (
              <>
                <text x={cx - bw / 2 - 1} y={y(r.visits) - 6} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--color-ink)" stroke="var(--color-panel)" strokeWidth={5} paintOrder="stroke">
                  {r.visits}
                </text>
                <text x={cx + bw / 2 + 1} y={y(r.clicks) - 6} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--color-ink)" stroke="var(--color-panel)" strokeWidth={5} paintOrder="stroke">
                  {r.clicks}
                </text>
              </>
            )}
            {(rows.length - 1 - i) % every === 0 && (
              <text x={Math.min(cx, w - 16)} y={h - 6} textAnchor="middle" {...AX}>
                {md(r.date)}
              </text>
            )}
          </g>
        );
      })}
      <XAxis x1={pl} x2={w} y={y(0)} ticks={rows.flatMap((_, i) => ((rows.length - 1 - i) % every === 0 ? [pl + slot * (i + 0.5)] : []))} />
      <HitColumns
        top={pt - 8}
        bottom={h - pb}
        items={rows.map((r, i) => ({ x: pl + slot * (i + 0.5), w: slot, tip: `${md(r.date)} 방문 ${fmtNum(r.visits)}, 다운로드 누름 ${fmtNum(r.clicks)}` }))}
      />
    </svg>
  );
}

const LEGEND = [
  { label: "방문", color: "var(--color-accent)" },
  { label: "다운로드 누름", color: "var(--color-post-1)" },
];
const GRID = "grid grid-cols-[minmax(max-content,30%)_1fr] items-center gap-x-2.5 gap-y-2.5 text-sm";

export function StudynoteStatsView({ data, range }: { data: StudynoteStats; range: StatRange }) {
  const rows = studynoteDays(data, range);
  const clicks = rows.reduce((a, r) => a + r.clicks, 0);
  const ids = Object.keys(data.names);
  const sheets = ids
    .map((id) => ({ id, name: data.names[id], n: rows.reduce((a, r) => a + (r.by[id] ?? 0), 0) }))
    .sort((a, b) => b.n - a.n);
  const mxSheet = Math.max(1, ...sheets.map((s) => s.n));
  const src = Object.entries(data.src).sort((a, b) => b[1].visit - a[1].visit);
  const mxSrc = Math.max(1, ...src.map(([, v]) => v.visit));
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel title="날짜별 방문과 다운로드" guide="다운로드는 PDF 버튼을 누른 횟수입니다" full>
        <Legend items={LEGEND} />
        <Measured minH={180}>{(w) => <Columns rows={rows} w={w} />}</Measured>
        <Raw
          head={["날짜", "방문", "누름", ...ids.map((i) => data.names[i])]}
          rows={[...rows].reverse().map((r) => [md(r.date), r.visits, r.clicks, ...ids.map((i) => r.by[i] ?? 0)])}
        />
      </Panel>
      <Panel title="학습지별 다운로드" guide="PDF 버튼을 누른 횟수와 비율입니다">
        {clicks ? (
          <div className={GRID}>
            {sheets.map((s) => {
              const pct = `${Math.round((s.n / clicks) * 100)}%`;
              const tip = `${s.name} 다운로드 누름 ${fmtNum(s.n)}, 전체 ${fmtNum(clicks)}의 ${pct}`;
              return (
                <div key={s.id} className="contents">
                  <div data-tip={tip} className="truncate text-ink">{s.name}</div>
                  <div data-tip={tip} className="min-w-0">
                    <Bar pct={(s.n / mxSheet) * 100} color="var(--color-post-1)" label={`${fmtNum(s.n)} (${pct})`} inside />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty />
        )}
        <Raw
          head={["학습지", "전체", "7일", "오늘"]}
          rows={ids.map((i) => [data.names[i], data.items[i]?.all ?? 0, data.items[i]?.week ?? 0, data.items[i]?.today ?? 0])}
        />
      </Panel>
      <Panel title="유입 경로" guide="기간과 상관없이 처음부터 센 값입니다">
        {!src.length && <Empty />}
        {src.length > 0 && <Legend items={LEGEND} />}
        <div className={`${GRID} !gap-y-4`}>
          {src.map(([k, v]) => {
            const tip = `${srcName(k)} 방문 ${fmtNum(v.visit)}, 다운로드 누름 ${fmtNum(v.click)}`;
            return (
            <div key={k} className="contents">
              <div data-tip={tip} className="truncate text-ink">{srcName(k)}</div>
              <div data-tip={tip} className="min-w-0">
                <Bar pct={(v.visit / mxSrc) * 100} color="var(--color-accent)" label={fmtNum(v.visit)} inside />
                <div className="relative mt-[3px] h-2">
                  <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${(v.click / mxSrc) * 100}%`, background: "var(--color-post-1)" }} />
                  <span className="absolute -top-[3px] text-2xs tabular-nums text-post-1" style={{ left: `calc(${(v.click / mxSrc) * 100}% + 6px)` }}>
                    {fmtNum(v.click)}
                  </span>
                </div>
              </div>
            </div>
            );
          })}
        </div>
        <Raw head={["들어온 곳", "방문", "누름"]} rows={src.map(([k, v]) => [srcName(k), v.visit, v.click])} />
      </Panel>
    </div>
  );
}
