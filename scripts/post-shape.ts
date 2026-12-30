/**
 * post-shape.ts — 글 한 편의 제목·소제목이 최근 글들과 같은 꼴인지 본다 (12/17). 모델을 부르지 않는다.
 *
 * 표현 검사(korean-style.ts)는 문장 하나를 단어 목록과 비교한다. 그래서 12/10–12/16 제목 7편이
 * "~를 달았습니다"·"~를 열었습니다"처럼 같은 꼴로 나가도, 단어 하나만 보면 틀린 데가 없어 걸리지 않았다.
 * 읽기 검사도 글 한 편만 읽는다. 이 검사는 발행 전에 새 글의 제목·소제목을 앞선 글들과 나란히 놓고 본다:
 *
 *  - 제목이 TITLE_RULE(scripts/generate.ts)에서 막은 꼴인가 — 부품을 "달았다·붙였다", 만든 것을 "열었다"
 *  - 제목의 끝맺음(마지막 단어)이나 틀("~게 했습니다", "~던 것을 고쳤습니다")이 최근 제목 8편 중 2편 이상과 같은가
 *    — 방문자는 홈에서 모든 프로젝트·채널·실험실의 글을 한 줄로 보므로 갈래를 가리지 않는다
 *  - 한 글의 소제목 셋 이상이 같은 단어로 끝나는가
 *  - 소제목과 아래 본문이 같은 말을 두 번 하는가 (12/30, 파일을 검사할 때만. 밤 실행은 글을 숨기지 않고 다시 쓰기에서 고친다)
 *
 * 밤 실행은 걸린 글을 표현 검사와 같이 숨긴 채 쓰고(scripts/style-hold.ts), 세션이 올리는 랩로그·리서치와
 * 손으로 새로 올리는 content/ 글(pre-commit)은 거절한다. 글을 쓰기 전에는 많이 쓴 끝맺음을 지시문에 넣는다.
 *
 *   npx tsx scripts/post-shape.ts <글.md>…     # 그 글들을 검사 (앞선 글과 비교한다)
 *   npx tsx scripts/post-shape.ts --history    # 지난 글 전체에 돌려 본다 (기준을 고칠 때)
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { headingProblems } from "./flavor-rule";
import type { StyleHit } from "./korean-style";

const CONTENT = path.join(process.cwd(), "content");
/** 비교하는 최근 제목 수와, 같은 꼴이 이만큼 있으면 걸린다 (새 글까지 치면 9편 중 3편) */
export const RECENT_TITLES = 8;
export const SAME_LIMIT = 2;

export interface PostEntry {
  file: string;
  date: string;
  /** 같은 날짜 안의 순서 — publishedAt, 없으면 빈 문자열 */
  at: string;
  title: string;
  /** 영어 제목 — 영어 화면 목록에서 같은 꼴이 이어지는지 본다 (12/17) */
  titleEn?: string;
  headings: string[];
}

/** 제목·소제목 틀 — 끝맺음 단어만으로는 갈리지 않는 문장 모양 */
const FRAMES: { id: string; re: RegExp; name: string }[] = [
  { id: "게-했다", re: /게\s+(했|만들었|바꿨|고쳤)습니다$/, name: "~게 했습니다" },
  { id: "던-것을", re: /던\s+(것|일)을\s+\S+습니다$/, name: "~던 것을 ~했습니다" },
  { id: "기-시작", re: /기\s+시작했습니다$/, name: "~기 시작했습니다" },
  { id: "수-있게", re: /수\s+있게\s+\S+습니다$/, name: "~할 수 있게 ~했습니다" },
];

/**
 * 영어 제목 틀 (12/17) — 영어판은 한국어 제목을 옮기면서 "~ now ~"(한국어 "이제"), "I started/stopped ~"가
 * 81편 중 20편 넘게 되풀이됐다. 첫머리 단어(I는 둘째 단어까지)도 같이 본다.
 */
