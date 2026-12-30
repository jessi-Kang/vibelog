/**
 * repeat-intro.ts — 글마다 되풀이되는 첫 문단을 찾는다 (12/28). 모델을 부르지 않는다.
 *
 * 채널로그 11편의 첫 문장이 모두 "어느 채널에 무엇을 올렸습니다"였고, 그중 4편은 둘째 문장이 채널 소개였다.
 * 지시문이 첫 문장을 그렇게 쓰라고 정해 두었고, 최근 글 비교는 데브로그의 첫 문장과 끝 문장만 봤다.
 * 채널 소개는 글 제목 아래 상자에, 채널 이름·날짜·게시물은 글 머리와 옆 목록에 이미 있다.
 *
 *  - 채널로그: "뭘 했나"의 첫 문장이 어디에 무엇을 올렸다는 말인 것
 *  - 채널로그: 채널이 무엇인지 말하는 문장과, 해설이 일본어라는 것처럼 늘 같은 사실을 말하는 문장
 *  - 모든 글: 섹션 첫 문장이 되풀이하는 틀 — 삽질을 "처음에는"으로 열기, 짧은 단정 뒤에 풀이 (flavor-rule.ts openingProblems, 12/30)
 *  - 모든 글: "뭘 했나"의 문장이 같은 폴더(채널은 이름이 같은 다른 플랫폼 채널까지) 최근 글의 문장과 거의 같은 것
 *
 * 걸린 글은 밤 실행이면 숨긴 채 쓰고(scripts/style-hold.ts), 세션이 올리는 글과 pre-commit은 거절한다.
 *
 *   npx tsx scripts/repeat-intro.ts <글.md>…     # 그 글들을 검사
 *   npx tsx scripts/repeat-intro.ts --history    # 지난 글 전체에 돌려 본다 (기준을 고칠 때)
 *   npx tsx scripts/repeat-intro.ts --test       # 고정 문장으로 검사기를 확인
 */
import fs from "node:fs";
import path from "node:path";
import { plainTerms } from "../lib/term-marker";
import { openingProblems, structureProblems } from "./flavor-rule";

const CONTENT = path.join(process.cwd(), "content");
/** 비교하는 같은 폴더의 최근 글 수 */
const RECENT = 8;
/** 두 문장의 글자쌍이 이만큼 겹치면 같은 문장으로 본다. 지난 글 전체에 돌려 보고 정했다 (--history) */
const SAME = 0.72;

const CHANNEL_INTRO: RegExp[] = [
  /(하는|주는|다루는|가르치는|만드는|올리는|위한|대상)\s*(인스타그램\s*|유튜브\s*)?(계정|채널)(이에요|입니다|이라|이고|이며|인데|이거든요|이죠|으로,)/,
  /(해설|내레이션|나레이션|설명)(은|는|이|도)\s*(늘\s*|모두\s*|항상\s*)?일본어(예요|입니다|라|로\s*(합니다|해요|나옵니다|나와요|읽))/,
  /일본(인|\s*사람|어를 쓰는 사람)(에게|을 위한|을 대상으로)\s*한국어/,
  /일본어로 한국어를 (알려|가르)/,
];
const CHANNEL_INTRO_EN: RegExp[] = [
  /\b(the|this|my) (account|channel) (teaches|is for|is about|explains)\b/i,
  /\b(account|channel|Instagram|YouTube), which (teaches|is for|is about|explains)\b/i,
  /\bKorean (to|for) Japanese (speakers|learners|people)\b/i,
  /\bteaching Korean in Japanese\b/i,
  /\bnarration is (always )?in Japanese\b/i,
];

