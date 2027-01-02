"use client";
/**
 * 커밋 잔디 — 가로 24시간 × 세로 7줄. 최근 7일은 하루씩, 30일과 3개월은 요일마다 합친다 (2027-01-02, 시안 A안).
 *
 * GitHub의 기여 그래프를 그대로 옮기지 않는다. 사이트에 맞게 새로 만든다. 타일은 지키되 단위를 하루에서 **한 시간**으로 내렸다.
 * 하루 한 칸으로 그렸더니 나흘치가 칸 네 개라 텅 비어 보였는데, 실제로는
 * 그 나흘에 399번 커밋했다 — 밀도가 통째로 뭉개지고 있었다. 시간 단위로
 * 내리니 격자가 차고, 덤으로 "새벽에도 커밋한다"가 그림으로 읽힌다.
 *
 * 범례와 달 라벨은 뺐다. 줄 이름(날짜, 요일)은 기간을 바꾸면 줄의 뜻이 달라져서 둔다.
 *
 * 숫자는 여기서 안 센다 — 격자만 그린다. 재료(rows)는 통계 줄과 같은
 * 계산(lib/commit-hours)에서 나온다. 합계·최대가 옆 통계 줄과 다른 값으로
 * 적히던 사고의 교훈이다.
 */
import { fitBubble, onFontsLoaded } from "@/lib/fit-bubble";
import { postCells, weekdayOf, type CommitHours, type HourCell, type PostMark } from "@/lib/commit-hours";
import { fmtNum } from "@/lib/format";
import { useLang } from "./lang";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDismiss } from "@/components/use-dismiss";

/** 한 시간 커밋 수 → 0~4단계. 경계는 실제 분포(한 시간 최대 22)에 맞췄다 */
function level(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count < 4) return 1;
  if (count < 9) return 2;
  if (count < 16) return 3;
  return 4;
}

// 빈 칸은 패널색, 나머지는 강조색을 4단계로 — 토큰 위에서만 논다
const FILL = [
  "var(--color-panel2)",
  "color-mix(in srgb, var(--color-accent) 24%, var(--color-panel2))",
  "color-mix(in srgb, var(--color-accent) 48%, var(--color-panel2))",
  "color-mix(in srgb, var(--color-accent) 74%, var(--color-panel2))",
  "var(--color-accent)",
] as const;

// 글이 나온 칸 — 같은 4단계를 흰 계열로 (12/14 시안 B). 진하기는 그 시간 기록의 합 그대로다.
// 게시물 밑줄·테두리를 따로 얹던 안은 칸 하나에 표시가 둘이 되어 뺐다
const LOG_FILL = [
  "color-mix(in srgb, var(--color-ink) 30%, var(--color-panel2))",
  "color-mix(in srgb, var(--color-ink) 30%, var(--color-panel2))",
  "color-mix(in srgb, var(--color-ink) 52%, var(--color-panel2))",
  "color-mix(in srgb, var(--color-ink) 76%, var(--color-panel2))",
  "var(--color-ink)",
] as const;

