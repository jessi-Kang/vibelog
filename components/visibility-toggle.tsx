"use client";
/**
 * 관리자에게만 보이는 숨김·공개 줄 — 글·프로젝트·채널 페이지 위에 놓인다 (lib/visibility.ts).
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

  // 상태는 짧게 — 사이드 카드(340px)·320 화면에서도 버튼과 한 줄에 들게. 무엇의 상태인지는 aria-label이 말한다
  const what = LABEL[kind][en ? "en" : "ko"];
  const now = en ? (hidden ? "Hidden from visitors" : "Visible to visitors") : hidden ? "방문자에게 숨김" : "방문자에게 보임";
  const waiting = en
    ? `Changing to ${pending ? "hidden" : "public"}. It shows up once the deploy finishes, in a few minutes.`
    : `${pending ? "숨김으로" : "공개로"} 바꾸는 중입니다. 배포가 끝나면 몇 분 뒤 반영됩니다.`;

  return (
    <div
      role="group"
      aria-label={en ? `${what}: visibility` : `${what} 공개 설정`}
      className={`flex flex-col gap-2 rounded-lg border border-line py-2 pl-3 pr-2 ${className}`}
    >
      <div className="flex min-h-[30px] items-center gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2 font-sans text-sm text-muted">
          <span className="inline-flex flex-none items-center rounded-xs border border-line-strong px-1.5 py-px text-2xs font-medium leading-normal">
            {en ? "admin" : "관리자"}
          </span>
          <span className="min-w-0">{now}</span>
        </span>
        {pending === null && (
          <button
            type="button"
            onClick={toggle}
            disabled={busy}
            className="hit relative inline-flex min-h-[30px] flex-none cursor-pointer items-center rounded-lg border border-line-strong px-3 font-sans text-sm font-bold text-ink transition-colors duration-150 hover:bg-panel2 disabled:cursor-default disabled:opacity-50"
          >
            {target ? (en ? "Hide" : "숨기기") : en ? "Make public" : "공개하기"}
          </button>
        )}
      </div>
      <p aria-live="polite" className="m-0 font-sans text-sm leading-normal text-ink-soft empty:hidden">
        {pending !== null ? waiting : ""}
      </p>
      {failed && (
        <p role="alert" className="m-0 rounded-lg bg-warn-soft px-3 py-2 font-sans text-sm leading-normal text-ink-soft">
          {en ? "Couldn't start the change. Try again in a moment." : "바꾸기를 시작하지 못했습니다. 잠시 뒤 다시 눌러 주세요."}
        </p>
      )}
    </div>
  );
}
