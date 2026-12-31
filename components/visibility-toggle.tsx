"use client";
/**
 * 관리자에게만 보이는 숨김·공개 눈 아이콘 — 프로젝트·채널 이름 옆, 글 제목 줄 끝 (lib/visibility.ts, 시안 B안 12/12).
 * 공개면 눈, 숨김이면 감은 눈(빨강, 12/31 — 회색과 주황은 공개 상태의 눈이나 삽질 표시와 섞여 바로 눈에 띄지 않았다). 누르면 반대로 바꾼다.
 * 방문자에게는 아무것도 그리지 않는다. 관리자인지는 헤더 종이 이미 묻는 /api/notifications로 안다.
 *
 * 누르면 바로 바뀌지 않는다 — 방문자 페이지는 미리 만들어 두므로, 고친 설정이 커밋되고 배포가 끝나야
 * 반영된다(몇 분). 그동안 "바꾸는 중"을 이 브라우저에 적어 두어 새로고침해도 다시 누르지 않게 한다.
 * 배포가 끝나 페이지의 상태가 목표와 같아지면 그 표시를 지운다.
 *
 * 쇼츠·채널 게시물·실험실 메모 하나는 숨기면 바로 반영된다 — 서버가 Blob의 바로 반영 목록에 먼저 적고
 * (lib/live-visibility.ts), 이 브라우저도 그 목록에 더한다 (components/live-hidden.tsx). 다시 공개하는 것은
 * 미리 만든 페이지에 그것이 빠져 있으면 배포를 기다린다. 팝업 안에서는 size="lg"로 닫기 버튼과 크기를 맞춘다.
 *
 * 누르면 먼저 확인 창을 띄운다 (12/13) — 눈 아이콘 하나만 보고는 무엇을 숨기거나 공개하는지 알기 어렵고,
 * 잘못 누르면 바로 방문자 화면이 바뀐다. 창에는 대상 이름(`name`)과 방문자 화면에서 달라지는 것 한 가지만 쓴다.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { VisibilityKind } from "@/lib/visibility";
import { cachedNotes, fetchNotes } from "./notify-bell";
import { useLang } from "./lang";
import { setLiveHidden } from "./live-hidden";
import { SMALL_BTN } from "./ui";

const PENDING_MS = 20 * 60 * 1000;
const keyOf = (kind: VisibilityKind, id: string) => `vibelog:visibility:${kind}:${id}`;

function readPending(kind: VisibilityKind, id: string): boolean | null {
  try {
    const raw = localStorage.getItem(keyOf(kind, id));
    if (!raw) return null;
    const p = JSON.parse(raw) as { hidden: boolean; at: number };
    return Date.now() - p.at < PENDING_MS ? p.hidden : null;
  } catch {
    return null;
  }
}

const LABEL: Record<VisibilityKind, { ko: string; en: string }> = {
  post: { ko: "이 글", en: "This post" },
  project: { ko: "이 프로젝트", en: "This project" },
  channel: { ko: "이 채널", en: "This channel" },
  lab: { ko: "이 주제", en: "This topic" },
  short: { ko: "이 쇼츠", en: "This short" },
  cpost: { ko: "이 게시물", en: "This post" },
  lnote: { ko: "이 메모", en: "This note" },
  research: { ko: "이 리서치", en: "This research" },
  wlog: { ko: "이 작업 기록", en: "This work log entry" },
  design: { ko: "이 디자인 가이드", en: "This design guide" },
};

const FAST = new Set<VisibilityKind>(["short", "cpost", "lnote", "wlog"]);

/** 숨기면 방문자 화면에서 무엇이 달라지나 — 확인 창의 한 줄 */
const HIDE_EFFECT: Record<VisibilityKind, { ko: string; en: string }> = {
  post: { ko: "방문자 화면에서 이 글이 빠집니다.", en: "Visitors won't see this post." },
  project: { ko: "방문자에게는 이름 없는 미공개 카드만 보이고 글과 쇼츠가 빠집니다.", en: "Visitors see only an unnamed card. Its posts and shorts are removed." },
  channel: { ko: "방문자에게는 이름 없는 미공개 카드만 보이고 채널로그와 게시물이 빠집니다.", en: "Visitors see only an unnamed card. Its logs and posts are removed." },
  lab: { ko: "방문자에게는 이름 없는 미공개 카드만 보이고 랩로그, 메모, 리서치가 빠집니다.", en: "Visitors see only an unnamed card. Its logs, notes and research are removed." },
  short: { ko: "방문자 화면에서 바로 빠집니다.", en: "Visitors stop seeing it right away." },
  cpost: { ko: "방문자 화면에서 바로 빠집니다.", en: "Visitors stop seeing it right away." },
  lnote: { ko: "방문자 화면에서 바로 빠집니다.", en: "Visitors stop seeing it right away." },
  research: { ko: "배포가 끝나면(몇 분) 방문자 화면에서 빠집니다.", en: "Visitors stop seeing it once the deploy finishes (a few minutes)." },
  wlog: { ko: "방문자 화면에서 바로 빠집니다.", en: "Visitors stop seeing it right away." },
  design: { ko: "배포가 끝나면(몇 분) 방문자 화면에서 디자인 가이드 탭이 빠집니다.", en: "Visitors lose the design guide tab once the deploy finishes (a few minutes)." },
};
const SHOW_EFFECT = { ko: "배포가 끝나면(몇 분) 방문자에게 보입니다.", en: "Visitors will see it once the deploy finishes (a few minutes)." };

