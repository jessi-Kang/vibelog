"use client";
/**
 * 헤더의 관리자 표시 — 관리자로 로그인했을 때만 종 옆에 선다.
 *
 * 관리자의 댓글 칸에는 이름 줄이 없어서(components/comments.tsx) 로그아웃할 자리가 없었다.
 * 로그인 버튼은 두지 않는다 — 방문자 화면에 관리자 입구를 보이지 않으려는 것이다.
 * 로그인했는지는 종과 같은 요청(/api/notifications의 admin)으로 안다 — 요청을 하나 더 하지 않는다.
 * 아이콘은 댓글의 관리자 아이콘과 같은 터미널·민트(lib/avatar.ts), 크기는 종과 같은 30px.
 * 댓글 알림도 이 메뉴 안에 둔다 (12/19) — 관리자 화면에서 종과 관리자 버튼이 따로 서 있었다.
 * 읽지 않은 알림이 있으면 버튼에 종과 같은 숫자 뱃지를 달고, "알림"을 누르면 같은 목록 칸이 버튼 아래에 뜬다.
 */
import Link from "@/components/intent-link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { signOutAndReload } from "@/lib/sign-out";
import { ADMIN_AVATAR } from "@/lib/avatar";
import { AVATAR_PATHS } from "@/lib/avatar-icons";
import { NotesPanel, useNotes } from "./notify-bell";
import { useLang } from "./lang";

export function AdminMenu() {
  const { lang } = useLang();
  const en = lang === "en";
  const { data, load } = useNotes();
  const admin = data?.admin === true;
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const closeNotes = useCallback(() => setNotes(false), []);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  if (!admin || !data) return null;
  const paths = AVATAR_PATHS[ADMIN_AVATAR.icon] ?? [];
  const n = data.unread;
  const badge = n > 9 ? "9+" : String(n);

  return (
    <div ref={box} className="relative">
      <button
        ref={btn}
        type="button"
        aria-label={n ? (en ? `Admin menu, ${n} unread notifications` : `관리자 메뉴, 알림 ${n}개`) : en ? "Admin menu" : "관리자 메뉴"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setNotes(false);
          setOpen(!open);
        }}
        style={{ color: ADMIN_AVATAR.color }}
        className={`hit relative grid size-[30px] cursor-pointer place-items-center rounded-md border border-line transition-colors duration-150 ${open || notes ? "bg-panel2" : "bg-panel hover:bg-panel2"}`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {paths.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </svg>
        {n > 0 && (
          <span aria-hidden className="absolute -right-[5px] -top-[5px] grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 font-mono text-[10px] font-bold leading-none text-accent-ink">
            {badge}
          </span>
        )}
      </button>
      {notes && <NotesPanel data={data} anchor={btn} box={box} onClose={closeNotes} load={load} />}
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={en ? "Admin" : "관리자"}
          className="absolute right-0 top-[calc(100%+8px)] z-40 flex min-w-[160px] flex-col rounded-md border border-line-strong bg-panel2 p-1 shadow-[0_8px_20px_rgba(5,8,12,.5)]"
        >
          <span className="px-3 pb-1.5 pt-2 text-xs text-muted">{en ? "Signed in as admin" : "관리자로 로그인함"}</span>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setNotes(true);
            }}
            className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 whitespace-nowrap rounded-sm px-3 text-left text-sm text-ink-soft transition-colors duration-150 hover:bg-line hover:text-ink focus-visible:bg-line"
          >
            {en ? "Notifications" : "알림"}
            {n > 0 && <span className="font-mono text-xs font-bold tabular-nums text-accent">{badge}</span>}
          </button>
          {/* 숨긴 것을 한곳에서 (app/private/page.tsx, 12/15) */}
          <Link
            href="/private"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-sm px-3 text-left text-sm text-ink-soft transition-colors duration-150 hover:bg-line hover:text-ink focus-visible:bg-line"
          >
            {en ? "Hidden items" : "숨긴 것"}
          </Link>
          {/* 방문 행동 기록을 그래프로 (app/private/stats, 12/19) */}
          <Link
            href="/private/stats"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-sm px-3 text-left text-sm text-ink-soft transition-colors duration-150 hover:bg-line hover:text-ink focus-visible:bg-line"
          >
            {en ? "Visit stats" : "방문 기록"}
          </Link>
          {/* 자동화가 어느 단계까지 갔는지 흐름도로 (app/private/automation, 12/30) */}
          <Link
            href="/private/automation"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-sm px-3 text-left text-sm text-ink-soft transition-colors duration-150 hover:bg-line hover:text-ink focus-visible:bg-line"
          >
            {en ? "Automation" : "자동화"}
          </Link>
          <button
            type="button"
            role="menuitem"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void signOutAndReload();
            }}
            className="flex min-h-[44px] cursor-pointer items-center whitespace-nowrap rounded-sm px-3 text-left text-sm text-ink-soft transition-colors duration-150 hover:bg-line hover:text-ink focus-visible:bg-line disabled:cursor-default disabled:text-muted"
          >
            {leaving ? (en ? "Signing out" : "로그아웃하는 중") : en ? "Sign out" : "로그아웃"}
          </button>
        </div>
      )}
    </div>
  );
}
