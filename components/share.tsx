"use client";
/**
 * 공유 버튼 — 푸터(사이트 메인)와 콘텐츠 하나하나(글·리서치·쇼츠·채널 게시물·실험실 메모).
 *
 * 홈 화면에 앱으로 설치하면(standalone) 주소창이 없어서, 지금 보고 있는 글이나 팝업으로 연 게시물의 주소를
 * 꺼낼 길이 없었다 (12/13). 그래서 콘텐츠마다 버튼을 둔다.
 *
 * 폰에서는 OS 공유 시트를 열고(카톡·메시지 등으로 바로 넘어간다), 그게 없는 데스크탑 브라우저에서는 주소를
 * 클립보드에 복사하고 아이콘 옆에 "링크를 복사했습니다"를 잠깐 띄운다. 두 길이 다 막힌 환경(권한 차단·비보안
 * 컨텍스트)에서는 "복사하지 못했습니다"를 띄운다 — 눌렀는데 아무 일도 안 나는 게 제일 나쁘다.
 *
 * 숨긴 콘텐츠에는 이 버튼을 두지 않는다 — 부르는 쪽이 정한다.
 */
import { track } from "@/lib/track";
import { useEffect, useRef, useState } from "react";
import { SITE_URL } from "@/lib/site";
import { useLang } from "./lang";

type State = "idle" | "copied" | "failed";

/** 팝업으로 여는 콘텐츠의 공유 주소 — 미리보기 카드를 그 콘텐츠로 띄우고 그 팝업이 열린 페이지로 보낸다 (app/s) */
/** vid는 숨김에 쓰는 id와 같은 `<채널>/<게시물 코드>`·`<주제>/<메모 id>` (lib/item-id.ts) */
export const shareCpostPath = (vid: string) => `/s/c/${vid.split("/").map(encodeURIComponent).join("/")}`;
export const shareNotePath = (nid: string) => `/s/n/${nid.split("/").map(encodeURIComponent).join("/")}`;
/** 쇼츠는 그 쇼츠가 붙은 글 주소에서 바로 재생한다 — 미리보기 카드도 그 글의 카드다 */
export const shareShortPath = (postPath: string) => `${postPath}?open=short`;

/**
 * 공유 주소로 들어온 사람에게 그 팝업을 바로 연다 — 주소의 ?open=<값>과 맞는 것을 찾으면 한 번 열고 주소에서 지운다
 * (닫은 뒤 새로고침해도 다시 열리지 않게). 목록이 늦게 채워지는 칸(받은 즉시 보이는 게시물)도 있어 목록이 바뀔 때마다 본다
 */
export function useOpenParam<T>(items: T[], match: (item: T, value: string) => boolean, open: (item: T) => void) {
  const done = useRef(false);
  const matchRef = useRef(match);
  const openRef = useRef(open);
  matchRef.current = match;
  openRef.current = open;
  useEffect(() => {
    if (done.current) return;
    const u = new URL(window.location.href);
    const v = u.searchParams.get("open");
    if (!v) {
      done.current = true;
      return;
    }
    const hit = items.find((x) => matchRef.current(x, v));
    if (!hit) return;
    done.current = true;
    u.searchParams.delete("open");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    openRef.current(hit);
  }, [items]);
}

/**
 * 영어 화면에서 공유한 주소 — 받은 사람도 영어로 열린다 (components/lang.tsx가 lang=en을 읽는다).
 * 팝업 주소(/s/c·/s/n)는 열릴 때마다 만드는 페이지라 lang=en만 붙이면 미리보기 카드도 영어가 된다. 나머지는
 * 미리 만든 페이지라 카드가 한국어로 굳어 있어 /s/en<원래 주소>로 보낸다 (lib/share-en.ts)
 */
export function withLang(url: string, lang: "ko" | "en") {
  if (lang !== "en") return url;
  const u = new URL(url, SITE_URL);
  if (u.origin !== new URL(SITE_URL).origin) return url;
  if (u.pathname.startsWith("/s/")) u.searchParams.set("lang", "en");
  else u.pathname = `/s/en${u.pathname === "/" ? "" : u.pathname}`;
  return u.toString();
}

