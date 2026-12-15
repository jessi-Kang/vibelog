"use client";

import { useEffect, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])';

/**
 * 팝업 안에서 Tab이 팝업 밖으로 나가지 않게 돌리고, 닫히면 연 자리로 초점을 돌려준다 (12/15).
 * 쇼츠·게시물·메모 팝업에서 Tab을 몇 번 누르면 초점이 팝업 뒤에 가려진 페이지로 넘어가 어디에 있는지 보이지 않았고,
 * 닫은 뒤에는 처음 누른 카드가 아니라 다른 링크에 초점이 남았다.
 * 팝업 안에 팝업이 또 열리면(메모 → 캡처 크게 보기) 초점이 든 가장 안쪽 팝업만 돈다.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, restore = true) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      const box = ref.current;
      if (e.key !== "Tab" || !box) return;
      const active = document.activeElement as HTMLElement | null;
      const inner = active?.closest('[aria-modal="true"]');
      if (inner && inner !== box) return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]'),
      );
      if (items.length === 0) {
        e.preventDefault();
        box.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const inside = active != null && box.contains(active);
      if (e.shiftKey && (!inside || active === first || active === box)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (restore && opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [ref, restore]);
}
