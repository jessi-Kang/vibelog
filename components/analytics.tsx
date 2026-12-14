"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

// 방문 통계는 Cloudflare Web Analytics(무료)로 센다 — 쿠키를 쓰지 않는다.
// 12/14까지 쓰던 Vercel Web Analytics는 이 계정 요금제에서 조회 1천 건마다 돈이 나가 뺐다.
// 사이트 토큰은 공개돼도 되는 설정값이라 NEXT_PUBLIC_으로 둔다. 없으면 아무것도 그리지 않는다.
const TOKEN = process.env.NEXT_PUBLIC_CF_BEACON_TOKEN;

// 관리자만 여는 /private 화면은 통계에서 뺀다 — 12/7–12/14 조회 508회 중 43회가 그 화면이었다.
// 그 화면에서 처음 열면 스크립트를 싣지 않는다. 공개 화면에서 들어온 뒤 화면 안에서 /private으로
// 옮겨 가면 이미 실린 스크립트가 세는데, Cloudflare 스크립트에는 보내기 전에 거르는 자리가 없다.
export function SiteAnalytics() {
  const path = usePathname() ?? "";
  if (!TOKEN || path === "/private" || path.startsWith("/private/")) return null;
  return (
    <Script
      src="https://static.cloudflareinsights.com/beacon.min.js"
      strategy="afterInteractive"
      data-cf-beacon={JSON.stringify({ token: TOKEN, spa: true })}
    />
  );
}
