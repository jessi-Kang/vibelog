"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useLang } from "@/components/lang";
import { track } from "@/lib/track";

/**
 * 프로젝트·채널·실험실 주제 페이지의 두 칸 짜임 — 왼쪽 소개 카드(340px, 고정)와 오른쪽 탭 칸 (12/21).
 * 넓은 화면에서 카드를 접을 수 있다. 펼쳐 두면 1280 화면에서 탭 칸이 668px뿐이라 성과 표·디자인 가이드 표를
 * 화면 일부에서만 봤다. 접으면 카드 자리가 빠지고 탭 칸이 페이지 폭을 다 쓴다. 고른 값은 브라우저에 남겨
 * 다른 프로젝트·채널 페이지에서도 그대로 둔다. 좁은 화면(1024 미만)은 카드가 탭 위에 쌓여 접을 일이 없다.
 * 접은 상태는 바깥 상자의 data-aside="closed"로도 알린다 — 카드 칸에 목록을 띄우는 탭(성과의 번호별 게시물)이
 * 그 목록 대신 표 안에 표지를 다시 그린다.
 */

const KEY = "vibelog:aside-closed";
const AsideContext = createContext<{ closed: boolean; toggle: () => void } | null>(null);

export function AsideLayout({ aside, asideClassName = "lg:block", children }: { aside: ReactNode; asideClassName?: string; children: ReactNode }) {
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    try {
      setClosed(localStorage.getItem(KEY) === "1");
    } catch {}
  }, []);
  const toggle = useCallback(() => {
    setClosed((c) => {
      const next = !c;
      try {
        if (next) localStorage.setItem(KEY, "1");
        else localStorage.removeItem(KEY);
      } catch {}
      track("aside", { to: next ? "close" : "open" });
      return next;
    });
  }, []);
  return (
    <AsideContext.Provider value={{ closed, toggle }}>
      <div
        data-aside={closed ? "closed" : "open"}
        className={`contents lg:grid lg:flex-1 lg:items-start lg:gap-12 ${closed ? "lg:grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[340px_minmax(0,1fr)]"}`}
      >
        <div className={`contents lg:sticky lg:top-[90px] ${closed ? "lg:!hidden" : asideClassName}`}>{aside}</div>
        {children}
      </div>
    </AsideContext.Provider>
  );
}

const PATHS = {
  close: "M15 10l-2 2l2 2",
  open: "M14 10l2 2l-2 2",
};

/** 탭 줄 맨 앞의 접기·펼치기 단추 — AsideLayout 안에서만 그린다 */
export function AsideToggle() {
  const ctx = useContext(AsideContext);
  const { lang } = useLang();
  if (!ctx) return null;
  const label = ctx.closed ? (lang === "ko" ? "소개 펼치기" : "Show info") : lang === "ko" ? "소개 접기" : "Hide info";
  return (
    <button
      type="button"
      onClick={ctx.toggle}
      aria-label={label}
      aria-expanded={!ctx.closed}
      title={label}
      className="hit relative -ml-2 hidden h-11 w-9 flex-none items-center justify-center rounded-md text-accent transition-colors hover:bg-panel2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent lg:flex"
    >
      <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z" />
        <path d="M9 4v16" />
        <path d={ctx.closed ? PATHS.open : PATHS.close} />
      </svg>
    </button>
  );
}
