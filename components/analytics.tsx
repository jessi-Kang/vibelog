"use client";

import { Analytics } from "@vercel/analytics/next";

// 관리자만 여는 /private 화면은 방문 통계에서 뺀다 — 12/7–12/14 조회 508회 중 43회가
// 그 화면이라 방문자 수를 부풀렸다. beforeSend는 함수라 서버 컴포넌트인 layout에서 넘길 수 없어 따로 둔다.
export function SiteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        const path = new URL(event.url).pathname;
        return path === "/private" || path.startsWith("/private/") ? null : event;
      }}
    />
  );
}