const EN_FRAMES: { id: string; re: RegExp; name: string }[] = [
  { id: "en-now", re: /\bnow\b/i, name: "~ now ~" },
  { id: "en-no-longer", re: /\bno longer\b/i, name: "~ no longer ~" },
];

export function enOpener(t: string): string {
  const w = clean(t).toLowerCase().split(/\s+/);
  return w[0] === "i" ? w.slice(0, 2).join(" ") : (w[0] ?? "");
}

/** TITLE_RULE에서 막은 꼴 — 한 편만 봐도 걸린다 */
const TITLE_BANNED: { id: string; re: RegExp; why: string }[] = [
  {
    id: "제목-부품-달다",
    re: /(달았|붙였|달아 뒀|붙여 뒀)습니다$/,
    why: "제목이 부품을 단 일을 말합니다 — 읽는 사람이 이제 무엇을 할 수 있는지로 씁니다 (돋보기를 달았습니다 → 검색할 수 있습니다)",
  },
  {
    id: "제목-열다",
    re: /(화면|메뉴|페이지|탭|칸|채널|실험실|게시판)\S*\s+(을|를)?\s*열었습니다$|(화면|메뉴|페이지|탭|칸|채널|실험실)(을|를)\s+열었습니다$/,
    why: "만든 것을 「열었다」고 빗댔습니다 — 「만들었습니다」로 씁니다",
  },
];

