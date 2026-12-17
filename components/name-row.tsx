"use client";

import { useLayoutEffect, useRef, useState } from "react";

/* 소개 카드 이름 줄 — 이름, 버튼 묶음(data-name-buttons), 오른쪽 위에 고정한 아이콘.
   이름 옆에 버튼 자리가 모자라면 버튼 묶음만 다음 줄로 넘어가는데, 넘어간 줄에서는
   아이콘 칸만큼 비워 둘 까닭이 없어 카드 오른쪽 끝에 붙인다. 넘어갔는지는 CSS로
   알 수 없어 버튼 묶음이 이름보다 아래에 놓였는지를 재서 data-wrapped로 알린다 */
export function NameRow({ className, children }: { className: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [wrapped, setWrapped] = useState(false);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const check = () => {
      const name = row.querySelector("h1");
      const buttons = row.querySelector<HTMLElement>("[data-name-buttons]");
      if (!name || !buttons) return;
      setWrapped(buttons.offsetTop >= name.offsetTop + name.offsetHeight - 1);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(row);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} data-wrapped={wrapped || undefined} className={`group ${className}`}>
      {children}
    </div>
  );
}
