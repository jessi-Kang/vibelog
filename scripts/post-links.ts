/**
 * post-links.ts — 글에서 다른 글을 언급하면 그 글로 링크를 단다 (12/31).
 *
 * 표시와 화면에 그리는 방식은 lib/post-links.ts에 있다. 여기에는 글 모델과 세션이 따르는 규칙, 링크할 수 있는
 * 글 목록, 빠지거나 잘못 단 링크를 찾는 검사를 둔다. 밤 실행은 걸린 것을 실행 기록에 남기고 글은 그대로 내며
 * (링크 때문에 Opus로 다시 쓰지 않는다), 세션의 post와 pre-commit은 막는다.
 *
 *   npx tsx scripts/post-links.ts            # 지난 글 전체
 *   npx tsx scripts/post-links.ts <파일…>    # pre-commit이 올린 글만
 *   npx tsx scripts/post-links.ts list       # 링크할 수 있는 글
 *   npx tsx scripts/post-links.ts --test
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { getDevlogs, isPublicPost } from "../lib/content";
import { POST_LINK_RE, resolvePostLinks, stripPostLinks } from "../lib/post-links";
import { HIGHLIGHT_RE } from "../lib/term-marker";

export const POST_LINK_RULE = `## 다른 글을 언급할 때
본문에서 이 사이트의 다른 글을 언급하면 그 글을 가리키는 말에 [말](post:레포/날짜)로 링크를 답니다.
- 레포/날짜는 재료의 "링크할 수 있는 글" 목록에 있는 것만 그대로 옮깁니다. 목록에 없거나 어느 글인지 확실하지 않으면 링크 없이 씁니다.
- "12/24 글", "어제 글", "첫 채널로그"처럼 글을 직접 가리킨 말에 답니다. "지난번에 만든 인트로"처럼 앞서 한 일을 말할 때는
  목록의 한 글이 그 일을 다뤘을 때만 답니다. 링크를 달려고 언급을 새로 만들지 않습니다.
- 같은 섹션에서 같은 글을 여러 번 말하면 처음 한 번만 답니다. 영어(en)도 같은 자리에 답니다.
- 제목, 요약, 소제목에는 달지 않습니다. 형광펜(==구절==) 안이나 용어 표시([[용어|설명]]) 안에도 넣지 않습니다.
  ○ "더스크게이트의 [12/24 글](post:duskgate/2026-12-24)은 커밋이 472개였는데"
  ○ "The [12/24 post](post:duskgate/2026-12-24) about Duskgate had 472 commits"`;

/** 공개된 글만 최근 것부터 — 숨긴 글의 제목은 모델에 넘기지 않는다 */
export function linkablePosts(date: string, max = 60): string[] {
  return getDevlogs()
    .filter((d) => d.date <= date && isPublicPost(d.repo, d.date))
    .slice(0, max)
    .map((d) => `- ${d.repo}/${d.date} ${d.title}`);
}

/** 글 재료에 붙이는 목록. 쓰고 있는 글 자신은 뺀다 */
export function linkBlock(date: string, repo: string): string {
  const posts = linkablePosts(date).filter((l) => !l.startsWith(`- ${repo}/${date} `));
  return posts.length ? ["## 링크할 수 있는 글 (본문에서 언급할 때만. 레포/날짜 제목)", ...posts].join("\n") : "";
}

const KINDS = ["devlog", "channel", "lab"];
const exists = (key: string) => KINDS.some((k) => fs.existsSync(path.join("content", k, `${key}.md`)));

/** 그 날짜(월/일)의 글이 하나라도 있나 — 내린 글을 말한 문장은 걸지 않으려고 본다 */
function anyPostOn(md: string): boolean {
  const [m, d] = md.split("/").map((n) => n.padStart(2, "0"));
  return KINDS.some((k) => {
    const dir = path.join("content", k);
    return fs.existsSync(dir) && fs.readdirSync(dir).some((r) => fs.existsSync(path.join(dir, r)) && fs.readdirSync(path.join(dir, r)).some((f) => f.endsWith(`-${m}-${d}.md`)));
  });
}

const targets = (s: string) => [...s.matchAll(POST_LINK_RE)].map((m) => m[2]);

