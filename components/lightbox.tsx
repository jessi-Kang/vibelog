"use client";
/**
 * MediaLightbox — 스크린샷·쇼츠용 레이어 팝업.
 * 데스크톱(md+): 어두운 스크림 위 중앙 패널, 컨트롤은 패널 밖 모서리(항상 표시).
 * 모바일: 진짜 풀스크린. 컨트롤(닫기·한/영)은 오버레이로 떠 있다가 몇 초 뒤
 * 자동으로 사라지고, 화면을 탭하면 다시 나타난다 — 쇼츠 플랫폼과 같은 문법.
 * (상단 바로 분리하는 안은 풀스크린 몰입을 깨서 반려)
 * 닫기: 닫기 버튼 · ESC · 스크림 클릭. 열려 있는 동안 페이지 스크롤 잠금.
 * 여러 장(slides)이면 좌우 화살표·키보드 ←→·옆으로 밀기(손가락을 따라 끌린다)로 넘기고 몇 번째 장인지 띄운다 —
 * 인스타 여러 장 게시물을 열었는데 첫 장만 보이고 나머지를 볼 길이 없었다 (12/12).
 */
import { track } from "@/lib/track";
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useLang } from "./lang";
import { MarkBoxes } from "./mark-boxes";
import { NO_DOWNLOAD } from "./media-guard";
import type { PostMark } from "@/lib/post-video";
import type { ItemKind } from "@/lib/item-id";
import { VisibilityToggle } from "./visibility-toggle";
import { useLiveHidden } from "./live-hidden";
import { ShareButton } from "./share";
import { useFocusTrap } from "@/lib/use-focus-trap";

/** 관리자가 팝업 안에서 숨기고 보이게 할 것 — hidden은 미리 만든 페이지·관리자 자료가 아는 상태.
 * 방금 숨긴 것(바로 반영 목록)은 팝업이 더해 본다. 방문자에게는 버튼이 그려지지 않는다 */
export interface LightboxVisibility {
  kind: ItemKind;
  id: string;
  hidden: boolean;
}

export type LightboxMedia = (
  | {
      kind: "image";
      src: string;
      label: string;
      /** screen: 화면 안에 통째로 맞춘다(가로 캡처). 없으면 폰 캡처처럼 390 폭에 세로로 스크롤.
       * screen은 원본이 화면보다 크면 확대 단추·그림 누르기로 크게 보고 끌어서(밀어서) 옮긴다 (12/21) */
      fit?: "screen";
      /** 원본을 받는 동안 먼저 띄울 작은 사본 — 원본이 크면 빈 화면이 길었다 */
      preview?: string;
      /** 글이 가리키는 자리 — 크게 봐도 같은 곳에 테두리 (components/mark-boxes.tsx) */
      marks?: PostMark[];
      width?: number;
      height?: number;
      /** 여러 장 게시물 — 있으면 src 대신 이 목록을 넘겨 본다 (화면 안에 맞춘다). 낱장 영상은 video */
      slides?: { image?: string; video?: string }[];
      /** 여러 장일 때 처음 띄울 장 (0부터) — 작업 기록 줄의 캡처를 누른 그 장부터 연다 */
      start?: number;
    }
  | {
      /** 유튜브 영상 — 사본을 뜰 수 없어 유튜브 재생기(쿠키를 남기지 않는 주소)를 띄운다. vertical은 쇼츠 */
      kind: "youtube";
      id: string;
      vertical?: boolean;
      label: string;
    }
  | {
      kind: "video";
      /** koSm·enSm: 540×960 작은 사본 — 작게 띄울 때 고른다 */
      sources: { ko?: string; en?: string; koSm?: string; enSm?: string };
      lang?: "ko" | "en";
      label: string;
    }
) & {
  visibility?: LightboxVisibility;
  /** 공유 주소(이 사이트 경로) — 있으면 닫기 옆에 공유 버튼. 숨긴 것이면 그리지 않는다 (components/share.tsx) */
  share?: string;
  /** 원래 게시물 주소(인스타·유튜브) — 있으면 공유 옆에 원래 게시물로 가는 버튼. 폰의 글 화면에는 캡션 목록이 없어 이것이 원래 게시물로 가는 길이다 (12/18) */
  origin?: { href: string; name: { ko: string; en: string } };
};

