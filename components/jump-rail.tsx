"use client";
/**
 * 점 레일 (12/19, 시안 B안 — /mnt/project-files/jump-rail-mock/) — 긴 화면의 오른쪽 가운데에 본문 섹션(main 안의 h2)마다
 * 점을 하나씩 같은 간격으로 두고, 지금 읽는 섹션의 점을 민트로 칠한다. 마우스를 올리거나 키보드로 들어오면 판이 펼쳐져
 * 섹션 이름이 보이고, 누르면 그 섹션으로 간다. 성과 탭(5천 px 넘게)처럼 긴 화면에서 원하는 그래프로 가려면 스크롤만
 * 길게 해야 했다.
 *
 * - 넓은 화면(1024부터)에서 마우스를 쓸 때만 그린다(`pointer: fine`). 폰·태블릿 터치에는 아래 탭바와 맨 위로 버튼이 있다.
 * - 화면이 화면 높이의 2.5배보다 짧거나 섹션이 셋보다 적으면 그리지 않는다.
 * - 오른쪽에 차례가 이미 있는 화면(글의 "이 글", 소개 페이지)에는 그리지 않는다 — 같은 것이 두 번 나온다.
 * - 옆 칸(aside, 채널의 왼쪽 소개 칸 #channel-aside)의 h2는 본문 섹션이 아니라 뺀다. 숨은 탭 칸의 h2도 뺀다.
 * - 탭을 바꾸거나 게시물을 더 받아 화면이 바뀌면 다시 센다.
 * - 여러 문서를 이어 붙인 화면(디자인 가이드)은 문서 제목 h2에 `data-rail-group`을 단다. 그런 제목이 하나라도 있으면
 *   판을 왼쪽 정렬 차례로 그린다 — 문서 제목은 굵게 빈 원, 그 아래 섹션은 들여 쓰고 작은 점, 지금 섹션은 민트 글자
 *   (12/20 시안 C1). 서른 줄 가까운 이름이 같은 단계로 늘어서 어느 문서의 몇 번인지 읽기 어려웠다. 세로 안내선은
 *   판 테두리와 나란히 붙어 두 줄로 보여 쓰지 않는다. 제목 단계가 없는 화면은 오른쪽 정렬 그대로다.
 */
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLang } from "./lang";
import { ev } from "@/lib/track";

interface Sec {
  el: HTMLElement;
  label: string;
  /** 문서 제목(또는 첫 문서 제목보다 앞에 있는 머리) — 단계가 있는 판에서 들여 쓰지 않는 줄 */
  top: boolean;
}

/** 오른쪽에 같은 화면의 차례(#으로 가는 링크 목록)가 이미 보이는가 */
function hasSideToc(): boolean {
  return [...document.querySelectorAll<HTMLElement>("main aside nav")].some(
    (n) => n.offsetParent !== null && n.querySelector('a[href^="#"]'),
  );
}

function collect(): Sec[] {
  if (window.innerWidth < 1024 || !window.matchMedia("(pointer: fine)").matches) return [];
  if (document.documentElement.scrollHeight < window.innerHeight * 2.5) return [];
  if (hasSideToc()) return [];
  const secs = [...document.querySelectorAll<HTMLElement>("main h2")]
    .filter((h) => h.offsetParent !== null && !h.closest("aside, #channel-aside, [role=dialog], [data-jump-skip]"))
    .map((el) => ({ el, label: (el.textContent ?? "").replace(/\s+/g, " ").trim(), top: el.hasAttribute("data-rail-group") }))
    .filter((s) => s.label);
  const firstGroup = secs.findIndex((s) => s.top);
  if (firstGroup > 0) secs.slice(0, firstGroup).forEach((s) => (s.top = true));
  return secs.length >= 3 ? secs : [];
}

/** 고정 머리글 아래로 내릴 높이 — 섹션 제목이 머리글에 가리지 않게 */
const HEADER_GAP = 72;

