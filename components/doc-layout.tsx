"use client";
/**
 * 소개·규칙처럼 읽는 페이지의 짜임 — 본문은 머리글 로고와 같은 왼쪽 선에서 시작하고,
 * 데스크톱 오른쪽에는 이 페이지의 차례를 둔다 (지금 읽는 곳 표시, 스크롤 따라옴).
 * 680px 가운데 칸으로 두던 때는 다른 페이지와 왼쪽 선이 어긋나고 1280에서 양옆이 비었다 (12/12).
 * 폰에서는 차례를 그리지 않는다 — 본문이 한 줄로 이어진다.
 */
import { useEffect, useState, type ReactNode } from "react";

export function DocLayout({
  toc,
  tocLabel,
  aside,
  children,
}: {
  toc: { id: string; label: string }[];
  tocLabel: string;
  /** 차례 아래에 둘 링크 등 */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const [active, setActive] = useState<string | undefined>(toc[0]?.id);
  useEffect(() => {
    const els = toc.map((t) => document.getElementById(t.id)).filter((e): e is HTMLElement => Boolean(e));
    const onScroll = () => {
      // 머리글 바로 아래 — 3분의 1로 두면 첫 화면에서 둘째 칸이 이미 켜졌다
      const line = Math.min(window.innerHeight / 3, 140);
      let cur: string | undefined = els[0]?.id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) cur = el.id;
      // 끝까지 내렸으면 마지막 칸 — 마지막 칸이 짧으면 위쪽 3분의 1에 닿지 못한다
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = els.at(-1)?.id;
      setActive(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [toc]);

  return (
    <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-16">
      <section className="flex min-w-0 flex-col gap-10">{children}</section>
      <aside className="hidden lg:sticky lg:top-[90px] lg:flex lg:flex-col lg:gap-5">
        <nav aria-label={tocLabel} className="flex flex-col gap-2.5">
          <h2 className="m-0 text-sm font-bold text-ink">{tocLabel}</h2>
          <ol className="m-0 flex list-none flex-col border-l border-line p-0">
            {toc.map((t) => (
              <li key={t.id}>
                <a
                  href={`#${t.id}`}
                  aria-current={active === t.id ? "location" : undefined}
                  className={`-ml-px flex min-h-9 items-center border-l-2 pl-4 font-sans text-sm transition-colors duration-150 ${
                    active === t.id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
                  }`}
                >
                  <span className="-translate-y-px">{t.label}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {aside}
      </aside>
    </div>
  );
}