/** 소개하는 사실이 바뀐 날은 그것이 새 소식이다 — "계정을 일본인 대상 한국어로 바꾼 뒤" */
const CHANGED = /(바꾼|바꿨|바꾸|\bswitched|\bchanged|\bmoved)/i;
/** 첫 문장이 "어디에 무엇을 올렸습니다" */
const POSTED = /(올렸|올려\s*(두|놓)았|게시했|공개했)(습니다|어요|고요|는데)/;
const POSTED_EN = /\bI(?:'ve)?\s+(just\s+)?(posted|uploaded|published|shared|put (out|up))\b/i;

export interface RepeatHit {
  sentence: string;
  why: string;
}

function sentences(text: string): string[] {
  return plainTerms(text)
    .replace(/==|!!|[*_`]/g, "")
    .split(/\n+|(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

/** "뭘 했나" 섹션의 문장 (영어판은 "What I did") */
function opening(body: string): string[] {
  const part = body.split(/^##\s+/m).slice(1).find((p) => /^(뭘 했나|뭘 했다|What I did)/.test(p));
  return part ? sentences(part.slice(part.indexOf("\n") + 1)) : [];
}

function pairs(s: string): Set<string> {
  const t = s.toLowerCase().replace(/[^가-힣a-z]/g, "");
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

export function similarity(a: string, b: string): number {
  const x = pairs(a);
  const y = pairs(b);
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const p of x) if (y.has(p)) n++;
  return (2 * n) / (x.size + y.size);
}

const split = (body: string) => body.split(/<!--\s*en\s*-->/);

/** 이름이 같은 다른 플랫폼 채널까지 — 스터디노트는 인스타와 유튜브에 같은 소개가 번갈아 나갔다 */
function siblings(kind: string, slug: string): string[] {
  if (kind !== "channel") return [slug];
  const list = JSON.parse(fs.readFileSync(path.join(CONTENT, "channels.json"), "utf8")) as { slug: string; name: string }[];
  const name = list.find((c) => c.slug === slug)?.name;
  return name ? list.filter((c) => c.name === name).map((c) => c.slug) : [slug];
}

/** 같은 폴더의 앞선 글 (소개 글은 뺀다) — 늦은 것부터 */
export function postsBefore(kind: string, slug: string, date: string, n = RECENT): { id: string; body: string }[] {
  return siblings(kind, slug)
    .flatMap((s) => {
      const dir = path.join(CONTENT, kind, s);
      if (!fs.existsSync(dir)) return [];
      return fs
        .readdirSync(dir)
        .filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f) && f.slice(0, 10) < date)
        .map((f) => ({ id: `${s}/${f.slice(0, 10)}`, date: f.slice(0, 10), text: fs.readFileSync(path.join(dir, f), "utf8") }));
    })
    .filter((p) => !/^intro: true$/m.test(p.text))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, n)
    .map((p) => ({ id: p.id, body: p.text.replace(/^---\n[\s\S]*?\n---\n/, "") }));
}

export function repeatIntroHits(kind: string, slug: string, date: string, ko: string, en = "", before = postsBefore(kind, slug, date)): RepeatHit[] {
  const out: RepeatHit[] = [...openingProblems(ko), ...openingProblems(en)];
  for (const [text, side, rules] of [[ko, 0, CHANNEL_INTRO], [en, 1, CHANNEL_INTRO_EN]] as const) {
    const intro = kind === "channel" ? sentences(text).filter((s) => !CHANGED.test(s) && rules.some((r) => r.test(s))) : [];
    for (const s of intro)
      out.push({ sentence: s, why: "채널을 소개하거나 늘 같은 사실을 말합니다 — 제목 아래 상자에 있으니 빼고, 이번 게시물 이야기로 바로 갑니다" });
    const open = opening(text);
    if (kind === "channel" && open[0] && (side ? POSTED_EN : POSTED).test(open[0]))
      out.push({ sentence: open[0], why: "무엇을 올렸다는 말로 시작합니다 — 채널 이름, 날짜, 게시물은 글 머리와 옆 목록에 있으니 이 글에만 있는 것(결과 숫자, 게시물의 첫 장면, 배우는 표현, 바꾼 결정)에서 시작합니다" });
    for (const s of open) {
      if (intro.includes(s)) continue;
      const same = before.find((p) => opening(split(p.body)[side] ?? "").some((t) => similarity(s, t) >= SAME));
      if (same) out.push({ sentence: s, why: `${same.id} 글에 거의 같은 문장이 있습니다 — 이미 알린 사실이면 빼고, 이번에 달라진 것만 씁니다` });
    }
  }
  return out;
}

export function fileRepeatHits(file: string): RepeatHit[] {
  const m = /content\/(devlog|channel|lab)\/([^/]+)\/(\d{4}-\d{2}-\d{2})\.md$/.exec(file);
  if (!m) return [];
  const raw = fs.readFileSync(file, "utf8");
  if (/^intro: true$/m.test(raw)) return [];
  const [ko, en = ""] = split(raw.replace(/^---\n[\s\S]*?\n---\n/, ""));
  return [...structureProblems(ko, en), ...repeatIntroHits(m[1], m[2], m[3], ko, en)];
}

/** 같은 채널 최근 글이 첫 문단을 어떻게 시작했는지 — 글을 쓰기 전에 넘겨 다른 방식으로 시작하게 한다 */
export function recentOpenings(slug: string, date: string, n = 6): string[] {
  return postsBefore("channel", slug, date, n).flatMap((p) => {
    const s = opening(split(p.body)[0]).slice(0, 2);
    return s.length ? [[`- ${p.id} 첫 두 문장:`, ...s.map((x) => `  ${x}`)].join("\n")] : [];
  });
}

function selfTest(): number {
  const wrap = (s: string) => `## 뭘 했나 | 시험\n${s}\n`;
  const wrapEn = (s: string) => `## What I did | Test\n${s}\n`;
  const run = (kind: string, ko: string, en: string, before: { id: string; body: string }[] = []) => repeatIntroHits(kind, "x", "2099-01-01", wrap(ko), wrapEn(en), before).length;
  const prev = [{ id: "x/2098-12-31", body: `${wrap("이 서비스는 받은 사람마다 따로 준 링크로만 열려요.")}<!-- en -->\n${wrapEn("It opens only through links sent to each person.")}` }];
  const cases: [string, number, number][] = [
    ["채널 소개", run("channel", "일본인에게 한국어를 알려 주는 계정이에요.", "The account teaches Korean to Japanese speakers."), 2],
    ["해설 언어", run("channel", "릴스의 해설은 일본어예요.", "The narration is in Japanese."), 2],
    ["올렸다로 시작", run("channel", "스터디노트 인스타그램에 릴스 3개를 올렸습니다.", "I posted 3 reels on the StudyNote Instagram."), 2],
    ["올린 것의 결과로 시작", run("channel", "같은 표현을 릴스로 올린 날 1,463번 재생됐습니다.", "The reel was played 1,463 times in one day."), 0],
    ["소개가 바뀐 날", run("channel", "계정을 일본인 대상 한국어로 바꾼 뒤 처음 만든 릴스입니다.", "It's the first reel since I switched the account to Korean for Japanese speakers."), 0],
    ["릴스가 다루는 것", run("channel", "포장되나요를 알려 주는 릴스입니다.", "A reel on Instagram that teaches 「포장되나요?」 starts here."), 0],
    ["이번 일", run("channel", "해설을 빼고 대화로 시작했습니다.", "I cut the narration and opened on a dialogue."), 0],
    ["단어 뜻", run("channel", "일본어로는 「予定ある？」라고 묻습니다.", "In Japanese you'd ask 「予定ある？」."), 0],
    ["지난 글과 같은 문장", run("devlog", "이 서비스는 받은 사람마다 따로 준 링크로만 열립니다.", "It opens only through links sent to each person.", prev), 2],
    ["지난 글과 다른 문장", run("devlog", "링크를 열면 인사 화면이 먼저 나옵니다.", "The link opens on a greeting.", prev), 0],
    ["삽질을 처음에는으로 시작", openingProblems("## 삽질 포인트 | 시험\n처음에는 순서만 바꿨습니다. 먼저 그리면 덮지 않으니까요.").length, 1],
    ["짧은 단정 뒤 풀이", openingProblems("## 왜 | 시험\n같은 글이 계속 올라왔습니다. 두 커밋을 가리지 못했거든요.").length, 1],
    ["영어 At first", openingProblems("## Rabbit holes | Test\nAt first I only changed the order.").length, 1],
    ["한 문장에 담은 시작", openingProblems("## 삽질 포인트 | 시험\n덮지 않게 먼저 그려 보니 선의 끝이 가려졌습니다. 짧은 선만 보였어요.").length, 0],
    ["섹션 순서는 자유", structureProblems("## 삽질 포인트 | 가\n나\n## 뭘 했나 | 다\n라\n## 그 밖의 소식\n마", "## Rabbit holes | A\nb\n## What I did | C\nd\n## Other news\ne").length, 0],
    ["영어판 순서가 다르다", structureProblems("## 삽질 포인트 | 가\n나\n## 뭘 했나 | 다\n라", "## What I did | C\nd\n## Rabbit holes | A\nb").length, 1],
    ["소식이 가운데", structureProblems("## 뭘 했나 | 다\n라\n## 그 밖의 소식\n마\n## 왜 | 가\n나", "").length, 1],
    ["모르는 섹션 이름", structureProblems("## 뭘 했나 | 다\n라\n## 원인 | 가\n나", "").length, 1],
    ["소식은 보지 않는다", openingProblems("## 그 밖의 소식\n목록을 줄였습니다. 너무 길었거든요.").length, 0],
  ];
  const bad = cases.filter(([, got, want]) => got !== want);
  for (const [name, got, want] of bad) console.error(`${name}: ${want}개여야 하는데 ${got}개`);
  console.log(`되풀이 검사 ${cases.length - bad.length}/${cases.length} 통과`);
  return bad.length;
}

if (process.argv[1]?.endsWith("repeat-intro.ts")) {
  const args = process.argv.slice(2);
  if (args[0] === "--test") process.exit(selfTest() ? 1 : 0);
  const history = args[0] === "--history";
  const files = history
    ? ["devlog", "channel", "lab"].flatMap((k) => fs.readdirSync(path.join(CONTENT, k), { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => fs.readdirSync(path.join(CONTENT, k, d.name)).filter((f) => f.endsWith(".md")).map((f) => `content/${k}/${d.name}/${f}`)))
    : args;
  let n = 0;
  for (const f of files)
    for (const h of fileRepeatHits(f)) {
      n++;
      console.error(`${f}: "${h.sentence}" — ${h.why}`);
    }
  if (history) console.log(`글 ${files.length}편에서 ${n}곳`);
  process.exit(n && !history ? 1 : 0);
}