const josa = (word: string, withFinal: string, without: string) => {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? withFinal : without;
};

export function VisibilityToggle({
  kind,
  id,
  hidden,
  className = "",
  size = "md",
  name,
  text,
}: {
  kind: VisibilityKind;
  id: string;
  hidden: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
  /** 확인 창에 쓸 대상 이름 — 글 제목, 프로젝트·채널·주제 이름, 메모 첫머리 */
  name?: { ko: string; en?: string };
  /** 눈 아이콘 대신 글자 버튼으로 — 자동화 화면의 "바로 공개" (components/automation.tsx) */
  text?: string;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const [admin, setAdmin] = useState(false);
  /** 눌러서 바꾸는 중인 목표 상태 — 배포 전까지 */
  const [pending, setPending] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let dead = false;
    if (cachedNotes()?.admin) setAdmin(true);
    void fetchNotes().then((n) => {
      if (!dead && n) setAdmin(n.admin === true);
    });
    const p = readPending(kind, id);
    if (p === hidden) {
      localStorage.removeItem(keyOf(kind, id));
      setPending(null);
    } else if (p !== null) setPending(p);
    return () => {
      dead = true;
    };
  }, [kind, id, hidden]);

  if (!admin) return null;

  const target = !hidden;
  const toggle = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const r = await fetch("/api/admin/visibility", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, id, hidden: target }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const res = (await r.json().catch(() => ({}))) as { fast?: boolean };
      // 바로 반영된 숨기기는 기다릴 것이 없다 — 이 페이지도 바로 숨긴 상태로 그린다
      if (res.fast && FAST.has(kind)) setLiveHidden(kind as "short" | "cpost" | "lnote" | "wlog", id, target);
      if (!(res.fast && target)) {
        localStorage.setItem(keyOf(kind, id), JSON.stringify({ hidden: target, at: Date.now() }));
        setPending(target);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const what = LABEL[kind][en ? "en" : "ko"];
  const L = en ? "en" : "ko";
  const shownName = name ? (en ? name.en ?? name.ko : name.ko) : "";
  const thing = what.replace(/^이 /, "").replace(/^This /, "");
  const question = en
    ? `${target ? "Hide" : "Make"} this ${thing.toLowerCase()}${target ? "?" : " public?"}`
    : `${what}${josa(what, "을", "를")} ${target ? "숨길까요?" : "공개할까요?"}`;
  const effect = target ? HIDE_EFFECT[kind][L] : SHOW_EFFECT[L];
  const close = () => dialog.current?.close();
  // 바꾸는 중이면 바꿀 상태의 아이콘을 옅게 — 배포가 끝나야 반영된다
  const shownHidden = pending ?? hidden;
  const label =
    pending !== null
      ? en
        ? `${what}: changing to ${pending ? "hidden" : "public"}, shows up in a few minutes`
        : `${what} ${pending ? "숨기는" : "공개하는"} 중 · 몇 분 뒤 반영`
      : en
        ? `${what} is ${hidden ? "hidden" : "public"}. ${hidden ? "Make public" : "Hide"}`
        : `${what}${kind === "project" || kind === "short" ? "는" : "은"} ${hidden ? "숨김 상태입니다. 공개하기" : "공개 상태입니다. 숨기기"}`;

  return (
    <span className={`relative inline-flex flex-none ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          // 팝업 안에서 바탕 클릭(닫기)으로 번지지 않게
          e.stopPropagation();
          dialog.current?.showModal();
        }}
        disabled={busy || pending !== null}
        aria-label={label}
        title={label}
        className={text ? `${SMALL_BTN} border border-line-strong text-ink hover:bg-line disabled:cursor-default disabled:text-muted` : `hit relative grid cursor-pointer place-items-center transition-colors duration-150 disabled:cursor-default ${
          size === "lg" ? "h-9 w-9 rounded-md border bg-panel/95 md:h-13 md:w-13 md:rounded-lg" : size === "sm" ? "h-[22px] w-[22px] rounded-md" : "h-[30px] w-[30px] rounded-lg"
        } ${
          // 팝업(lg)은 영상·사진 위에 떠서 판이 있어야 보인다. 나머지 자리는 테두리 없이 아이콘만 둔다 (12/18)
          size === "lg"
            ? shownHidden ? "border-danger/50 text-danger hover:bg-danger-soft" : "border-line-strong text-muted hover:bg-panel2 hover:text-ink"
            : shownHidden ? "text-danger hover:text-danger/80" : "text-muted hover:text-ink"
        } ${pending !== null || busy ? "opacity-50" : ""}`}
      >
        {text ? (pending !== null ? (en ? "Publishing" : "공개하는 중") : text) : shownHidden ? <EyeOff size={size === "lg" ? 20 : size === "sm" ? 13 : 16} /> : <Eye size={size === "lg" ? 20 : size === "sm" ? 13 : 16} />}
      </button>
      {/* 바꾸는 중에는 옅은 아이콘만으로는 무슨 일인지 알 수 없었다 (12/15) — 반영을 기다린다는 것을 글자로도.
          팝업 안(lg)은 바로 반영되는 것들이라 두지 않는다 */}
      {pending !== null && size !== "lg" && !text && (
        // 버튼 아래 말풍선으로 띄운다 — 줄 안에 글자로 두던 때는 320 화면 소개 카드에서 제목 칸이 좁아져 이름이 글자마다 꺾였다 (12/18).
        // 공유 버튼의 "링크를 복사했습니다"와 같은 자리·모양
        <span aria-hidden className="pointer-events-none absolute right-0 top-full z-20 mt-1.5 whitespace-nowrap rounded-md border border-line-strong bg-panel2 px-2 py-1 font-sans text-xs font-medium text-ink">
          {en ? "updates in a few min" : "몇 분 뒤 반영"}
        </span>
      )}
      {/* 확인 창 — 팝업 안에서 열려도 Esc·바탕 클릭이 팝업 닫기로 번지지 않게 여기서 멈춘다 */}
      <dialog
        ref={dialog}
        aria-labelledby={`vis-q-${kind}-${id}`}
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) close();
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className="m-auto w-[min(400px,calc(100vw-32px))] rounded-xl border border-line-strong bg-panel p-0 text-left text-ink shadow-none backdrop:bg-black/60"
      >
        <div className="p-[24px]">
          <h2 id={`vis-q-${kind}-${id}`} className="m-0 font-sans text-lg font-bold">
            {question}
          </h2>
          {shownName && <p className="m-0 mt-[16px] line-clamp-2 font-sans text-md font-medium text-ink">{shownName}</p>}
          <p className={`m-0 font-sans text-sm leading-normal text-ink-soft ${shownName ? "mt-[6px]" : "mt-[12px]"}`}>{effect}</p>
          <div className="mt-[24px] flex justify-end gap-[12px]">
            <button
              type="button"
              onClick={close}
              className={`${SMALL_BTN} border border-line-strong text-ink hover:bg-panel2`}
            >
              {en ? "Cancel" : "취소"}
            </button>
            <button
              type="button"
              onClick={() => {
                close();
                void toggle();
              }}
              className={`${SMALL_BTN} text-bg ${target ? "bg-warn hover:bg-warn/90" : "bg-accent hover:bg-accent/90"}`}
            >
              {target ? (en ? "Hide" : "숨기기") : en ? "Make public" : "공개하기"}
            </button>
          </div>
        </div>
      </dialog>
      <span aria-live="polite" className="sr-only">
        {pending !== null ? label : failed ? (en ? "Couldn't start the change. Try again." : "바꾸기를 시작하지 못했습니다. 다시 눌러 주세요.") : ""}
      </span>
    </span>
  );
}

/**
 * 숨김 상태 표시 — 글자 줄에 놓는 감은 눈 (12/31). 누르는 버튼이 아닌 자리는 모두 이것을 쓴다.
 * 기준은 옆 글자의 실제 높이 가운데(한글과 숫자 모두 기준선에서 0.385em 위)다.
 * 눈을 그림(svg)이 아니라 한 글자짜리 폰트로 그린다 — 브라우저가 글자와 그림의 세로 위치를 따로 반올림해서,
 * 그림으로 두면 같은 코드라도 줄마다 위아래로 0.5px씩 다르게 어긋났다. 크기도 옆 글자를 따른다(1.1em).
 */
export function HiddenMark({ label, children, className = "" }: { label: string; children?: ReactNode; className?: string }) {
  return (
    <span role="img" aria-label={label} title={label} className={`shrink-0 whitespace-nowrap text-danger ${className}`}>
      <span aria-hidden="true" className="font-normal not-italic leading-[0] tracking-normal [font-family:vl-eye]">{"\uE000"}</span>
      {children}
    </span>
  );
}

/** Tabler eye / eye-off (선) */
function Eye({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" />
      <path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6" />
    </svg>
  );
}
function EyeOff({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.585 10.587a2 2 0 0 0 2.829 2.828" />
      <path d="M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87" />
      <path d="M3 3l18 18" />
    </svg>
  );
}
