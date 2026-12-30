/**
 * 새 페이지가 사이트맵·llms.txt에서 빠지지 않게 — app/ 아래 page.tsx를 모두 찾아, 아래 표에 없는 페이지가 있으면 멈춘다.
 * 표의 값은 그 페이지를 싣는 자리(사이트맵에 실을 주소 꼴) 또는 싣지 않는 이유다.
 * 실는다고 적은 페이지는 app/sitemap.ts에 그 주소 꼴이 실제로 있는지도 본다.
 * prebuild와 pre-commit(page.tsx를 더하거나 지울 때)이 부른다. 새 페이지를 만들면 여기 한 줄, 실을 거면 sitemap.ts에도 한 줄.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

type Rule = { sitemap: string } | { skip: string };

// 키: app/ 아래 경로 꼴. sitemap: app/sitemap.ts 안에 있어야 할 글자
const ROUTES: Record<string, Rule> = {
  "/": { sitemap: "{ url: SITE_URL," },
  "/about": { sitemap: "/about`" },
  "/about/rules": { sitemap: "/about/rules`" },
  "/about/privacy": { sitemap: "/about/privacy`" },
  "/projects": { sitemap: "/projects`" },
  "/projects/[slug]": { sitemap: "/projects/${" },
  "/projects/[slug]/[tab]": { sitemap: "projectTabs(" },
  "/channels": { sitemap: "/channels`" },
  "/channels/[slug]": { sitemap: "/channels/${" },
  "/channels/[slug]/[tab]": { sitemap: "channelTabs(" },
  "/lab": { sitemap: "/lab`" },
  "/lab/[slug]": { sitemap: "/lab/${t.slug}" },
  "/lab/[slug]/[tab]": { sitemap: "labTabs(" },
  "/lab/[slug]/r/[id]": { sitemap: "/r/${" },
  "/log": { sitemap: "/log`" },
  "/shorts": { sitemap: "/shorts`" },
  "/p/[id]": { sitemap: "postPath(d)" },
  "/log/[repo]/[date]": { skip: "옛 글 주소 — /p/<id>로 옮긴다" },
  "/offline": { skip: "연결이 끊겼을 때 앱이 띄우는 화면" },
  "/s/c/[slug]/[code]": { skip: "공유 미리보기 — 채널 게시물 팝업으로 옮긴다" },
  "/s/n/[topic]/[id]": { skip: "공유 미리보기 — 메모 팝업으로 옮긴다" },
  "/s/w/[slug]/[key]": { skip: "공유 미리보기 — 작업 기록 탭의 그 줄로 옮긴다" },
  "/s/en/[[...path]]": { skip: "영어 공유 미리보기 — 원래 주소로 옮긴다" },
  "/private": { skip: "관리자 전용" },
  "/private/stats": { skip: "관리자 전용" },
  "/private/automation": { skip: "관리자 전용" },
  "/private/p/[id]": { skip: "관리자 전용" },
  "/private/projects/[slug]": { skip: "관리자 전용" },
  "/private/channels/[slug]": { skip: "관리자 전용" },
  "/private/lab/[slug]": { skip: "관리자 전용" },
  "/private/lab/[slug]/r/[id]": { skip: "관리자 전용" },
};

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return pages(p);
    return name === "page.tsx" ? [p] : [];
  });
}

const route = (file: string) => {
  const parts = relative("app", file).split(sep).slice(0, -1).filter((s) => !/^\(.*\)$/.test(s));
  return "/" + parts.join("/");
};

const found = pages("app").map(route);
const sitemap = readFileSync("app/sitemap.ts", "utf8");
const problems: string[] = [];
for (const r of found) {
  const rule = ROUTES[r];
  if (!rule) problems.push(`${r} — scripts/check-seo-routes.ts 표에 없습니다. 사이트맵에 실을지, 싣지 않을 이유를 적어 주세요`);
  else if ("sitemap" in rule && !sitemap.includes(rule.sitemap)) problems.push(`${r} — app/sitemap.ts에 ${rule.sitemap} 가 없습니다`);
}
for (const r of Object.keys(ROUTES)) if (!found.includes(r)) problems.push(`${r} — 표에는 있는데 페이지가 없습니다. 표에서 지워 주세요`);

if (problems.length) {
  console.error("사이트맵 페이지 검사:\n" + problems.map((p) => "  " + p).join("\n"));
  process.exit(1);
}
console.log(`사이트맵 페이지 검사: 페이지 ${found.length}개 모두 표에 있습니다`);
