"use client";
/**
 * 프로젝트·채널 페이지의 탭 — 프로젝트는 데브로그·쇼츠, 채널은 채널로그·게시물.
 * 두 페이지는 같은 급이라 짜임을 맞춘다. 게시물·쇼츠를 글 목록 위아래에 쌓으면 쌓일수록
 * 글이 아래로 밀려서, 한 번에 하나만 보이게 탭으로 나눴다 (12/12).
 *
 * 두 칸은 서버에서 다 그려 두고 하나만 보인다 — 페이지는 미리 만든 그대로 두고, 고른 탭은
 * 주소의 ?tab=으로 남겨 새로고침·공유해도 같은 탭이 열린다. 첫 탭이 기본이라 ?tab=이 없다.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useLang } from "./lang";

export interface ViewTab {
  key: string;
  ko: string;
  en: string;
  count?: number;
  body: ReactNode;
}

export function ViewTabs({ tabs, label }: { tabs: ViewTab[]; label: string }) {
  const { lang } = useLang();
  const [cur, setCur] = useState(tabs[0].key);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && tabs.some((x) => x.key === t)) setCur(t);
  }, [tabs]);
  const pick = (key: string) => {
    setCur(key);
    const u = new URL(window.location.href);
    if (key === tabs[0].key) u.searchParams.delete("tab");
    else u.searchParams.set("tab", key);
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  };
  return (
    // 남은 화면 높이까지 늘어나 빈 화면(EmptyState fill)이 푸터 위 여백까지 찬다
    <div className="flex flex-1 flex-col gap-6 lg:self-stretch">
      {/* 넓은 화면에서 탭 글자 윗선을 왼쪽 카드 윗선에 맞춘다 — 탭 버튼이 44px라 글자가 카드 윗선보다
          12px 아래에 앉아 탭 줄이 떨어져 보였다 (12/12). 눌리는 영역은 그대로다 */}
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-line lg:-mt-3">
        {tabs.map((t) => {
          const on = t.key === cur;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`tab-${t.key}`}
              aria-selected={on}
              aria-controls={`panel-${t.key}`}
              onClick={() => pick(t.key)}
              className={`hit relative flex min-h-11 cursor-pointer items-center px-3 text-sm font-bold transition-colors duration-150 ${on ? "text-ink" : "text-muted hover:text-ink-soft"}`}
            >
              {lang === "ko" ? t.ko : t.en}
              {t.count != null && <span className="ml-1 text-xs font-medium tabular-nums text-muted">{t.count}</span>}
              {on && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent" />}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} hidden={t.key !== cur} className="flex flex-1 flex-col">
          {/* 탭 이름이 이 칸의 제목이다 — 글 목록의 h3 앞에 h2를 둬야 제목 단계가 건너뛰지 않는다 */}
          <h2 className="sr-only">{lang === "ko" ? t.ko : t.en}</h2>
          {t.body}
        </div>
      ))}
    </div>
  );
}