/** 날짜로 글을 가리킨 말 — "12/25에 등록한 더스크게이트 글". 영어판은 한국어와 링크가 같은지로 본다 (영어 post는 채널 게시물도 뜻한다) */
const MENTION =
  /(\d{1,2}\/\d{1,2})(?:에 (?:등록한|올린|발행한|쓴))?(?: ?['"‘“]?[가-힣A-Za-z]+['"’”]?){0,3}? ?(?:글|데브로그|채널로그|랩로그)(?![가-힣]*(?:자|씨))/g;

export function postLinkProblems(self: string, ko: string, en = "", has: { post: (key: string) => boolean; day: (md: string) => boolean } = { post: exists, day: anyPostOn }): string[] {
  const out: string[] = [];
  for (const [name, text] of [["한국어", ko], ["영어판", en]] as const) {
    for (const key of new Set(targets(text))) {
      if (key === self) out.push(`${name}: 자기 글로 가는 링크입니다 (${key})`);
      else if (!has.post(key)) out.push(`${name}: 없는 글로 가는 링크입니다 (${key})`);
    }
    if (/\]\(post:/.test(text.replace(new RegExp(POST_LINK_RE.source, "g"), ""))) out.push(`${name}: 링크 꼴이 [말](post:레포/날짜)가 아닙니다`);
    for (const h of text.matchAll(new RegExp(HIGHLIGHT_RE.source, "g"))) if (h[2].includes("](post:")) out.push(`${name}: 형광펜 안에 링크가 있어 형광펜이 그려지지 않습니다 — ${stripPostLinks(h[2]).slice(0, 40)}`);
    for (const line of text.split("\n")) if (/^#{2,3} /.test(line) && line.includes("](post:")) out.push(`${name}: 소제목에 링크가 있습니다 — ${stripPostLinks(line)}`);
  }
  // 섹션과 이야기마다, 링크를 단 날짜가 아닌데 날짜로 글을 가리킨 말
  for (const part of ko.split(/^(?=#{2,3} )/m)) {
    const linked = new Set(targets(part).map((k) => k.slice(-5)));
    for (const m of stripPostLinks(part).matchAll(MENTION)) {
      const day = m[1].split("/").map((n) => n.padStart(2, "0")).join("-");
      if (!linked.has(day) && has.day(m[1])) out.push(`다른 글을 말하는데 링크가 없습니다 — "${m[0]}"`);
    }
  }
  if (en) {
    const a = targets(ko).sort().join(", ");
    const b = targets(en).sort().join(", ");
    if (a !== b) out.push(`한국어와 영어판의 링크가 다릅니다 — ${a || "없음"} / ${b || "없음"}`);
  }
  return out;
}

/** 글 파일 하나를 검사한다 — 밤 실행의 실행 기록과 아래 명령이 같이 쓴다 */
export function fileLinkProblems(file: string): string[] {
  const [ko, en] = matter(fs.readFileSync(file, "utf8")).content.split("<!-- en -->");
  const self = file.split(path.sep).slice(-2).join("/").replace(/\.md$/, "");
  return postLinkProblems(self, ko, en);
}

function test(): void {
  const has = { post: (k: string) => k === "duskgate/2026-12-24", day: (d: string) => d === "12/24" };
  const L = "(post:duskgate/2026-12-24)";
  const cases: [string, string, string, number][] = [
    ["링크를 단 글", `## 왜\n더스크게이트 [12/24 글]${L}은 ==길었습니다==. 12/24 글을 고쳤어요.`, `## Why\nThe [12/24 post]${L} was long.`, 0],
    ["링크가 빠진 글", "12/24에 등록한 '더스크게이트' 글은", "", 1],
    ["영어판에 빠진 링크", `[12/24 글]${L}은`, "The Duskgate one was", 1],
    ["형광펜 안의 링크", `==[12/24 글]${L}을 고쳤습니다==`, "", 1],
    ["소제목의 링크", `### [12/24 글]${L}\n본문`, "", 1],
    ["없는 글", "[글](post:duskgate/2026-01-01)", "", 1],
    ["자기 글", "[글](post:x/2026-12-31)", "", 1],
    ["글이 없는 날", "9/23 글은 지웠습니다", "", 0],
    ["글이 아닌 것", "12/24 릴스는 길었습니다. 12/24에 올린 영상 2개", "", 0],
  ];
  let bad = 0;
  for (const [name, ko, en, n] of cases) {
    const got = postLinkProblems("x/2026-12-31", ko, en, { ...has, post: (k) => has.post(k) || k.startsWith("x/") });
    if (got.length !== n) {
      bad++;
      console.error(`✗ ${name}: ${n}건이어야 하는데 ${got.length}건\n  ${got.join("\n  ")}`);
    }
  }
  // 숨긴 글은 글자만 남고, 못 거는 자리에서는 두 꼴이 모두 지워진다
  const md = `[12/24 글]${L}과`;
  if (resolvePostLinks(md, () => undefined) !== "12/24 글과" || stripPostLinks(resolvePostLinks(md, () => "/p/abc1234")) !== "12/24 글과" || stripPostLinks(md) !== "12/24 글과") {
    bad++;
    console.error("✗ 링크를 글자로 되돌리기");
  }
  console.log(bad ? `${bad}건 실패` : `글 링크 검사기 ${cases.length + 1}건 통과`);
  if (bad) process.exit(1);
}

if (process.argv[1] && /post-links\.ts$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  if (args[0] === "--test") test();
  else if (args[0] === "list") console.log(linkablePosts("9999", 999).join("\n"));
  else {
    const files = args.length ? args : KINDS.flatMap((k) => fs.readdirSync(path.join("content", k)).flatMap((r) => fs.readdirSync(path.join("content", k, r)).filter((f) => f.endsWith(".md")).map((f) => path.join("content", k, r, f))));
    let bad = 0;
    for (const f of files) {
      for (const p of fileLinkProblems(f)) {
        bad++;
        console.error(`${f}: ${p}`);
      }
    }
    if (bad) {
      console.error("\n링크할 수 있는 글: npx tsx scripts/post-links.ts list");
      process.exit(1);
    }
  }
}
