"use client";
/**
 * 관리자에게만 보이는 숨김·공개 눈 아이콘 — 프로젝트·채널 이름 옆, 글 제목 줄 끝 (lib/visibility.ts, 시안 B안 12/12).
 * 공개면 눈, 숨김이면 감은 눈(주황). 누르면 반대로 바꾼다.
 * 방문자에게는 아무것도 그리지 않는다. 관리자인지는 머리글 종이 이미 묻는 /api/notifications로 안다.
 *
 * 누르면 바로 바뀌지 않는다 — 방문자 페이지는 미리 만들어 두므로, 고친 설정이 커밋되고 배포가 끝나야
 * 반영된다(몇 분). 그동안 "바꾸는 중"을 이 브라우저에 적어 두어 새로고침해도 다시 누르지 않게 한다.
 * 배포가 끝나 페이지의 상태가 목표와 같아지면 그 표시를 지운다.
 */
import { useEffect, useState } from "react";
import type { VisibilityKind } from "@/lib/visibility";
import { fetchNotes } from "./notify-bell";
import { useLang } from "./lang";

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
};

export function VisibilityToggle({ kind, id, hidden, className = "" }: { kind: VisibilityKind; id: string; hidden: boolean; className?: string }) {
  const { lang } = useLang();
  const en = lang === "en";
  const [admin, setAdmin] = useState(false);
  /** 눌러서 바꾸는 중인 목표 상태 — 배포 전까지 */
  const [pending, setPending] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let dead = false;
    void fetchNotes().then((n) => {
      if (!dead && n?.admin) setAdmin(true);
    });
    const p = readPending(kind, id);
    if (p === hidden) localStorage.removeItem(keyOf(kind, id));
    else if (p !== null) setPending(p);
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
      localStorage.setItem(keyOf(kind, id), JSON.stringify({ hidden: target, at: Date.now() }));
      setPending(target);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const what = LABEL[kind][en ? "en" : "ko"];
  // 바꾸는 중이면 바꿀 상태의 아이콘을 옅게 — 배포가 끝나야 반영된다
  const shownHidden = pending ?? hidden;
  const label =
    pending !== null
      ? en
        ? `${what}: changing to ${pending ? "hidden" : "public"}, shows up in a few minutes`
        : `${what} ${pending ? "숨기는" : "공개하는"} 중 · 몇 분 뒤 반영`
      : en
        ? `${what} is ${hidden ? "hidden" : "public"}. ${hidden ? "Make public" : "Hide"}`
        : `${what}${kind === "project" ? "는" : "은"} ${hidden ? "숨김 상태입니다. 공개하기" : "공개 상태입니다. 숨기기"}`;

  return (
    <span className={`inline-flex flex-none ${className}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={busy || pending !== null}
        aria-label={label}
        title={label}
        className={`hit relative grid h-[30px] w-[30px] cursor-pointer place-items-center rounded-lg border transition-colors duration-150 disabled:cursor-default ${
          shownHidden ? "border-warn/50 text-warn hover:bg-warn-soft" : "border-line-strong text-muted hover:bg-panel2 hover:text-ink"
        } ${pending !== null || busy ? "opacity-50" : ""}`}
      >
        {shownHidden ? <EyeOff /> : <Eye />}
      </button>
      <span aria-live="polite" className="sr-only">
        {pending !== null ? label : failed ? (en ? "Couldn't start the change. Try again." : "바꾸기를 시작하지 못했습니다. 다시 눌러 주세요.") : ""}
      </span>
    </span>
  );
}

/** Tabler eye / eye-off (선) */
function Eye() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" />
      <path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6" />
    </svg>
  );
}
function EyeOff() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.585 10.587a2 2 0 0 0 2.829 2.828" />
      <path d="M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87" />
      <path d="M3 3l18 18" />
    </svg>
  );
}
