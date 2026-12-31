"use client";
/**
 * 글 속 용어 말풍선 — `[[용어|설명]]` 표시를 점선 밑줄 단어로 그리고, 누르면 그 단어 위에
 * 설명을 띄운다 (시안 docs/post-term-tooltip.html, 10/11).
 *
 * - 마우스를 올리는 것만으로는 열지 않는다. 폰에서 안 되는 동작이다 — 누르기로 연다.
 *   다시 누르기·바깥 누르기·Esc로 닫는다. 열린 말풍선은 페이지에 하나.
 * - 밑줄은 글자에 붙인다. border-bottom은 줄 높이(1.75) 아래에 그어져 글자에서 멀리
 *   떨어졌다.
 * - 말풍선의 글 시작이 용어의 첫 글자와 같은 세로줄에 오게 둔다(광학 정렬). 용어 가운데에
 *   맞춰 펼치던 때는 말풍선이 본문 칼럼 왼쪽 밖으로 비어져 나와 어디에 붙은 것인지 흐렸고,
 *   폭 280px에 긴 설명이 일곱 줄로 촘촘히 꺾였다 (12/12). 폭은 360px까지 쓴다.
 * - 말풍선은 화면 밖으로 나가지 않는다. 단어가 화면 가장자리에 있으면 말풍선을 안쪽으로
 *   밀고 꼬리만 단어 가운데를 가리킨다. 위에 자리가 없으면(고정 헤더 바로 아래) 아래로 띄운다.
 *   좌표는 단어의 첫 줄 상자로 잡는다 — 단어가 두 줄로 갈리면 전체 상자의 가운데가
 *   단어 밖이 된다.
 * - 본문 칼럼의 overflow에 잘리지 않게 body에 띄우고(fixed), 스크롤하면 따라간다.
 */
import { fitBubble, onFontsLoaded } from "@/lib/fit-bubble";
import { track } from "@/lib/track";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const OPEN_EVENT = "vl-term-open";
/** 화면 가장자리에서 띄울 거리 — 페이지 여백과 같다 */
const EDGE = 16;
/** 줄 높이를 읽지 못할 때 글자에서 띄울 거리 */
const GAP = 5;
/** 말풍선 안쪽 여백 + 테두리 — 글 시작을 용어 첫 글자에 맞출 때 이만큼 왼쪽으로 뺀다 */
const INSET = 13;
/** 꼬리가 둥근 모서리에 걸리지 않게 둘 거리 */
const ARROW_MIN = 12;

interface Pos {
  left: number;
  top: number;
  arrow: number;
  below: boolean;
}

export function TermTip({ note, children }: { note: string; children?: ReactNode }) {
  const id = useId();
  const btn = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);

  const place = useCallback(() => {
    const b = btn.current;
    const t = tip.current;
    if (!b || !t) return;
    // 버튼 상자는 줄 높이(1.75)만큼 위아래가 비어 있어서, 그 상자에 붙이면 말풍선이 글자에서 한참 떴다.
    // 글자 범위(Range)는 폰트의 글자 높이만 차지하므로 그 위에 붙인다 (10/11).
    const rg = document.createRange();
    rg.selectNodeContents(b);
    const r = rg.getClientRects()[0] ?? b.getBoundingClientRect();
    // 옆줄 글자의 끝까지 덮는다. 9px 띄우던 때는 윗줄 글자의 아랫부분만 말풍선 밑으로 삐져나와
    // 잘린 것처럼 보였다 (12/31). 글자 높이를 뺀 줄 사이만큼만 띄우면 옆줄이 통째로 가려진다.
    const between = parseFloat(getComputedStyle(b).lineHeight) - r.height;
    const gap = between > 0 ? Math.min(between, GAP) : GAP;
    const vw = document.documentElement.clientWidth;
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const center = r.left + r.width / 2;
    const left = Math.max(EDGE, Math.min(r.left - INSET, vw - EDGE - w));
    const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
    const below = r.top - gap - h < Math.max(headerBottom, 0) + 4;
    setPos({
      left,
      top: below ? r.bottom + gap : r.top - gap - h,
      arrow: Math.max(ARROW_MIN, Math.min(center - left, w - ARROW_MIN)),
      below,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) {
      if (tip.current) fitBubble(tip.current);
      place();
    } else setPos(null);
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!btn.current?.contains(n) && !tip.current?.contains(n)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    const refit = () => {
      if (tip.current) fitBubble(tip.current);
      place();
    };
    const offFonts = onFontsLoaded(refit);
    window.addEventListener(OPEN_EVENT, onOther);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", refit);
    return () => {
      offFonts();
      window.removeEventListener(OPEN_EVENT, onOther);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", refit);
    };
  }, [open, id, place]);

  const toggle = () => {
    if (!open) {
      window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: id }));
      track("term", { term: (btn.current?.textContent ?? "").trim().slice(0, 40) });
    }
    setOpen(!open);
  };

  return (
    <>
      {/* button이 아니라 글자 — button은 한 덩어리라 줄 안에서 끊기지 않아, 용어 앞 줄 끝이
          통째로 비었다 (10/20). 그래서 button의 역할(키보드 열기·포커스)을 직접 단다 */}
      <span
        ref={btn}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
        className={`cursor-pointer underline decoration-dotted decoration-1 underline-offset-[3px] transition-colors duration-150 ${
          open ? "text-accent decoration-accent" : "text-inherit decoration-muted hover:text-ink hover:decoration-ink"
        }`}
      >
        {children}
      </span>
      {open &&
        createPortal(
          <span
            ref={tip}
            id={id}
            role="tooltip"
            style={{
              left: pos?.left ?? 0,
              top: pos?.top ?? 0,
              visibility: pos ? "visible" : "hidden",
            }}
            className="fixed z-40 block w-max max-w-[min(360px,calc(100vw-32px))] rounded-md border border-line-strong bg-panel2 px-3 py-2.5 text-sm leading-normal text-ink-soft shadow-[0_8px_20px_rgba(5,8,12,.5)] [overflow-wrap:anywhere] [word-break:keep-all]"
          >
            <b className="mb-0.5 block text-xs font-bold text-accent">{children}</b>
            {note}
            {/* 꼬리: 말풍선과 같은 바탕의 네모를 45도 돌려 테두리 두 변만 보이게 한다 — 테두리색
                삼각형만 두던 때는 꼬리가 바탕과 다른 색 조각으로 떠 보였다 */}
            <span
              aria-hidden
              style={{ left: pos?.arrow ?? 0 }}
              className={`absolute block size-2 -translate-x-1/2 rotate-45 bg-panel2 ${
                pos?.below
                  ? "-top-[5px] border-l border-t border-line-strong"
                  : "-bottom-[5px] border-b border-r border-line-strong"
              }`}
            />
          </span>,
          document.body,
        )}
    </>
  );
}
