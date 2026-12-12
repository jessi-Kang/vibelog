"use client";

import { useEffect } from "react";

/**
 * 영상·그림을 손쉽게 저장하지 못하게 한다 — 오른쪽 클릭 메뉴("다른 이름으로 저장")와
 * 끌어다 놓기만 막는다. 화면 녹화나 개발자 도구까지 막을 수는 없으므로 그 이상은 하지
 * 않는다. 문서에 한 번 걸어 두어 새로 생기는 그림·영상 자리도 따로 손대지 않아도 된다.
 * 링크 안의 그림(글 목록 썸네일 등)은 막지 않는다 — 새 탭에서 열기 메뉴가 같이 사라진다.
 * 글자 선택과 복사는 그대로 둔다.
 */
export function MediaGuard() {
  useEffect(() => {
    const guard = (e: Event) => {
      const el = e.target;
      if (!(el instanceof Element)) return;
      if (!el.closest("img, video")) return;
      if (el.closest("a[href]")) return;
      e.preventDefault();
    };
    document.addEventListener("contextmenu", guard);
    document.addEventListener("dragstart", guard);
    return () => {
      document.removeEventListener("contextmenu", guard);
      document.removeEventListener("dragstart", guard);
    };
  }, []);
  return null;
}

/** 영상 재생기의 내려받기 메뉴를 감춘다 (Chrome·Edge의 ⋮ 메뉴). 모든 `<video>`에 펼쳐 쓴다. */
export const NO_DOWNLOAD = { controlsList: "nodownload" } as const;
