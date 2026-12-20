"use client";
/**
 * Shell — 핸드오프 ui_kits/blog/Shell.jsx 재구현.
 * 모바일(<720): 헤더 1줄(워드마크 — 상세에서는 ← 돌아갈 목록) + 하단 고정 탭바.
 *   앱처럼 엄지 닿는 곳에 메뉴를. 상세에서도 탭바는 유지.
 * 태블릿·데스크톱: 한 줄(워드마크 | 탭), 상세 뒤로는 헤더 아래 줄.
 * "다음 실행 23:00" 표시는 제거 — 경로와 붙어 헷갈리고 꼭 필요하지 않다.
 */
import Link from "@/components/intent-link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";
import { LangSwitch, useLang } from "./lang";
import { NotifyBell } from "./notify-bell";
import { AdminMenu } from "./admin-menu";
import { SearchButton } from "./site-search";
import { backTarget, cameFrom, currentPostKind, currentPostRepo, onPostRepo, rememberPage, type BackTarget } from "@/lib/nav-memory";
import { Arrow, Wordmark } from "./ui";
import { ev } from "@/lib/track";

const TABS = [
  { href: "/", ko: "홈", en: "Home" },
  { href: "/projects", ko: "프로젝트", en: "Projects" },
  { href: "/channels", ko: "채널", en: "Channels" },
  { href: "/lab", ko: "실험실", en: "Lab" },
  { href: "/about", ko: "소개", en: "About" },
];

/** 메뉴 옆 개수 — 프로젝트·채널. layout이 서버에서 세서 넘긴다. 홈은 무엇을 센 수인지 말할 수 없어 두지 않는다 */
export interface TabCounts {
  projects?: number;
  channels?: number;
  lab?: number;
}

function useRoute() {
  const pathname = usePathname();
  const project = pathname.match(/^\/(projects|channels|lab)\/([^/]+)/);
  const post = pathname.match(/^\/log\/([^/]+)\/([^/]+)/);
  // 지금 글 주소는 /p/<id>다. 위의 /log/… 판정만 있어서 글을 열면 모바일에서
  // 뒤로 버튼과 경로 줄이 통째로 안 떴다 (탭 밑줄이 "프로젝트"로 가던 것과 같은
  // 뿌리 — 주소를 옮길 때 여기를 안 고쳤다). 프로젝트 이름은 글 머리가 말한다.
  const postById = pathname.startsWith("/p/");
  const detail = Boolean(project || post || postById);
  // 글은 그 글이 나온 곳의 메뉴에 밑줄을 긋는다 — 데브로그는 프로젝트, 채널로그는 채널.
  // 글 페이지가 채널 글인지 알려 준다 (lib/nav-memory.ts setPostRepo). 서버 그림은 프로젝트로 그린다
  const [postKind, setPostKind] = useState<ReturnType<typeof currentPostKind>>("project");
  useEffect(() => {
    const update = () => setPostKind(currentPostKind());
    update();
    return onPostRepo(update);
  }, [pathname]);
  const tab =
    post || postById
      ? postKind === "channel"
        ? "/channels"
        : postKind === "lab"
          ? "/lab"
          : "/projects"
      : pathname.startsWith("/projects")
        ? "/projects"
        : pathname.startsWith("/channels")
          ? "/channels"
          : pathname.startsWith("/lab")
            ? "/lab"
            : pathname.startsWith("/about")
            ? "/about"
            : "/"; // 전체 로그(/log)·쇼츠(/shorts)는 홈에서 들어가는 페이지다
  return { detail, tab };
}

