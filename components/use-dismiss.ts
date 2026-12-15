"use client";

import { useEffect } from "react";

/**
 * 탭으로 연 말풍선을 닫는 길 — 바깥 누르기·스크롤·Esc (12/15). 잔디 칸 말풍선은 같은 칸을 다시 눌러야만
 * 닫혀서, 폰에서 다른 곳을 눌러도 말풍선이 그대로 떠 있었다. `inside`가 참인 곳을 누르면 닫지 않는다
 * (그 자리의 누르기는 말풍선을 바꾸는 쪽이 맡는다). 탭으로 여는 말풍선을 새로 만들면 이것을 쓴다
 */
export function useDismiss(open: boolean, close: () => void, inside?: (target: Element) => boolean) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t && inside?.(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close);
    };
  }, [open, close, inside]);
}