/** 공유한 것이 무엇인지 — 주소 꼴로 구분한다 (lib/track.ts) */
function shareKind(path: string): string {
  const p = path.replace(/^https?:\/\/[^/]+/, "");
  if (p.includes("open=short")) return "short";
  if (p.startsWith("/s/c/")) return "post";
  if (p.startsWith("/s/n/")) return "note";
  if (p.startsWith("/s/w/")) return "worklog";
  if (p.startsWith("/p/")) return "devlog";
  if (/^\/lab\/[^/]+\/r\//.test(p)) return "research";
  if (p.startsWith("/projects/")) return "project";
  if (p.startsWith("/channels/")) return "channel";
  if (p.startsWith("/lab/")) return "lab";
  return p === "/" || p === "" ? "home" : "page";
}

function useShare(path: string) {
  const { lang } = useLang();
  const [state, setState] = useState<State>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const flash = (next: State) => {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2200);
  };
  const share = async () => {
    const url = withLang(path.startsWith("http") ? path : `${SITE_URL}${path}`, lang);
    if (navigator.share) {
      try {
        // 주소만 보낸다. 제목·설명을 같이 넘기면 카톡 같은 앱이 그걸 글자로 한 번 붙이고 미리보기 카드에서
        // 또 보여 준다 — "소개 · vibelog - https://..."처럼 애매한 이름이 붙어 나갔다.
        await navigator.share({ url });
        track("share", { kind: shareKind(path), how: "sheet" });
      } catch {
        // 사용자가 시트를 닫은 것도 여기로 온다 — 실패로 취급하지 않는다
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      track("share", { kind: shareKind(path), how: "copy" });
      flash("copied");
    } catch {
      flash("failed");
    }
  };
  return { state, share };
}

const TEXT = {
  copied: { ko: "링크를 복사했습니다", en: "Link copied" },
  failed: { ko: "복사하지 못했습니다", en: "Couldn't copy" },
};

/**
 * Tabler share (선) — 복사되면 잠깐 체크로 바뀐다.
 * 동그라미가 오른쪽에 둘, 왼쪽에 하나라 테두리 상자로 가운데에 두면 무게가 오른쪽으로 쏠려 버튼 안에서 치우쳐 보였다
 * (잉크 무게중심이 30px 버튼에서 1.6px 오른쪽). 그림만 왼쪽으로 1.5단위(24 중, 무게중심이 치우친 만큼) 옮겨 눈으로 보는 가운데에 맞춘다 — 체크는 그대로
 */
const SHARE_NUDGE = 1.5;
function ShareIcon({ size, done }: { size: number; done: boolean }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox={done ? "0 0 24 24" : `${SHARE_NUDGE} 0 24 24`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={done ? "text-accent" : undefined}>
      {done ? (
        <path d="M5 12l5 5l10 -10" />
      ) : (
        <>
          <path d="M3 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
          <path d="M15 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
          <path d="M15 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" />
          <path d="M8.7 10.7l6.6 -3.4" />
          <path d="M8.7 13.3l6.6 3.4" />
        </>
      )}
    </svg>
  );
}

/** 푸터의 공유 — 어느 페이지에서 누르든 사이트 메인을 알린다 */
export function ShareLink() {
  const { lang } = useLang(); // 접근 이름도 헤더의 KO/EN을 따른다
  const { state, share } = useShare(SITE_URL);
  const label = state === "idle" ? { ko: "사이트 공유", en: "Share this site" } : TEXT[state];
  return (
    <button
      type="button"
      onClick={() => void share()}
      // 탭 영역은 음수 마진으로 푸터 줄 높이를 안 밀면서 넓힌다
      aria-label={label[lang]}
      className="hit -my-2.5 flex cursor-pointer p-2.5 text-muted transition-colors duration-150 hover:text-ink"
    >
      <ShareIcon size={15} done={state === "copied"} />
      <span className="sr-only" aria-live="polite">
        {state === "idle" ? "" : label[lang]}
      </span>
    </button>
  );
}

/**
 * 콘텐츠 하나의 공유 — 글·리서치 제목 줄, 프로젝트·채널·주제 이름 줄, 메모 카드, 팝업 위쪽 줄.
 * 크기는 옆에 서는 숨김 눈 아이콘(components/visibility-toggle.tsx)과 같다. 둘을 나란히 둘 때 칸 사이는 gap-0.5(2px)로
 * 둔다 — 칸 안쪽 여백 7px씩이 더해져 글리프 사이가 16px이 된다. gap-3이던 때는 26px이라 따로 떨어져 보였다. 묶음에는 `hit-pair`를 달아
 * 44px 누르는 칸이 서로 겹치지 않게 한다(app/globals.css) (12/18). 팝업 안에서는 size="lg"로
 * 닫기 버튼과 맞춘다.
 */
export function ShareButton({ path, size = "md", className = "" }: { path: string; size?: "md" | "lg"; className?: string }) {
  const { lang } = useLang();
  const { state, share } = useShare(path);
  const msg = state === "idle" ? null : TEXT[state][lang];
  return (
    <span className={`relative inline-flex flex-none ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          // 팝업 안에서 바탕 클릭(닫기)으로 번지지 않게
          e.stopPropagation();
          void share();
        }}
        aria-label={lang === "en" ? "Share link" : "링크 공유"}
        title={lang === "en" ? "Share link" : "링크 공유"}
        className={`hit relative grid cursor-pointer place-items-center rounded-lg text-muted transition-colors duration-150 hover:text-ink ${
          size === "lg" ? "h-9 w-9 rounded-md border border-line bg-panel/95 text-ink-soft hover:bg-panel2 md:h-13 md:w-13 md:rounded-lg" : "h-[30px] w-[30px]"
        }`}
      >
        <ShareIcon size={size === "lg" ? 20 : 16} done={state === "copied"} />
      </button>
      {msg && (
        <span
          aria-hidden
          className={`pointer-events-none absolute right-0 top-full z-20 mt-1.5 whitespace-nowrap rounded-md border px-2 py-1 font-sans text-xs font-medium ${
            state === "copied" ? "border-line-strong bg-panel2 text-ink" : "border-warn/50 bg-warn-soft text-warn"
          }`}
        >
          {msg}
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {msg ?? ""}
      </span>
    </span>
  );
}