function Tabs({
  active,
  counts,
  bottom,
}: {
  active: string;
  counts?: TabCounts;
  /** 모바일 하단 탭바 안 — 터치 타깃을 키운다 */
  bottom?: boolean;
}) {
  const { lang } = useLang();
  const pathname = usePathname();
  // 숨긴 프로젝트·채널·실험실 주제는 방문자 목록에도 "미공개" 카드로 들어 있어 관리자에게도 수가 그대로다 (12/12)
  const countOf = (href: string) =>
    href === "/projects"
      ? counts?.projects
      : href === "/channels"
        ? counts?.channels
        : href === "/lab"
          ? counts?.lab
          : undefined;
  // 페이지 이동 링크다 — tab 롤이 아니라 nav + aria-current가 맞다.
  // 박스 안에 박스(세그먼트 컨트롤)는 무겁다 — 텍스트 + 민트 언더라인의
  // 조용한 탭으로 (taste 패스)
  return (
    <nav
      aria-label="주요 메뉴"
      className="flex w-full items-center md:w-auto md:gap-7"
    >
      {TABS.map((t) => {
        const on = t.href === active;
        return (
          <Link
            key={t.href}
            href={t.href}
            {...ev(bottom ? "nav-bottom" : "nav", t.href, false)}
            aria-current={on ? "page" : undefined}
            onClick={(e) => {
              // 지금 보고 있는 그 페이지의 메뉴를 다시 누르면 페이지를 새로 연다 — 맨 위에서, 고른 필터
              // (?project=)도 풀고, 새 글·쇼츠도 받는다. 같은 주소라 Next 링크로는 아무 일도 안 일어났고,
              // 하단 탭바만 맨 위로 올리기만 했다 (10/17). 글 안에서 누른 "데브로그"는 목록으로 가는
              // 이동이라 그대로 둔다
              if (pathname === t.href) {
                e.preventDefault();
                window.history.scrollRestoration = "manual";
                window.scrollTo(0, 0);
                window.location.assign(t.href);
              }
            }}
            className={`hit flex ${bottom ? "focus-inset rounded-xl min-h-[60px] text-sm min-[360px]:text-base min-[400px]:text-md transition-[color,transform] active:scale-95" : "min-h-9 rounded-md px-2.5 md:-mx-2.5 text-sm transition-colors"} flex-auto items-center justify-center font-bold duration-150 md:flex-none ${
              on
                ? bottom
                  ? "text-accent" // 하단 탭바의 현재 위치는 민트로 — 한눈에
                  : "text-ink"
                : "text-muted hover:text-ink-soft"
            }`}
          >
            <span className="relative py-1">
              {lang === "ko" ? t.ko : t.en}
              {/* 숫자는 한글보다 잉크가 아래에 앉아 0.5–1px 올려 이름과 가운데를 맞춘다 (12/16) */}
              {countOf(t.href) != null && (
                <span className="ml-1 inline-block -translate-y-[0.75px] font-sans text-xs font-medium tabular-nums text-muted">
                  {countOf(t.href)}
                </span>
              )}
              {on && (
                <span
                  className={`absolute left-0 right-0 rounded-full bg-accent ${bottom ? "-bottom-1 h-[3px]" : "-bottom-0.5 h-[2px]"}`}
                />
              )}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * 뒤로 — 직전 페이지가 아니라 들어온 목록으로 간다 (lib/nav-memory.ts). 글자는 갈 곳 이름이다:
 * "← 데브로그 · 거짓말 탐정". 서버에서는 기본 목적지로 그리고, 화면에 붙은 뒤 이 탭에서
 * 들어온 목록으로 바꾼다. 직전 페이지가 바로 그 목록이면 진짜 뒤로를 써서 스크롤을 지킨다.
 */
function BackRow() {
  const router = useRouter();
  const pathname = usePathname();
  const { lang } = useLang();
  const [target, setTarget] = useState<BackTarget>(() => backTarget(pathname, undefined, false));
  useEffect(() => {
    const update = () => setTarget(backTarget(pathname, currentPostRepo()));
    update();
    return onPostRepo(update);
  }, [pathname]);
  const label = lang === "en" ? target.en : target.ko;
  return (
    <Link
      href={target.href}
      {...ev("back", target.href, false)}
      aria-label={lang === "en" ? `Back to ${label}` : `${label}(으)로 돌아가기`}
      onClick={(e) => {
        if (cameFrom(target.href)) {
          e.preventDefault();
          router.back();
        }
      }}
      className="hit -ml-1.5 flex min-h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 font-sans text-xs text-muted transition-colors duration-150 hover:bg-panel2 hover:text-ink"
    >
      <Arrow bare dir="left" className="text-base" />
      <span className="truncate">{label}</span>
    </Link>
  );
}

/** 주소가 바뀔 때마다 지금 페이지를 남긴다 — 뒤로가 들어온 목록을 알게 */
function useRememberPage() {
  const pathname = usePathname();
  useEffect(() => rememberPage(pathname, window.location.search), [pathname]);
}

/** 스크롤 내리면 true, 올리거나 상단 근처면 false — 하단 탭바 숨김용 */
function useScrollingDown() {
  const [down, setDown] = useState(false);
  const pathname = usePathname();
  // 페이지를 이동하면 스크롤이 리셋되므로 바도 다시 보여준다
  useEffect(() => setDown(false), [pathname]);
  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - lastY;
        // 6px 임계 — 러버밴드·미세 떨림에 바가 깜빡이지 않게
        if (y < 80) setDown(false);
        else if (dy > 6) setDown(true);
        else if (dy < -6) setDown(false);
        lastY = y;
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return down;
}

/**
 * 맨 위로 버튼 (12/15 폰, 12/19 넓은 화면도) — 화면 한 장 반쯤 내려간 뒤에만 오른쪽 아래에 뜬다. 폰은 아래 탭바가 보일 때
 * 그 위에, 숨으면 그 자리로 내려온다(탭바 높이 61px). 넓은 화면은 탭바가 없어 오른쪽 아래 24px에 둔다 — 긴 글·성과 탭에서
 * 위로 돌아갈 길이 스크롤뿐이었다. 팝업(aria-modal)이나 앱 설치 안내가 떠 있으면 숨긴다(설치 안내가 같은 자리에 뜬다).
 * 움직임 줄이기 설정이면 바로 맨 위로 간다
 */
function TopButton({ navShown }: { navShown: boolean }) {
  const { lang } = useLang();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > window.innerHeight * 1.5);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const toTop = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };
  return (
    <button
      type="button"
      onClick={toTop}
      aria-label={lang === "en" ? "Back to top" : "맨 위로"}
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      className={`fixed right-4 z-30 flex h-[44px] w-[44px] items-center justify-center rounded-full border border-line-strong bg-panel/90 text-ink-soft shadow-[0_6px_18px_rgba(5,8,12,0.55)] backdrop-blur-md transition-[opacity,bottom] duration-200 ease-out hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none bottom-[var(--top-btn-bottom)] md:right-6 md:bottom-6 [body:has([aria-modal=true])_&]:hidden [body:has([data-install-toast])_&]:hidden ${
        show ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
      style={{ "--top-btn-bottom": `calc(${navShown ? "61px + 12px" : "16px"} + env(safe-area-inset-bottom))` } as CSSProperties}
    >
      <Arrow bare dir="up" className="text-lg" />
    </button>
  );
}

/**
 * 층 순서 (z-index). 본문과 크롬이 같은 값을 쓰면 DOM 순서로 승부가 나서,
 * 아래쪽에 있는 카드가 고정 탭바 위로 올라온다 — 실제로 홈 카드의 "열기 ↗"가
 * 탭바의 "소개" 자리에 겹쳐 찍혔다. 그래서 값을 여기서 한 줄로 정한다.
 *
 *   z-[1]  본문 안에서만 다투는 것 (카드의 스트레치 링크 위에 뜨는 실제 링크)
 *   z-30   사이트 크롬 (상단 헤더, 하단 탭바)
 *   z-40   알림 (앱 설치 안내 — 탭바 위에 떠야 한다)
 *   z-50   라이트박스 (전체를 덮는다)
 *
 * 본문에는 10·20을 쓰지 않는다. 크롬을 넘어야 할 일이 생기면 이 목록을 고친다.
 */
export function SiteHeader({ counts }: { counts?: TabCounts }) {
  const { detail, tab } = useRoute();
  const scrollingDown = useScrollingDown();
  useRememberPage();
  const { lang } = useLang();
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-bg">
        <div className="mx-auto flex max-w-[430px] flex-col gap-3 px-5 py-3 max-[359px]:px-4 md:max-w-[1120px] md:flex-row md:items-center md:justify-between md:px-6 md:py-3.5 lg:px-8">
          <div className="flex min-h-8 items-center justify-between gap-4">
            {detail ? (
              <>
                <span className="min-w-0 md:hidden">
                  <BackRow />
                </span>
                <Link href="/" {...ev("logo", "home", false)} className="hit -mx-1.5 hidden rounded-md px-1.5 md:block">
                  <Wordmark />
                </Link>
              </>
            ) : (
              <Link href="/" {...ev("logo", "home", false)} className="hit -mx-1.5 rounded-md px-1.5">
                <Wordmark />
              </Link>
            )}
            {/* 전역 KO/EN — 모바일은 첫 줄 우측(상세에서도 보인다) */}
            <span className="flex items-center gap-2 md:hidden">
              <SearchButton />
              <AdminMenu />
              <NotifyBell />
              <LangSwitch />
            </span>
          </div>
          {/* 상단 탭은 데스크톱만 — 모바일은 아래 고정 탭바가 담당 */}
          {/* 탭 사이(28px)보다 탭↔토글 간격이 더 넓어야 한다 — 20px였더니
              토글이 "소개"에 붙어 한 묶음처럼 보였다 */}
          <div className="hidden items-center gap-4 md:flex md:gap-10">
            <Tabs active={tab} counts={counts} />
            <span className="hidden items-center gap-2 md:flex">
              <SearchButton keys />
              <AdminMenu />
              <NotifyBell />
              <LangSwitch />
            </span>
          </div>
        </div>
      </header>
      {/* 모바일 하단 탭바 — 홈 인디케이터 영역(safe-area)만큼 아래 여백.
          본문과 같은 배경이면 묻힌다 — 패널색 + 위쪽 그림자로 층을 분리.
          스크롤 내리면 아래로 내려가 숨고, 올리면 복귀. 모션 축소 설정은 즉시 전환 */}
      <div
        data-bottom-nav
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-panel/85 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_24px_rgba(5,8,12,0.55)] backdrop-blur-md transition-transform duration-200 ease-out motion-reduce:transition-none md:hidden ${
          scrollingDown ? "translate-y-full" : "translate-y-0"
        }`}
      >
        <div className="mx-auto max-w-[430px] px-2">
          <Tabs active={tab} counts={counts} bottom />
        </div>
      </div>
      <TopButton navShown={!scrollingDown} />
      {detail && (
        // 돌아가기 줄도 랜드마크 안에 둔다 — 머리글·본문 어디에도 속하지 않아 화면 읽기 프로그램의 영역 이동에서 빠졌다 (12/15)
        <nav aria-label={lang === "en" ? "Back" : "돌아가기"} className="mx-auto hidden w-full max-w-[1120px] px-6 pt-[18px] md:block lg:px-8">
          <BackRow />
        </nav>
      )}
    </>
  );
}