const UI_HIDE_MS = 2600;

export function MediaLightbox({
  media,
  onClose,
}: {
  media: LightboxMedia;
  onClose: () => void;
}) {
  // 열 때 포커스는 닫기 버튼이 아니라 팝업 자신에 둔다 — 닫기 버튼에 두면 ←→로 넘기는 순간
  // 브라우저가 키보드 사용으로 보고 닫기 버튼에 포커스 테두리를 그렸다 (12/12)
  const dialogRef = useRef<HTMLDivElement>(null);
  const site = useLang(); // aria 라벨용 — 재생 언어와는 별개
  const live = useLiveHidden();
  const vis = media.visibility;
  const hiddenNow = Boolean(vis && (vis.hidden || live[vis.kind].has(vis.id)));
  const [lang, setLang] = useState<"ko" | "en">(
    media.kind === "video" ? (media.lang ?? "ko") : "ko",
  );

  // 모바일 오버레이 컨트롤 표시 상태 — 잠깐 보였다가 사라지고, 탭이 토글
  const [showUi, setShowUi] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pokeUi = useCallback(() => {
    setShowUi(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowUi(false), UI_HIDE_MS);
  }, []);

  const pages = media.kind === "image" && media.slides?.length ? media.slides : null;
  const [page, setPage] = useState(() => (media.kind === "image" && pages ? Math.min(Math.max(0, media.start ?? 0), pages.length - 1) : 0));
  const total = pages?.length ?? 0;
  const go = useCallback(
    (d: number) => {
      if (total < 2) return;
      setPage((p) => Math.min(total - 1, Math.max(0, p + d)));
    },
    [total],
  );
  const drag = useRef<{ x: number; y: number; locked: boolean } | null>(null);
  const [dragDx, setDragDx] = useState(0);
  // 장 틀의 가로:세로 — 지금 장의 그림·영상이 실제 크기를 알려 주면 맞춘다 (처음엔 인스타 여러 장 기본 4:5)
  const [ratio, setRatio] = useState(4 / 5);
  const fitRatio = useCallback((w: number, h: number) => {
    if (w > 0 && h > 0) setRatio(Math.round((w / h) * 1000) / 1000);
  }, []);
  // 마우스로 밀어 넘긴 뒤 떨어지는 클릭이 바탕 클릭(닫기)으로 읽히지 않게 한 번 삼킨다
  const swiped = useRef(false);

  // 확대 (fit screen) — 원본이 맞춘 크기보다 충분히 크면 단추를 둔다. 누른 자리를 화면 가운데에 둔다
  const screenFit = media.kind === "image" && media.fit === "screen" && !pages;
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [fitW, setFitW] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const zoomAt = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const zoomBox = useRef<HTMLDivElement>(null);
  const zoomW = natural && fitW ? Math.min(natural.w, Math.max(fitW * 3, (typeof window !== "undefined" ? window.innerWidth : 0) * 1.5)) : 0;
  const canZoom = screenFit && zoomW > fitW * 1.3;
  const [srcReady, setSrcReady] = useState(!(media.kind === "image" && media.preview));
  useEffect(() => {
    if (media.kind !== "image" || !media.preview || srcReady) return;
    const im = new Image();
    im.onload = () => setSrcReady(true);
    im.src = media.src;
  }, []);
  const toggleZoom = (e?: { clientX: number; clientY: number; currentTarget: Element }) => {
    if (!canZoom && !zoomed) return;
    if (!zoomed && e) {
      const r = e.currentTarget.getBoundingClientRect();
      zoomAt.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    } else if (!zoomed) zoomAt.current = { x: 0.5, y: 0.5 };
    setZoomed((z) => !z);
  };
  useEffect(() => {
    const el = zoomBox.current;
    if (!zoomed || !el || !natural) return;
    const h = (zoomW * natural.h) / natural.w;
    el.scrollLeft = zoomAt.current.x * zoomW - el.clientWidth / 2;
    el.scrollTop = zoomAt.current.y * h - el.clientHeight / 2;
  }, [zoomed]);

  // 방문 행동 기록 (lib/track.ts) — 무엇을 열었는지, 영상을 어디까지 봤는지, 몇 장째까지 넘겼는지
  const evKind = media.kind === "video" ? "short" : media.kind === "youtube" ? "youtube" : pages ? "post" : "image";
  const evId = (media.share ?? (media.kind === "youtube" ? media.id : media.kind === "image" ? media.src : media.label)).slice(0, 120);
  const quartiles = useRef(new Set<number>());
  // 효과가 두 번 도는 개발 모드에서도 한 번만 적도록 ref로 막는다
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    track("media_open", { kind: evKind, id: evId });
  }, []);
  const lastPage = useRef(page);
  useEffect(() => {
    if (lastPage.current === page) return;
    lastPage.current = page;
    track("media_page", { id: evId, page: page + 1 });
  }, [page]);
  const onProgress = (e: SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (!v.duration || !Number.isFinite(v.duration)) return;
    const pct = (v.currentTime / v.duration) * 100;
    for (const q of [25, 50, 75, 100]) {
      // 끝 장면은 timeupdate가 정확히 100에 닿지 않는 일이 있어 97부터 다 본 것으로 친다
      if ((q === 100 ? pct >= 97 : pct >= q) && !quartiles.current.has(q)) {
        quartiles.current.add(q);
        track("media_progress", { kind: evKind, id: pages ? `${evId}#${page + 1}` : evId, pct: q });
      }
    }
  };

  useFocusTrap(dialogRef);
  useEffect(() => {
    dialogRef.current?.focus();
    pokeUi();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = prev;
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [onClose, pokeUi, go]);

  // 데스크톱 팝업은 화면 높이의 85%로 띄운다 — 그 폭이 기기 화소로 640 이하면 작은 사본이 더 곱다.
  // 1080px 원본을 브라우저가 한 번에 두 배 넘게 줄이면 작은 글자가 들쭉날쭉했다 (10/11)
  const wantSmall =
    typeof window !== "undefined" &&
    window.matchMedia("(min-width: 768px)").matches &&
    window.innerHeight * 0.85 * (9 / 16) * (window.devicePixelRatio || 1) <= 640;
  const pick = (l: "ko" | "en") =>
    media.kind === "video"
      ? ((wantSmall ? media.sources[`${l}Sm` as "koSm" | "enSm"] : undefined) ?? media.sources[l])
      : undefined;
  const videoSrc =
    media.kind === "video"
      ? (pick(lang) ?? pick("ko") ?? pick("en"))
      : undefined;
  const bothLangs =
    media.kind === "video" && Boolean(media.sources.ko && media.sources.en);

  // md 미만에서만 자동 숨김 — 데스크톱 컨트롤은 패널 밖이라 항상 표시
  const overlayCls = `${
    showUi ? "opacity-100" : "pointer-events-none opacity-0"
  } transition-opacity duration-300 md:pointer-events-auto md:opacity-100`;

  const navBtn = (d: -1 | 1) => {
    // 끝 장에서는 그쪽 화살표를 감춘다 — 더 넘길 것이 없다는 표시
    if (d < 0 ? page === 0 : page === total - 1) return null;
    return (
      <button
        type="button"
        aria-label={d < 0 ? (site.lang === "en" ? "Previous photo" : "이전 사진") : site.lang === "en" ? "Next photo" : "다음 사진"}
        onClick={(e) => {
          e.stopPropagation();
          go(d);
          pokeUi();
        }}
        className={`absolute top-1/2 z-10 grid h-[44px] w-[44px] -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-line bg-panel/95 text-ink-soft transition-colors duration-150 hover:bg-panel2 md:h-[52px] md:w-[52px] ${d < 0 ? "left-3 md:left-8" : "right-3 md:right-8"} ${overlayCls}`}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={d < 0 ? "M15 6l-6 6l6 6" : "M9 6l6 6l-6 6"} />
        </svg>
      </button>
    );
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={media.label}
      // 모바일: 탭이 네이티브 플레이어 컨트롤에 먹혀 클릭 핸들러가 안 올 수
      // 있다 — pointerdown 캡처 단계에서 어디를 눌러도 컨트롤을 소환한다.
      // 스크림 탭 닫기는 데스크톱만 (풀스크린에선 오작동 닫힘이 된다).
      onPointerDownCapture={pokeUi}
      onClick={() => {
        if (window.matchMedia("(min-width: 768px)").matches) onClose();
      }}
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-bg-deep/90 outline-none md:items-center md:p-8"
    >
      {bothLangs && (
        <div
          aria-label={site.lang === "en" ? "Video language" : "영상 언어"}
          onClick={(e) => e.stopPropagation()}
          className={`absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-10 flex gap-1 rounded-md border border-line bg-panel/95 p-1 md:left-8 md:top-8 md:gap-1.5 md:rounded-lg md:p-1.5 ${overlayCls}`}
        >
          {(["ko", "en"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={lang === v}
              onClick={() => {
                setLang(v);
                pokeUi();
              }}
              // 태블릿·데스크탑에서는 크게 — 큰 화면에 폰만큼 작은 버튼이
              // 떠 있어 눌러야 할 것으로 안 읽혔다 (모바일은 그대로)
              className={`min-h-7 cursor-pointer rounded-sm px-2.5 font-sans text-sm font-bold transition-colors duration-150 md:min-h-13 md:px-4 md:text-md ${
                lang === v
                  ? "bg-panel2 text-ink"
                  : "text-muted hover:text-ink-soft"
              }`}
            >
              {v.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      {/* 오른쪽 위 줄 — 공유·숨김(관리자에게만)·닫기. 한 줄에 두어 방문자에게 숨김 자리가 비어 보이지 않게 한다 */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-10 flex items-start gap-2 md:right-8 md:top-8 md:gap-3 ${overlayCls}`}
      >
        {media.origin && (
          <a
            href={media.origin.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={site.lang === "en" ? `Open on ${media.origin.name.en}` : `${media.origin.name.ko}에서 보기`}
            className="grid h-9 w-9 place-items-center rounded-md border border-line bg-panel/95 text-ink-soft transition-colors duration-150 hover:bg-panel2 md:h-13 md:w-13 md:rounded-lg"
          >
            {/* Tabler external-link */}
            <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6" />
              <path d="M11 13l9 -9" />
              <path d="M15 4h5v5" />
            </svg>
          </a>
        )}
        {canZoom && (
          <button
            type="button"
            aria-label={zoomed ? (site.lang === "en" ? "Fit to screen" : "화면에 맞추기") : site.lang === "en" ? "Zoom in" : "크게 보기"}
            aria-pressed={zoomed}
            onClick={() => toggleZoom()}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-md border border-line bg-panel/95 text-ink-soft transition-colors duration-150 hover:bg-panel2 md:h-13 md:w-13 md:rounded-lg"
          >
            {/* Tabler zoom-in / zoom-out */}
            <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" />
              <path d="M7 10l6 0" />
              {!zoomed && <path d="M10 7l0 6" />}
              <path d="M21 21l-6 -6" />
            </svg>
          </button>
        )}
        {media.share && !hiddenNow && <ShareButton path={media.share} size="lg" />}
        {vis && <VisibilityToggle kind={vis.kind} id={vis.id} hidden={hiddenNow} size="lg" name={{ ko: media.label.replace(/^Short: | 쇼츠$/g, "") }} />}
        <button
          type="button"
          aria-label={site.lang === "en" ? "Close" : "닫기"}
          onClick={onClose}
          // 노치 폰 풀스크린에서 상태바 밑에 깔리지 않게 safe-area만큼 내린다
          className="grid h-9 w-9 cursor-pointer place-items-center rounded-md border border-line bg-panel/95 text-ink-soft transition-colors duration-150 hover:bg-panel2 md:h-13 md:w-13 md:rounded-lg"
        >
          <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6l-12 12" />
            <path d="M6 6l12 12" />
          </svg>
        </button>
      </div>
      {media.kind === "youtube" ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(media.id)}?autoplay=1&playsinline=1&rel=0`}
          title={media.label}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onClick={(e) => e.stopPropagation()}
          className={`w-full border-0 bg-bg-deep md:rounded-lg md:border md:border-line ${
            media.vertical ? "h-full md:aspect-[9/16] md:h-[85dvh] md:w-auto" : "my-auto aspect-video md:my-0 md:w-[min(calc(100vw-14rem),calc(85dvh*16/9))]"
          }`}
        />
      ) : media.kind === "video" ? (
        <video
          key={videoSrc}
          src={videoSrc}
          controls
          {...NO_DOWNLOAD}
          autoPlay
          playsInline
          onTimeUpdate={onProgress}
          onClick={(e) => e.stopPropagation()}
          className="h-full w-full bg-bg-deep object-contain md:aspect-[9/16] md:h-[85dvh] md:w-auto md:rounded-lg md:border md:border-line"
        />
      ) : pages ? (
        // 여러 장 게시물 — 장을 가로로 이어 붙인 띠를 손가락을 따라 끌고, 놓으면 가까운 장으로 붙는다.
        // 끝에 닿으면 덜 끌린다. 영상 장도 같은 띠 위에 있어서 영상 위에서 밀어도 넘어간다 —
        // 그림 위에서만 받던 때는 영상만 든 게시물(영상 5개)을 폰에서 넘길 수 없었다 (12/13)
        <div
          className="relative flex h-full w-full touch-pan-y select-none flex-col items-center justify-center gap-3 overflow-hidden bg-bg-deep md:bg-transparent"
          onPointerDown={(e) => {
            // 마우스로 영상 위를 끌면 재생 막대를 옮기는 것이다 — 데스크톱은 화살표·←→로 넘긴다
            if (e.pointerType === "mouse" && (e.target as HTMLElement).tagName === "VIDEO") return;
            drag.current = { x: e.clientX, y: e.clientY, locked: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            if (!d.locked) {
              if (Math.abs(e.clientY - d.y) > Math.abs(dx) && Math.abs(e.clientY - d.y) > 8) {
                drag.current = null;
                return;
              }
              if (Math.abs(dx) < 8) return;
              d.locked = true;
            }
            const edge = (page === 0 && dx > 0) || (page === total - 1 && dx < 0);
            setDragDx(edge ? dx / 3 : dx);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d?.locked) return;
            const dx = e.clientX - d.x;
            const w = e.currentTarget.clientWidth || 1;
            setDragDx(0);
            swiped.current = true;
            if (Math.abs(dx) > Math.min(60, w * 0.18)) go(dx < 0 ? 1 : -1);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setDragDx(0);
          }}
          onClick={(e) => {
            if (swiped.current) {
              swiped.current = false;
              e.stopPropagation();
            }
          }}
        >
          {/* 장 틀은 그림 비율대로 잡는다 — 화면 높이를 다 쓰던 때는 영상 재생 막대가 그림에서 멀리 화면 맨 아래에
              붙었고, 몇 번째 장인지 표시를 둘 자리가 그림 곁에 없었다 */}
          <div
            className="relative flex-none overflow-hidden [--fh:calc(100dvh-5rem)] [--fw:100vw] md:rounded-lg md:[--fh:calc(100dvh-8rem)] md:[--fw:calc(100vw-14rem)]"
            style={{ aspectRatio: String(ratio), width: `min(var(--fw), calc(var(--fh) * ${ratio}))` }}
          >
            <div
              className={`flex h-full w-full ${dragDx === 0 ? "transition-transform duration-300 ease-out motion-reduce:transition-none" : ""}`}
              style={{ transform: `translateX(calc(${-page * 100}% + ${dragDx}px))` }}
            >
              {pages.map((slide, i) => (
                <div
                  key={`${i}-${slide.video ?? slide.image}`}
                  aria-hidden={i !== page}
                  className="h-full w-full flex-none"
                >
                  {Math.abs(i - page) > 1 ? null : slide.video && i === page ? (
                    <video
                      src={slide.video}
                      poster={slide.image}
                      controls
                      {...NO_DOWNLOAD}
                      autoPlay
                      playsInline
                      aria-label={total > 1 ? `${media.label} (${page + 1}/${total})` : media.label}
                      onLoadedMetadata={(e) => {
                        quartiles.current.clear();
                        fitRatio(e.currentTarget.videoWidth, e.currentTarget.videoHeight);
                      }}
                      onTimeUpdate={onProgress}
                      onClick={(e) => e.stopPropagation()}
                      className="block h-full w-full touch-pan-y bg-bg-deep object-contain"
                    />
                  ) : slide.image ? (
                    // 옆 장은 그림(영상이면 표지)만 그려 둔다 — 끄는 동안 다음 장이 보이고, 영상은 그 장에 왔을 때 튼다
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={slide.image}
                      alt={i === page ? (total > 1 ? `${media.label} (${page + 1}/${total})` : media.label) : ""}
                      draggable={false}
                      onLoad={i === page ? (e) => fitRatio(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight) : undefined}
                      onClick={(e) => e.stopPropagation()}
                      className="block h-full w-full object-contain"
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </div>
          {total > 1 && (
            <>
              {navBtn(-1)}
              {navBtn(1)}
              {/* 몇 번째 장인지는 그림 바로 아래 점으로 — 인스타 여러 장과 같은 자리. 숫자는 화면 낭독기에만 읽힌다 */}
              <div className="flex h-2 items-center gap-1.5" aria-hidden="true">
                {pages.map((_, i) => (
                  <span
                    key={i}
                    className={`block h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none ${i === page ? "w-4 bg-ink" : "w-1.5 bg-line-strong"}`}
                  />
                ))}
              </div>
              <span aria-live="polite" className="sr-only">
                {page + 1} / {total}
              </span>
            </>
          )}
        </div>
      ) : media.fit === "screen" && zoomed && natural ? (
        // 크게 본 그림 — 화면보다 큰 그림을 끌어서(폰은 밀어서) 옮긴다. 그림을 다시 누르면 화면에 맞춘다
        <div
          ref={zoomBox}
          onClick={(e) => e.stopPropagation()}
          className="h-full w-full overflow-auto overscroll-contain bg-bg-deep"
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse") return;
            const el = e.currentTarget;
            drag.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop, locked: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || e.pointerType !== "mouse" || !(e.buttons & 1)) return;
            const el = e.currentTarget;
            if (Math.abs(d.x - el.scrollLeft - e.clientX) + Math.abs(d.y - el.scrollTop - e.clientY) > 4) d.locked = true;
            el.scrollLeft = d.x - e.clientX;
            el.scrollTop = d.y - e.clientY;
          }}
          onPointerUp={() => {
            swiped.current = Boolean(drag.current?.locked);
            drag.current = null;
          }}
        >
          <div className="flex min-h-full w-max min-w-full items-center justify-center">
          <div className="relative shrink-0" style={{ width: zoomW }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={media.src}
              alt={media.label}
              draggable={false}
              onClick={() => {
                if (swiped.current) {
                  swiped.current = false;
                  return;
                }
                setZoomed(false);
              }}
              className="block h-auto w-full cursor-zoom-out select-none bg-bg"
            />
            {media.marks && <MarkBoxes marks={media.marks} />}
          </div>
          </div>
        </div>
      ) : media.fit === "screen" ? (
        // 글에 끼운 가로 캡처 — 화면 안에 통째로 맞춰 띄운다. 테두리가 그림과 같이 줄도록
        // 그림 크기에 딱 맞는 상자 안에 그린다
        <div className="grid h-full w-full place-items-center bg-bg-deep p-4 md:bg-transparent md:p-8">
          <div onClick={(e) => e.stopPropagation()} className="relative max-h-full max-w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={srcReady ? media.src : (media.preview ?? media.src)}
              alt={media.label}
              width={media.width}
              height={media.height}
              draggable={false}
              ref={(el) => {
                if (el && el.complete && el.naturalWidth && srcReady && !natural) setNatural({ w: el.naturalWidth, h: el.naturalHeight });
                if (el && el.clientWidth && el.clientWidth !== fitW) setFitW(el.clientWidth);
              }}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (srcReady) setNatural({ w: el.naturalWidth, h: el.naturalHeight });
                setFitW(el.clientWidth);
              }}
              onClick={(e) => toggleZoom(e)}
              className={`block h-auto max-h-[calc(100dvh-2rem)] w-auto max-w-[calc(100vw-2rem)] rounded-md bg-bg md:max-h-[85dvh] md:max-w-[calc(100vw-14rem)] md:rounded-lg ${canZoom ? "cursor-zoom-in" : ""}`}
              style={media.width && media.height ? { aspectRatio: `${media.width} / ${media.height}` } : undefined}
            />
            {media.marks && <MarkBoxes marks={media.marks} />}
          </div>
        </div>
      ) : (
        // 폰 풀페이지 캡처는 세로로 매우 길다 — 팝업 안에서 세로 스크롤로 전체를 본다
        <div
          onClick={(e) => e.stopPropagation()}
          className="h-full w-full overflow-y-auto overscroll-contain bg-bg md:h-auto md:max-h-[85dvh] md:w-[390px] md:rounded-lg md:border md:border-line"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={media.src} alt={media.label} className="w-full" />
        </div>
      )}
    </div>
  );
}