export function JumpRail() {
  const pathname = usePathname();
  const { lang } = useLang();
  const [secs, setSecs] = useState<Sec[]>([]);
  const [cur, setCur] = useState(0);
  const secsRef = useRef<Sec[]>([]);

  // 섹션 세기 — 처음, 화면 크기가 바뀔 때, 본문이 바뀔 때(탭 전환·더 받은 게시물)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = collect();
        const same =
          next.length === secsRef.current.length &&
          next.every((s, i) => s.el === secsRef.current[i].el && s.label === secsRef.current[i].label && s.top === secsRef.current[i].top);
        if (!same) {
          secsRef.current = next;
          setSecs(next);
        }
      }, 150);
    };
    update();
    const mo = new MutationObserver(update);
    const main = document.getElementById("main") ?? document.body;
    mo.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
    window.addEventListener("resize", update);
    return () => {
      clearTimeout(timer);
      mo.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [pathname]);

  // 지금 읽는 섹션 — 제목이 머리글 바로 아래 줄을 지난 마지막 섹션. 끝까지 내렸으면 마지막 섹션.
  // 화면 3분의 1로 잡았더니 점을 눌러 간 섹션이 짧으면 그다음 섹션 점이 켜졌다
  useEffect(() => {
    if (!secs.length) return;
    const onScroll = () => {
      const line = HEADER_GAP + 40;
      let i = 0;
      secs.forEach((s, k) => {
        if (s.el.getBoundingClientRect().top <= line) i = k;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) i = secs.length - 1;
      setCur(i);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [secs]);

  if (!secs.length) return null;
  const leveled = secs.some((s) => s.el.hasAttribute("data-rail-group"));
  // 지금 섹션이 든 문서 제목 — 그 제목의 빈 원을 민트로
  let curTop = -1;
  for (let i = 0; i <= cur; i++) if (secs[i]?.top) curTop = i;

  const go = (s: Sec) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top = s.el.getBoundingClientRect().top + window.scrollY - HEADER_GAP;
    window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <nav
      aria-label={lang === "en" ? "Jump to section" : "섹션으로 이동"}
      // 판은 마우스를 올리거나 키보드로 들어왔을 때만 펼친다. 접혀 있을 때는 점만 보여 본문을 가리지 않는다
      className="group/jr fixed right-1 top-1/2 z-30 hidden max-h-[calc(100dvh-180px)] -translate-y-1/2 overflow-y-auto overscroll-contain rounded-xl border border-transparent py-2 [scrollbar-width:none] hover:border-line-strong hover:bg-panel/95 hover:shadow-[0_10px_28px_rgba(5,8,12,0.55)] hover:backdrop-blur-md focus-within:border-line-strong focus-within:bg-panel/95 focus-within:shadow-[0_10px_28px_rgba(5,8,12,0.55)] focus-within:backdrop-blur-md lg:[@media(pointer:fine)]:block"
    >
      <ol className="m-0 flex list-none flex-col p-0">
        {secs.map((s, i) => {
          const on = i === cur;
          const label = (
            // 이름은 판이 펼쳐졌을 때만 — 접혀 있을 때도 화면 읽기 프로그램은 읽는다
            // not-sr-only가 white-space를 normal로 되돌려 긴 이름이 두 줄로 꺾였다 — 말줄임은 안쪽 칸이 맡는다
            <span className="sr-only min-w-0 group-hover/jr:not-sr-only group-focus-within/jr:not-sr-only">
              <span className="block max-w-[min(480px,40vw)] truncate">{s.label}</span>
            </span>
          );
          const base =
            "flex h-7 w-full cursor-pointer items-center gap-3 rounded-md pr-2.5 font-sans transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";
          if (!leveled) {
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => go(s)}
                  aria-current={on ? "location" : undefined}
                  {...ev("jump-rail", s.label, false)}
                  className={`${base} justify-end pl-3 text-right text-[13px] ${on ? "font-bold text-ink" : "text-muted hover:text-ink"}`}
                >
                  {label}
                  <span
                    aria-hidden
                    className={`block size-2 flex-none rounded-full transition-colors duration-150 ${
                      on ? "bg-accent shadow-[0_0_0_3px_var(--color-accent-soft)]" : "bg-line-strong"
                    }`}
                  />
                </button>
              </li>
            );
          }
          if (s.top) {
            return (
              <li key={i} className={i > 0 ? "mt-1.5" : ""}>
                <button
                  type="button"
                  onClick={() => go(s)}
                  aria-current={on ? "location" : undefined}
                  {...ev("jump-rail", s.label, false)}
                  className={`${base} justify-between pl-3 text-left text-[13px] font-bold ${on ? "text-accent" : "text-ink-soft hover:text-ink"}`}
                >
                  {label}
                  <span
                    aria-hidden
                    className={`ml-auto block size-2.5 flex-none rounded-full border-2 transition-colors duration-150 ${
                      i === curTop ? "border-accent" : "border-muted"
                    }`}
                  />
                </button>
              </li>
            );
          }
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => go(s)}
                aria-current={on ? "location" : undefined}
                {...ev("jump-rail", s.label, false)}
                className={`${base} justify-between text-left text-[12.5px] group-hover/jr:pl-[30px] group-focus-within/jr:pl-[30px] ${on ? "font-bold text-accent" : "text-muted hover:text-ink"}`}
              >
                {label}
                {/* 점 칸을 문서 제목 빈 원(10px)과 같은 폭으로 두어 점이 한 세로줄에 선다 */}
                <span aria-hidden className="ml-auto flex size-2.5 flex-none items-center justify-center">
                  <span className={`block size-1.5 rounded-full transition-colors duration-150 ${on ? "bg-accent shadow-[0_0_0_3px_var(--color-accent-soft)]" : "bg-line-strong"}`} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
