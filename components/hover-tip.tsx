"use client";
/** 그래프에 마우스를 올리면(폰은 누르면) 뜨는 말풍선 — 채널 성과 탭과 방문 기록 화면이 같이 쓴다 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "@/components/use-dismiss";
import { fitBubble, onFontsLoaded } from "@/lib/fit-bubble";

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

export function useHoverTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const cur = useRef<Element | null>(null);
  const show = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const hit = tipOf(e.target as Element, e.currentTarget);
    if (!hit) {
      cur.current = null;
      setTip(null);
      return;
    }
    // 누르면 팝업이 열리는 점은 폰에서 말풍선까지 겹쳐 띄우지 않는다
    if (e.pointerType !== "mouse" && hit.el.hasAttribute("data-tip-hover")) return;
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

export function HoverBubble({ tip }: { tip: Tip | null }) {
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

/** 말풍선을 받는 칸 — 말풍선이 바뀔 때 안의 그래프를 다시 그리지 않게 상태를 여기에만 둔다 */
export function TipArea({ className, children }: { className?: string; children: ReactNode }) {
  const { tip, handlers } = useHoverTip();
  return (
    <div className={className} {...handlers}>
      {children}
      <HoverBubble tip={tip} />
    </div>
  );
}

/**
 * 그래프 위에 얹는 투명한 세로 칸 — 가는 선이나 낮은 막대를 정확히 짚지 않아도 그 날짜의 값이 뜬다.
 * 올린 칸에는 세로선과 값 자리의 점을 그린다.
 */
export function HitColumns({ items, top, bottom }: { items: { x: number; w: number; tip: string; dots?: { y: number; color: string }[] }[]; top: number; bottom: number }) {
  return (
    <>
      {items.map((c, i) => (
        <g key={i} className="[&:hover>.mark]:opacity-100">
          <desc>{c.tip}</desc>
          <rect x={c.x - c.w / 2} y={top} width={c.w} height={Math.max(0, bottom - top)} fill="transparent" />
          <g className="mark pointer-events-none opacity-0">
            <line x1={c.x} x2={c.x} y1={top} y2={bottom} stroke="var(--color-ink-soft)" strokeDasharray="3 3" />
            {c.dots?.map((d, j) => <circle key={j} cx={c.x} cy={d.y} r={4} fill={d.color} stroke="var(--color-panel)" strokeWidth={2} />)}
          </g>
        </g>
      ))}
    </>
  );
}
