import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// 검색엔진·AI 답변 엔진(GPTBot·OAI-SearchBot·ClaudeBot·PerplexityBot 등)을 모두 받는다 — 글이 인용되는 것이 목적이다.
// 관리자 화면과 관리자·로그인·자동 실행 API만 뺀다. 화면이 브라우저에서 받아 그리는 API
// (커밋 수·새 채널 게시물·댓글)는 막지 않는다 — 막으면 화면을 그려 읽는 검색엔진이 빈 칸을 본다
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/private/", "/api/private", "/api/admin", "/api/auth/", "/api/cron/", "/api/me", "/api/notifications", "/api/mail/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