const clean = (t: string) =>
  t
    .replace(/\[\[([^|\]]+)\|[^\]]*\]\]/g, "$1")
    .replace(/==|!!|[*_`]/g, "")
    .replace(/[.!?。]+$/, "")
    .trim();

/** 마지막 단어 — "올렸습니다", "고쳤습니다" */
export function lastWord(t: string): string {
  return clean(t).split(/\s+/).at(-1) ?? "";
}

export function frameOf(t: string): string | undefined {
  const c = clean(t);
  return FRAMES.find((f) => f.re.test(c))?.id;
}

function hit(id: string, match: string, sentence: string, why: string): StyleHit {
  return { rule: { id, re: /$^/, level: "strong", why }, match, sentence, line: 0 };
}

/** 마크다운 본문의 소제목 — 한국어판만 */
export function headingsOf(body: string): string[] {
  const ko = body.split(/<!--\s*en\s*-->/)[0];
  return [...ko.matchAll(/^##\s+(.+)$/gm)]
    .map((m) => m[1])
    // "뭘 했나 | 소제목"이면 화면에 나가는 뒤쪽만, 리서치처럼 바로 쓴 소제목은 그대로
    .map((h) => (h.includes(" | ") ? h.slice(h.indexOf(" | ") + 3) : h))
    .map((h) => h.trim())
    .filter(Boolean);
}

export function readPost(file: string): PostEntry | undefined {
  const m = /(\d{4}-\d{2}-\d{2})\.md$/.exec(file);
  if (!m) return undefined;
  try {
    const { data, content } = matter(fs.readFileSync(file, "utf8"));
    if (data.intro === true) return undefined;
    const title = String(data.title ?? "").trim();
    if (!title) return undefined;
    const titleEn = String(data.titleEn ?? "").trim() || undefined;
    return { file, date: m[1], at: String(data.publishedAt ?? ""), title, titleEn, headings: headingsOf(content) };
  } catch {
    return undefined;
  }
}

/** 레포에 있는 데브로그·채널로그·랩로그 전부 — 늦은 것부터 */
export function allPosts(): PostEntry[] {
  const out: PostEntry[] = [];
  for (const kind of ["devlog", "channel", "lab"]) {
    const root = path.join(CONTENT, kind);
    if (!fs.existsSync(root)) continue;
    for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      for (const f of fs.readdirSync(path.join(root, dir.name))) {
        const p = readPost(path.join(root, dir.name, f));
        if (p) out.push(p);
      }
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}

/** 이 글보다 앞선 제목 n편 (같은 파일은 뺀다). 같은 날짜는 publishedAt이 앞선 것만, 없으면 같은 날짜 글도 넣는다 */
export function titlesBefore(date: string, opts: { file?: string; at?: string; n?: number; en?: boolean } = {}): string[] {
  const self = opts.file ? path.resolve(opts.file) : "";
  return allPosts()
    .filter((p) => path.resolve(p.file) !== self)
    .filter((p) => p.date < date || (p.date === date && (!opts.at || !p.at || p.at < opts.at)))
    .filter((p) => !opts.en || p.titleEn)
    .slice(0, opts.n ?? RECENT_TITLES)
    .map((p) => (opts.en ? p.titleEn! : p.title));
}

/** 영어 제목 검사 — 최근 영어 제목 8편 중 2편 이상과 같은 틀·첫머리면 걸린다 */
export function enTitleHits(titleEn: string | undefined, recentEn: string[]): StyleHit[] {
  if (!titleEn) return [];
  const out: StyleHit[] = [];
  for (const f of EN_FRAMES) {
    if (!f.re.test(titleEn)) continue;
    const same = recentEn.filter((t) => f.re.test(t));
    if (same.length >= SAME_LIMIT)
      out.push(hit("영어제목-같은-틀", f.name, titleEn, `최근 영어 제목 ${recentEn.length}편 중 ${same.length}편이 같은 틀 「${f.name}」입니다(${same.map((t) => `「${t}」`).join(", ")}) — 다른 문장 모양으로 씁니다`));
  }
  const op = enOpener(titleEn);
  const sameOp = recentEn.filter((t) => enOpener(t) === op);
  if (op && sameOp.length >= SAME_LIMIT)
    out.push(hit("영어제목-같은-첫머리", op, titleEn, `최근 영어 제목 ${recentEn.length}편 중 ${sameOp.length}편이 「${op}」로 시작했습니다(${sameOp.map((t) => `「${t}」`).join(", ")}) — 다른 단어로 시작합니다`));
  return out;
}

/** 제목·소제목 검사. recent는 앞선 제목들(늦은 것부터) */
export function postShapeHits(post: { title: string; titleEn?: string; headings?: string[] }, recent: string[], recentEn: string[] = []): StyleHit[] {
  const out: StyleHit[] = [...enTitleHits(post.titleEn, recentEn)];
  const title = clean(post.title);
  for (const b of TITLE_BANNED) if (b.re.test(title)) out.push(hit(b.id, lastWord(title), post.title, b.why));

  const end = lastWord(title);
  const sameEnd = recent.filter((t) => lastWord(t) === end);
  const frame = frameOf(title);
  const sameFrame = frame ? recent.filter((t) => frameOf(t) === frame) : [];
  // 틀이 같으면 틀만 말한다 — "~게 했습니다"는 끝맺음 「했습니다」도 같이 걸려 두 번 나왔다
  if (end && sameEnd.length >= SAME_LIMIT && sameFrame.length < SAME_LIMIT)
    out.push(
      hit(
        "제목-같은-끝맺음",
        end,
        post.title,
        `최근 제목 ${recent.length}편 중 ${sameEnd.length}편이 「${end}」로 끝났습니다(${sameEnd.map((t) => `「${t}」`).join(", ")}) — 다른 동사나 다른 문장 모양으로 씁니다`,
      ),
    );
  if (frame) {
    if (sameFrame.length >= SAME_LIMIT)
      out.push(
        hit(
          "제목-같은-틀",
          FRAMES.find((f) => f.id === frame)!.name,
          post.title,
          `최근 제목 ${recent.length}편 중 ${sameFrame.length}편이 같은 틀 「${FRAMES.find((f) => f.id === frame)!.name}」입니다(${sameFrame.map((t) => `「${t}」`).join(", ")}) — 읽는 사람이 무엇을 할 수 있는지, 무엇이 달라졌는지를 다른 문장 모양으로 씁니다`,
        ),
      );
  }

  const heads = post.headings ?? [];
  const byEnd = new Map<string, string[]>();
  for (const h of heads) {
    const w = lastWord(h);
    if (w) byEnd.set(w, [...(byEnd.get(w) ?? []), h]);
  }
  for (const [w, hs] of byEnd)
    if (hs.length >= 3)
      out.push(hit("소제목-같은-끝맺음", w, hs.join(" / "), `소제목 ${hs.length}개가 모두 「${w}」로 끝납니다 — 섹션마다 다른 문장 모양으로 씁니다`));
  return out;
}

/** 파일 하나 검사 — 앞선 글과 비교한다 */
export function fileShapeHits(file: string): StyleHit[] {
  const p = readPost(file);
  if (!p) return [];
  const ko = matter(fs.readFileSync(file, "utf8")).content.split("<!-- en -->")[0];
  const echoes = headingProblems(ko).map(
    (h): StyleHit => ({ rule: { id: "소제목", re: /./, level: "strong", why: h.why }, match: h.sentence, sentence: "", line: 1 }),
  );
  return [...postShapeHits(p, titlesBefore(p.date, { file, at: p.at }), titlesBefore(p.date, { file, at: p.at, en: true })), ...echoes];
}

/** 글 지시문에 넣는 줄 — 최근 제목에서 많이 쓴 끝맺음·틀을 미리 알려 준다 */
export function titleWriteBlock(date: string): string {
  const recent = titlesBefore(date, { at: new Date().toISOString() });
  if (recent.length === 0) return "";
  const count = (keys: (string | undefined)[]) => {
    const m = new Map<string, number>();
    for (const k of keys) if (k) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m].filter(([, n]) => n >= SAME_LIMIT);
  };
  const ends = count(recent.map(lastWord));
  const frames = count(recent.map(frameOf)).map(([id, n]) => [FRAMES.find((f) => f.id === id)!.name, n] as const);
  return [
    `## 최근 제목 ${recent.length}편 (모든 프로젝트·채널·실험실 — 방문자가 홈에서 한 줄로 본다)`,
    ...recent.map((t) => `- ${t}`),
    "",
    ends.length || frames.length
      ? `이번 제목은 위에서 ${SAME_LIMIT}편 이상 쓴 끝맺음·틀을 쓰지 않습니다: ${[...ends.map(([w, n]) => `「${w}」 ${n}편`), ...frames.map(([w, n]) => `「${w}」 꼴 ${n}편`)].join(", ")}. 같은 끝맺음이 이어지면 발행 전 검사에서 걸립니다.`
      : "이번 제목은 위 제목들과 끝맺음·문장 모양이 겹치지 않게 씁니다.",
  ].join("\n");
}