export function CommitHeatmap({
  rows,
  days,
  notes = [],
  works = {},
  logs = [],
}: {
  rows: HourCell[][];
  days: number;
  /** 실험실 메모·리서치 — 칸 색에만 더한다 (12/13) */
  notes?: PostMark[];
  /** 채널 작업 기록 — 칸 색에만 더한다 (12/30) */
  works?: CommitHours;
  /** 글(데브로그·채널로그·랩로그)이 나온 시각 — 그 칸을 흰 계열로 칠한다. 글은 합에 더하지 않는다 */
  logs?: PostMark[];
}) {
  const { lang } = useLang();
  // 고른 칸 — 칸 위에 말풍선 하나로만 알린다 (12/14). 눈금 줄의 "24시" 자리에 이름을 넣던 때는
  // 글자 폭만큼 눈금이 왼쪽으로 밀렸고, 브라우저 기본 말풍선(title)까지 같이 떠 같은 말이 두 번 나왔다
  const [picked, setPicked] = useState<{ c: HourCell; row: number } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const pointer = useRef("");
  const [tipPos, setTipPos] = useState<{ left: number; top: number } | null>(null);
  // 다른 곳을 누르거나 스크롤하거나 Esc면 닫는다 — 잔디 칸 누르기는 칸의 onClick이 맡는다
  const unpick = useCallback(() => setPicked(null), []);
  const inGrid = useCallback((t: Element) => !!gridRef.current?.contains(t), []);
  useDismiss(!!picked, unpick, inGrid);
  const noteCells = useMemo(() => postCells(notes), [notes]);
  const notesOf = (c: HourCell) => c.dates.reduce((n, d) => n + (noteCells.get(`${d}|${c.hour}`)?.length ?? 0), 0);
  const worksOf = (c: HourCell) => c.dates.reduce((n, d) => n + (works[d]?.[c.hour] ?? 0), 0);
  const logCells = useMemo(() => postCells(logs), [logs]);
  const logsOf = (c: HourCell) => c.dates.reduce((n, d) => n + (logCells.get(`${d}|${c.hour}`)?.length ?? 0), 0);
  // 칸 색은 그 시간에 남긴 기록의 합 — 통계 칸 윗줄과 같은 커밋, 작업 기록, 메모다 (12/30).
  // 채널을 게시물로 세던 때는 하루 종일 만들고 고쳐도 올린 게시물이 없으면 칸이 비었다
  const total = (c: HourCell) => c.count + worksOf(c) + notesOf(c);

  // 여러 날을 묶으면 칸마다 수가 커진다 — 그 기간에서 가장 많은 칸을 기준으로 진하기를 나눈다
  const peak = days === 7 ? 0 : Math.max(1, ...rows.flat().map(total));
  const shade = (c: HourCell) => {
    const n = total(c);
    return peak === 0 || n === 0 ? level(n) : (Math.min(4, Math.ceil(Math.sqrt(n / peak) * 4)) as 1 | 2 | 3 | 4);
  };
  const WD = lang === "ko" ? ["월", "화", "수", "목", "금", "토", "일"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const rowName = (c: HourCell) => WD[weekdayOf(c.date)];

  const label = (c: HourCell) => {
    const [, m, d] = c.date.split("-");
    const k = notesOf(c);
    const w = worksOf(c);
    const g = logsOf(c);
    // 커밋이 없는 칸에 다른 기록이 있으면 "커밋 0개"를 적지 않는다
    const none = !k && !w && !g;
    return lang === "ko"
      ? `${days === 7 ? `${Number(m)}월 ${Number(d)}일` : `${WD[weekdayOf(c.date)]}요일`} ${c.hour}시${none || c.count ? ` · 커밋 ${fmtNum(c.count)}개` : ""}${w ? ` · 작업 기록 ${w}개` : ""}${k ? ` · 메모 ${k}개` : ""}${g ? ` · 글 ${g}편` : ""}`
      : `${days === 7 ? `${m}/${d}` : WD[weekdayOf(c.date)]} ${c.hour}:00${none || c.count ? ` · ${fmtNum(c.count)} commits` : ""}${w ? ` · ${w} work log ${w === 1 ? "entry" : "entries"}` : ""}${k ? ` · ${k} note${k === 1 ? "" : "s"}` : ""}${g ? ` · ${g} log${g === 1 ? "" : "s"}` : ""}`;
  };

  // 말풍선 자리 — 고른 칸 바로 위 가운데에 두되 잔디 폭 밖으로 나가지 않게 양끝에서 멈춘다
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const tip = tipRef.current;
    if (!picked || !grid || !tip) return setTipPos(null);
    const cell = grid.children[picked.row]?.children[picked.c.hour] as HTMLElement | undefined;
    if (!cell) return setTipPos(null);
    const place = () => {
      const g = grid.getBoundingClientRect();
      const r = cell.getBoundingClientRect();
      fitBubble(tip);
      const w = tip.offsetWidth;
      const center = r.left - g.left + r.width / 2;
      setTipPos({
        left: Math.min(Math.max(center - w / 2, 0), g.width - w),
        top: r.top - g.top - tip.offsetHeight - 6,
      });
    };
    place();
    return onFontsLoaded(place);
  }, [picked, lang]);

  return (
    <figure
      className="m-0 flex flex-col gap-1.5"
      // 합계는 안 읽는다 — 바로 옆 통계 줄이 같은 숫자를 이미 말한다
      aria-label={
        lang === "ko"
          ? `최근 ${days === 91 ? "3개월" : `${days}일`} 기록 격자 — 커밋과 작업 기록, 메모가 많을수록 진하고 글이 나온 칸은 흰색, 가로 24시간, 세로 ${days === 7 ? "하루" : "요일"}`
          : `activity grid, last ${days === 91 ? "3 months" : `${days} days`} — commits, work log and notes, white where a log went up, 24 hours across, one ${days === 7 ? "day" : "weekday"} per row`
      }
    >
      <div className="relative ml-5">
      <div ref={gridRef} aria-hidden className="flex flex-col gap-[3px]" onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}>
        {rows.map((row, ri) => (
          <div key={row[0].date} className="relative flex gap-[3px]">
            {row.map((c) => (
              <button
                key={c.hour}
                type="button"
                tabIndex={-1}
                // 마우스는 올리면 열고, 폰은 누르면 열고 같은 칸을 다시 누르면 닫는다
                onPointerEnter={(e) => e.pointerType === "mouse" && setPicked({ c, row: ri })}
                onPointerDown={(e) => (pointer.current = e.pointerType)}
                onClick={() => {
                  if (pointer.current !== "mouse") setPicked((p) => (p && p.c === c ? null : { c, row: ri }));
                }}
                // 칸은 늘 정사각 — 가로로 늘이면 잔디가 아니라 막대가 된다.
                // 폭은 컨테이너가 준 만큼 쓴다 (md부터는 통계 줄 옆자리다).
                className="aspect-square flex-1 cursor-pointer rounded-[2px] transition-opacity duration-150 hover:opacity-75"
                style={{ background: (logsOf(c) > 0 ? LOG_FILL : FILL)[shade(c)] }}
              />
            ))}
            {/* 줄 이름 — 320px에서는 칸이 글자보다 낮아 한 줄 걸러 적는다 */}
            <span className={`absolute right-full top-1/2 mr-1.5 max-[359px]:mr-1 -translate-y-1/2 whitespace-nowrap font-alnum text-xs leading-none tabular-nums text-muted ${ri % 2 ? "max-[359px]:hidden" : ""}`}>{rowName(row[0])}</span>
          </div>
        ))}
      </div>
      {picked && (
        <div
          ref={tipRef}
          aria-hidden
          // 자리를 재기 전에는 숨겨 둔다 — 한 번 엉뚱한 곳에 그려졌다가 옮겨 가지 않게
          className="pointer-events-none absolute z-10 w-max max-w-full rounded-md border border-line-strong bg-panel2 px-2.5 py-1.5 font-alnum text-xs leading-tight tabular-nums text-ink shadow-[0_8px_20px_rgba(5,8,12,.5)]"
          style={{ left: tipPos?.left ?? 0, top: tipPos?.top ?? 0, visibility: tipPos ? "visible" : "hidden" }}
        >
          {label(picked.c)}
        </div>
      )}
      </div>

      {/* 축 눈금과 고른 칸을 한 줄에 — 위에 요약 줄을 따로 두면 바로 옆
          통계 줄과 같은 숫자가 두 번 적힌다. 숫자는 통계 줄이 맡는다. */}
      {/* 높이를 12px(글자 크기)로 못 박는다 — 위 칸과의 간격 6px과 합친 18px만큼 옆 통계 줄이 아래 여백을 둬서
          통계가 칸 덩어리의 가운데에 오게 한다 (home-stats.tsx의 HEAT_CAPTION) */}
      {/* 한글 폰트로 — 코딩용 폰트엔 한글이 없어 "시"만 기기마다 다른 폰트로 바뀌었다. 숫자 폭은 tabular-nums로 맞춘다 */}
      <figcaption className="ml-5 flex h-[12px] items-baseline justify-between gap-3 font-alnum text-xs leading-none tabular-nums text-muted">
        {/* 24시는 오른쪽 끝에 붙인다 (12/14) — 18시 뒤가 비어 하루가 어디서 끝나는지 안 보였다.
            눈금 줄은 칸을 골라도 바뀌지 않는다 */}
        <span aria-hidden className="flex flex-1">
          {[0, 6, 12, 18].map((h) => (
            <span key={h} className="flex-1">
              {lang === "ko" ? `${h}시` : `${h}:00`}
            </span>
          ))}
        </span>
        <span aria-hidden className="flex-none tabular-nums">
          {lang === "ko" ? "24시" : "24:00"}
        </span>
      </figcaption>
    </figure>
  );
}
