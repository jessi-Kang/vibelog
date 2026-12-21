"use client";

import { AsideToggle } from "@/components/aside-layout";

/**
 * 프로젝트·채널 페이지의 탭 — 프로젝트는 데브로그·쇼츠, 채널은 채널로그·게시물.
 * 두 페이지는 같은 급이라 짜임을 맞춘다. 게시물·쇼츠를 글 목록 위아래에 쌓으면 쌓일수록
 * 글이 아래로 밀려서, 한 번에 하나만 보이게 탭으로 나눴다 (12/12).
 *
 * 두 칸은 서버에서 다 그려 두고 하나만 보인다 — 페이지는 미리 만든 그대로 두고, 고른 탭은
 * 주소에 남겨 새로고침·공유해도 같은 탭이 열린다. 첫 탭이 기본이라 원래 주소 그대로다.
 * 탭마다 페이지가 있으면(`paths`, lib/view-tab-routes.ts) 탭은 그 주소로 가는 링크다 — 검색엔진이 링크를 따라
 * 탭 페이지를 찾는다 (12/15). 누르면 페이지를 다시 받지 않고 그 자리에서 바꾸고 주소만 고친다.
 * 페이지가 없는 탭과 지난 주소는 ?tab=을 쓴다.
 */
import { ev } from "@/lib/track";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLang } from "./lang";
import { INITIAL_SOURCE, SourceMenu, SourceViewContext, type SourceState } from "./source-view";
import { InfoIcon } from "./ui";

export interface ViewTab {
  key: string;
  ko: string;
  en: string;
  count?: number;
  body: ReactNode;
  /** 원료 목록(게시물·메모·쇼츠) — 이 탭을 골랐을 때 탭 줄 오른쪽에 정렬·거르기 버튼을 둔다 (components/source-view.tsx) */
  source?: boolean;
  /** 이 탭을 골랐을 때 탭 줄 오른쪽에 두는 짧은 글 — 탭 칸 위에 한 줄을 따로 두면 오른쪽 끝에만 글이 있어 왼쪽이 빈다 (성과 탭의 기준일, 12/14) */
  aside?: ReactNode;
}

/** 탭 하나의 정렬·거르기 값 — 탭 칸 안의 목록과 탭 줄의 버튼이 같이 본다 */
function useSourceSlot() {
  const [state, setState] = useState<SourceState>(INITIAL_SOURCE);
  const set = useCallback((patch: Partial<SourceState>) => setState((s) => ({ ...s, ...patch })), []);
  return useMemo(() => ({ state, set }), [state, set]);
}

function SourcePanel({ slot, children }: { slot: ReturnType<typeof useSourceSlot>; children: ReactNode }) {
  return <SourceViewContext.Provider value={slot}>{children}</SourceViewContext.Provider>;
}