if (process.argv[1]?.endsWith("post-shape.ts")) {
  const args = process.argv.slice(2);
  if (args[0] === "--history") {
    const posts = allPosts().reverse();
    let n = 0;
    for (let i = 0; i < posts.length; i++) {
      const recent = posts.slice(Math.max(0, i - RECENT_TITLES), i).reverse().map((p) => p.title);
      const recentEn = posts.slice(0, i).filter((p) => p.titleEn).slice(-RECENT_TITLES).reverse().map((p) => p.titleEn!);
      const hits = postShapeHits(posts[i], recent, recentEn);
      if (hits.length) {
        n++;
        console.log(`${posts[i].date} ${posts[i].title} / ${posts[i].titleEn ?? ""}`);
        for (const h of hits) console.log(`  [${h.rule.id}] ${h.rule.why}`);
      }
    }
    console.log(`\n${posts.length}편 중 ${n}편이 걸린다`);
  } else {
    let bad = 0;
    for (const f of args) {
      const hits = fileShapeHits(f);
      for (const h of hits) console.error(`${f}: 「${h.match}」 ${h.sentence}\n  → ${h.rule.why}`);
      bad += hits.length;
    }
    if (bad) {
      console.error(`\n제목·소제목 꼴 검사에 ${bad}곳이 걸렸습니다 (scripts/post-shape.ts)`);
      process.exit(1);
    }
  }
}
