import { projectName } from "@/lib/project-name";
import { getDevlogs } from "@/lib/content";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { postPath } from "@/lib/post-id";
import { publishedTime } from "@/lib/structured-data";

// 빌드 시점에 정적 생성 — 글은 파이프라인 커밋 → 재배포로만 늘어난다
export const dynamic = "force-static";

// XML 1.0이 허용하지 않는 제어문자는 지운다 — 모델이 쓴 제목·요약에 하나만 섞여도
// 피드 전체가 "잘못된 XML"로 읽기 거부된다 (레드팀 점검 10/10)
const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function GET() {
  // 최근 30편이면 리더 구독에 충분하고 파일이 비대해지지 않는다
  const items = getDevlogs()
    .slice(0, 30)
    .map((d) => {
      const url = `${SITE_URL}${postPath(d)}`;
      // 처음 발행 시각 — 없으면 새벽 4시 KST 실행 근사 (lib/structured-data.ts)
      const pubDate = new Date(publishedTime(d)).toUTCString();
      const desc = d.summary ?? d.title;
      return `    <item>
      <title>${esc(`${projectName(d.repo)} — ${d.title}`)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${esc(desc)}</description>
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(SITE_NAME)}</title>
    <link>${SITE_URL}</link>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${esc(SITE_DESCRIPTION)}</description>
    <language>ko</language>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