export function ViewTabs({ tabs, label, initial, paths }: { tabs: ViewTab[]; label: string; initial?: string; paths?: Record<string, string> }) {
  const { lang } = useLang();
  const [cur, setCur] = useState(initial && tabs.some((t) => t.key === initial) ? initial : tabs[0].key);
  // 탭마다 정렬·거르기 값을 따로 둔다 — 탭 수는 페이지마다 정해져 있어(2–3개) 훅 순서가 바뀌지 않는다
  const slots = [useSourceSlot(), useSourceSlot(), useSourceSlot(), useSourceSlot()];
  const curIndex = tabs.findIndex((t) => t.key === cur);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t && tabs.some((x) => x.key === t)) setCur(t);
  }, [tabs]);
  // 좁은 화면에서 탭 줄이 넘치면 옆으로 민다 — 고른 탭이 가려져 있으면 그 탭이 보이게 탭 줄만 민다(페이지는 그대로).
  // 넘치는 쪽 끝은 흐리게 해 더 있다는 것을 보인다
  const listRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ l: false, r: false });
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const sync = () => setFade({ l: el.scrollLeft > 1, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, []);
  useEffect(() => {
    const el = listRef.current;
    const tab = document.getElementById(`tab-${cur}`);
    if (!el || !tab) return;
    const l = tab.offsetLeft - el.offsetLeft;
    if (l < el.scrollLeft) el.scrollLeft = l - 8;
    else if (l + tab.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = l + tab.offsetWidth - el.clientWidth + 8;
  }, [cur]);
  const mask = fade.l || fade.r ? `linear-gradient(to right, ${fade.l ? "transparent, #000 24px" : "#000"}, ${fade.r ? "#000 calc(100% - 24px), transparent" : "#000"})` : undefined;
  const aside = tabs[curIndex]?.aside;
  const pick = (key: string) => {
    setCur(key);
    const u = new URL(window.location.href);
    const path = paths?.[key];
    if (path) {
      u.pathname = path;
      u.searchParams.delete("tab");
    } else {
      if (paths?.[tabs[0].key]) u.pathname = paths[tabs[0].key];
      if (key === tabs[0].key) u.searchParams.delete("tab");
      else u.searchParams.set("tab", key);
    }
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  };
  return (
    // 남은 화면 높이까지 늘어나 빈 화면(EmptyState fill)이 푸터 위 여백까지 찬다
    <div className="flex flex-1 flex-col gap-6 lg:self-stretch">
      {/* 넓은 화면에서 탭 글자 윗선을 왼쪽 카드 윗선에 맞춘다 — 탭 버튼이 44px라 글자가 카드 윗선보다
          12px 아래에 앉아 탭 줄이 떨어져 보였다 (12/12). 눌리는 영역은 그대로다 */}
      {/* 탭 목록(tablist)에는 탭만 둔다 — 정렬 버튼·안내 글자가 같은 상자에 들어 있어 화면 읽기 프로그램이 탭 묶음을 잘못 읽었다 (12/15) */}
      <div className="flex gap-1 border-b border-line lg:-mt-3">
        {/* 왼쪽 소개 카드 접기·펼치기 — 카드가 있는 페이지의 넓은 화면에서만 (components/aside-layout.tsx) */}
        <AsideToggle />
        {/* 탭 이름은 줄을 바꾸지 않는다 — 폰에서 "작업 기록"이 두 줄로 쪼개졌다 (12/16). 넘치면 탭 줄을 옆으로 민다.
            위아래 4px·양옆 6px은 눌리는 영역(.hit)을 담는 여유다 — 양옆이 없던 때는 마지막 탭의 눌리는 영역이 상자를 6px 넘겨
            넘친 것으로 읽혀, 넘치지 않는 탭 줄에서도 마지막 탭이 흐려졌다 (12/16) */}
        <div
          ref={listRef}
          role="tablist"
          aria-label={label}
          className="-mx-[6px] -my-1 flex min-w-0 gap-1 overflow-x-auto overflow-y-hidden px-[6px] py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
          onKeyDown={(e) => {
            // 화살표·Home·End로 옆 탭으로 옮긴다 (탭 묶음의 키보드 약속)
            const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
            let next = -1;
            if (e.key in keys) next = (curIndex + keys[e.key] + tabs.length) % tabs.length;
            else if (e.key === "Home") next = 0;
            else if (e.key === "End") next = tabs.length - 1;
            if (next < 0) return;
            e.preventDefault();
            pick(tabs[next].key);
            document.getElementById(`tab-${tabs[next].key}`)?.focus();
          }}
        >
          {tabs.map((t) => {
            const on = t.key === cur;
            const inner = (
              <>
                {/* 이름과 숫자를 한 줄 상자에 넣어 같은 기준선에 앉힌다 (12/16) — 탭이 flex라 따로 두면 둘이 각자의
                    줄 상자로 가운데 맞춤이 되어, 글꼴 높이값을 기기마다 달리 읽는 만큼 숫자 높이가 기기마다 달랐다.
                    기준선을 같이 쓰면 숫자 잉크가 0.5px 아래에 앉아 그만큼만 올린다(하단 메뉴와 같은 방식) */}
                <span>
                  {lang === "ko" ? t.ko : t.en}
                  {t.count != null && <span className="ml-1 inline-block -translate-y-[0.5px] text-xs font-medium tabular-nums text-muted">{t.count}</span>}
                </span>
                {on && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent" />}
              </>
            );
            const cls = `hit relative flex min-h-11 flex-none cursor-pointer items-center whitespace-nowrap px-3 text-sm font-bold transition-colors duration-150 ${on ? "text-ink" : "text-muted hover:text-ink-soft"}`;
            const a11y = { role: "tab", id: `tab-${t.key}`, "aria-selected": on, "aria-controls": `panel-${t.key}` } as const;
            const href = paths?.[t.key];
            return href ? (
              <a
                key={t.key}
                href={href}
                {...a11y}
                {...ev("tab", t.key, false)}
                onClick={(e) => {
                  // 새 탭·새 창으로 여는 누르기는 링크 그대로 둔다
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  pick(t.key);
                }}
                className={cls}
              >
                {inner}
              </a>
            ) : (
              <button key={t.key} type="button" {...a11y} {...ev("tab", t.key, false)} onClick={() => pick(t.key)} className={cls}>
                {inner}
              </button>
            );
          })}
        </div>
        {/* 원료 탭을 골랐을 때만 — 목록 위에 줄을 더하지 않고 탭 줄의 빈 오른쪽을 쓴다 */}
        {tabs[curIndex]?.source && <SourceMenu {...slots[curIndex]} />}
        {/* 안내 글(기준일)은 넓은 화면에서만 탭 줄 오른쪽에 둔다 — 폰에서는 탭과 다투다 두 줄로 꺾여(12/16) 탭 줄 아래로 내린다 */}
        {aside && (
          <span className="ml-auto hidden flex-none items-center gap-1.5 self-center whitespace-nowrap pl-3 font-sans text-xs text-muted sm:flex">
            <InfoIcon size={13} />
            {aside}
          </span>
        )}
      </div>
      {aside && (
        <p className="-mt-3 mb-0 flex items-center gap-1.5 font-sans text-xs text-muted sm:hidden">
          <InfoIcon size={13} />
          <span className="min-w-0">{aside}</span>
        </p>
      )}
      {tabs.map((t, i) => (
        <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} hidden={t.key !== cur} className="flex flex-1 flex-col">
          {/* 탭 이름이 이 칸의 제목이다 — 글 목록의 h3 앞에 h2를 둬야 제목 단계가 건너뛰지 않는다 */}
          <h2 className="sr-only">{lang === "ko" ? t.ko : t.en}</h2>
          {t.source ? <SourcePanel slot={slots[i]}>{t.body}</SourcePanel> : t.body}
        </div>
      ))}
    </div>
  );
}
