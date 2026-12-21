/**
 * 폰 가로 넘침 검사 — 사이트맵의 모든 주소를 방문자 화면과 관리자 화면으로 열어, 페이지가 화면보다 넓은지 잰다.
 *
 * 관리자에게만 나오는 눈 아이콘의 누르는 영역이 화면 밖으로 3–6px 나가, 글을 내릴 때마다 화면이 좌우로
 * 흔들렸다 (12/22). qa-render.mjs는 로그인하지 않은 화면만 재서 찾지 못했다. 여기서는 로그인 응답을 흉내 내
 * 관리자 화면도 그린다 — 실제 계정·DB는 쓰지 않는다.
 *
 *   npm run build && npx next start -p 3210
 *   node .claude/skills/qa/scripts/check-overflow.mjs http://localhost:3210
 *
 * globals.css가 넘친 부분을 잘라 두므로(html·body overflow-x), 잴 때는 그 규칙을 끄고 원인을 찾는다.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3210";
const WIDTHS = [320, 359, 360, 384, 412];
const BROWSER = "/opt/pw-browsers/chromium";

const me = { name: "관리자", icon: "terminal", color: "#5BE3C0", isAdmin: true, mailReplies: true };
const at = "2026-12-22T00:00:00.000Z";
const guest = { name: "방문자 1", icon: "cat", color: "#F5B15C", admin: false };
const ADMIN = {
  "/api/notifications": {
    signedIn: true,
    admin: true,
    unread: 12,
    items: [{ createdAt: at, postId: "x", commentId: 1, post: "글 제목", who: guest, excerpt: "댓글" }],
  },
  "/api/me": { me },
  "/api/private": { projects: [], devlogs: [], shorts: [], hiddenChannelPosts: [], hiddenLabNotes: [], labPending: {}, channels: [], lab: [], run: null },
  "/api/comments": {
    enabled: true,
    me,
    comments: [
      { id: 1, parentId: null, body: `https://example.com/${"a".repeat(80)}`, createdAt: at, hidden: false, author: guest, mine: false },
      { id: 2, parentId: 1, body: "답글", createdAt: at, hidden: false, author: { ...me, admin: true }, mine: true },
    ],
  },
};

const xml = await (await fetch(`${base}/sitemap.xml`)).text();
const paths = [...new Set([...xml.matchAll(/<loc>([^<]+)/g)].map((m) => new URL(m[1]).pathname))];
if (paths.length < 10) {
  console.error(`사이트맵에서 주소를 ${paths.length}개만 찾았습니다`);
  process.exit(1);
}
const jobs = paths.flatMap((p) => [
  { path: p, admin: true },
  { path: `${p}?lang=en`, admin: true },
  { path: p, admin: false },
]);
const total = jobs.length;

/** 화면 오른쪽 끝을 넘는 요소 — 가상 요소로 넓힌 누르는 영역(.hit::after)까지 센다 */
function measure(width) {
  const over = document.documentElement.scrollWidth - width;
  if (over <= 0) return null;
  const who = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    let right = r.right;
    for (const pseudo of ["::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (s.content === "none" || s.position !== "absolute") continue;
      const w = parseFloat(s.width);
      const move = s.translate.split(" ")[0];
      right = Math.max(right, r.left + parseFloat(s.left) + (move.endsWith("%") ? (parseFloat(move) / 100) * w : 0) + w);
    }
    if (right <= width + 0.1) continue;
    let skip = false;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.position === "fixed" || (a !== el && s.overflowX !== "visible")) skip = true;
    }
    if (!skip) who.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30)}" 오른쪽 끝 ${right.toFixed(1)}`);
  }
  return { over, who: who.slice(-3) };
}

const browser = await chromium.launch(existsSync(BROWSER) ? { executablePath: BROWSER } : {});
const found = new Map();
let eyes = 0;
const worker = async () => {
  const contexts = {};
  for (const admin of [true, false]) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true });
    // 그림은 받지 않는다 — 자리는 크기 속성으로 잡혀 있고, 서버가 바깥 그림을 기다리다 시간이 넘었다
    await ctx.route((u) => !u.href.startsWith(base) || u.pathname === "/_next/image", (r) => r.abort());
    if (admin)
      for (const [p, body] of Object.entries(ADMIN))
        await ctx.route((u) => u.pathname === p, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(body) }));
    contexts[admin] = ctx;
  }
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const page = await contexts[job.admin].newPage();
    await page.goto(base + job.path, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.addStyleTag({ content: "html,body{overflow-x:visible!important}" });
    // 관리자 화면은 로그인 응답을 받은 뒤에 눈 아이콘이 붙는다
    if (job.admin && job.path.startsWith("/p/")) {
      await page.locator("h1").first().locator("xpath=..").locator("button[title]").first().waitFor({ timeout: 10000 });
      eyes++;
    } else await page.waitForTimeout(500);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(30);
      const m = await page.evaluate(measure, width);
      if (!m) continue;
      const key = `${width}px 화면에서 ${m.over}px 넘침: ${m.who.join(", ")}`;
      found.set(key, [...(found.get(key) ?? []), `${job.path}${job.admin ? " (관리자)" : ""}`]);
    }
    await page.close();
  }
};
await Promise.all(Array.from({ length: 4 }, worker));
await browser.close();

for (const [what, where] of found) console.log(`${what}\n    ${where.slice(0, 3).join(" ")}${where.length > 3 ? ` 외 ${where.length - 3}곳` : ""}`);
console.log(`화면 ${total}개를 ${WIDTHS.join(", ")}px에서 쟀습니다 (관리자 글 화면 ${eyes}개). 넘친 곳 ${found.size}가지`);
process.exit(found.size ? 1 : 0);
