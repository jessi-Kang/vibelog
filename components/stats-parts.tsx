"use client";
/** 방문 기록 화면의 바탕 부품 — 바이브로그 칸(admin-stats)과 스터디노트 칸(studynote-stats)이 같이 쓴다 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtNum } from "@/lib/format";
import { ChevronDown, InfoIcon } from "./ui";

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

export function Measured({ minH, children }: { minH: number; children: (w: number) => ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div ref={ref} className="min-w-0" style={{ minHeight: w ? undefined : minH }}>
      {w > 0 && children(w)}
    </div>
  );
}

export function Panel({ title, guide, full, children }: { title: string; guide?: string; full?: boolean; children: ReactNode }) {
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

/**
 * 기록이 없을 때의 칸 — 칸 제목과 안내는 그대로 두고 그래프 자리만 이 상자가 채운다. 칸째 빼고 상자 하나만
 * 남기던 때는 무엇이 나올 화면인지 알 수 없어 오류처럼 보였다 (12/19). 상자는 그래프가 설 높이만큼 늘리고
 * 글은 가로·세로 가운데에 둔다 — 탭 빈 화면(components/ui.tsx EmptyState fill)과 같은 기준.
 * 칸 아래 여백은 칸 좌우 여백과 같다(Panel pb).
 * `fill`은 칸 없이 페이지 전체가 빈 때(불러오는 중·오류)로, 브라우저 화면 아래까지 늘린다.
 */
export function Empty({ children = "이 기간에 쌓인 기록이 없습니다.", fill }: { children?: ReactNode; fill?: boolean }) {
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

export function Raw({ head, rows, hideXs = [] }: { head: string[]; rows: (string | number)[][]; hideXs?: number[] }) {
  return (
    // 칸 아래 줄: 칸이 옆 칸 높이로 늘어나도 맨 아래에 붙는다. 구분선을 두면 그래프의 가로축과 나란한 줄이
    // 둘이 되어 헷갈려서, 선 없이 칸 폭을 채운 띠로 구분한다 (2027-01-01, 시안 C안)
    <div className="-mx-4 -mb-4 mt-auto pt-4 md:-mx-[18px] md:-mb-[18px]">
    <details className="group rounded-b-[9px] bg-panel2 px-4 md:px-[18px]">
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

export function Legend({ items }: { items: { label: string; color: string; line?: boolean; dot?: boolean }[] }) {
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

export function Bar({ pct, color, label, inside }: { pct: number; color: string; label: string; inside?: boolean }) {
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
