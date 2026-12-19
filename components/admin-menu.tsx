"use client";
/**
 * 머리글의 관리자 표시 — 관리자로 로그인했을 때만 종 옆에 선다.
 *
 * 관리자의 댓글 칸에는 이름 줄이 없어서(components/comments.tsx) 로그아웃할 자리가 없었다.
 * 로그인 버튼은 두지 않는다 — 방문자 화면에 관리자 입구를 보이지 않으려는 것이다.
 * 로그인했는지는 종과 같은 요청(/api/notifications의 admin)으로 안다 — 요청을 하나 더 하지 않는다.
 * 아이콘은 댓글의 관리자 아이콘과 같은 터미널·민트(lib/avatar.ts), 크기는 종과 같은 30px.
 */
import Link from "@/components/intent-link";
import { useEffect, useId, useRef, useState } from "react";
import { signOutAndReload } from "@/lib/sign-out";
import { ADMIN_AVATAR } from "@/lib/avatar";
import { AVATAR_PATHS } from "@/lib/avatar-icons";
import { cachedNotes, fetchNotes } from "./notify-bell";
import { useLang } from "./lang";

export function AdminMenu() {
  const { lang } = useLang();
  const en = lang === "en";
  const [admin, setAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    let live = true;
    setAdmin(cachedNotes()?.admin === true);
    void fetchNotes().then((d) => live && d && setAdmin(d.admin === true));
    return () => {
      live = false;
    };
  }, []);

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

  if (!admin) return null;
  const paths = AVATAR_PATHS[ADMIN_AVATAR.icon] ?? [];

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={en ? "Admin menu" : "관리자 메뉴"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        style={{ color: ADMIN_AVATAR.color }}
        className={`hit grid size-[30px] cursor-pointer place-items-center rounded-md border border-line transition-colors duration-150 ${open ? "bg-panel2" : "bg-panel hover:bg-panel2"}`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {paths.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </svg>
      </button>
      {open && (
        <div
          id={id}
          role="menu"
          aria-label={en ? "Admin" : "관리자"}
          className="absolute right-0 top-[calc(100%+8px)] z-40 flex min-w-[160px] flex-col rounded-md border border-line-strong bg-panel2 p-1 shadow-[0_8px_20px_rgba(5,8,12,.5)]"
        >
          <span className="px-3 pb-1.5 pt-2 text-xs text-muted">{en ? "Signed in as admin" : "관리자로 로그인함"}</span>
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
