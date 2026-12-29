/**
 * 말맛 지표 — 글마다 끝맺음과 문장 길이를 센다 (12/20).
 *
 * 말맛 규칙(scripts/flavor-rule.ts)은 한 번 정하고 끝내지 않고 글을 읽어 보며 고쳐 간다. 고칠지 판단하려면
 * 새로 나간 글이 실제로 어떻게 쓰였는지 같은 자로 재야 한다 — 12/20 처음 잴 때는 일회용 스크립트로 세어
 * 다음 점검에서 같은 기준으로 비교할 수 없었다. 주 1회 말맛 점검 세션이 이 숫자를 지난 점검과 비교한다.
 *
 * 사용: npx tsx scripts/flavor-stats.ts [--since YYYY-MM-DD] [--json]
 * 한국어 본문(frontmatter 뒤, `<!-- en -->` 앞)만 본다. 목록·표·제목 줄과 "그 밖의 소식"은 뺀다.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type Ending = "hamnida" | "haeyo" | "other";
type Stat = {
  file: string;
  sentences: number;
  hamnida: number;
  haeyo: number;
  questions: number;
  maxRun: number;
  pairs: number;
  switches: number;
  maxZigzag: number;
  shortShare: number;
  lenStdev: number;
  headingEcho: number;
  maxRunInParagraph: number;
  beforeNow: number;
};

const ROOTS = ["content/devlog", "content/channel", "content/lab", "content/lab-research"];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /^(\d{4}-\d{2}-\d{2}|r-\d{8}-[\w-]+)\.md$/.test(n) ? [p] : [];
  });

// 글은 파일 이름이 날짜고, 실험실 리서치는 r-YYYYMMDD-… 꼴이다.
const dateOf = (file: string) => {
  const m = file.match(/(\d{4}-\d{2}-\d{2})\.md$/) ?? file.match(/r-(\d{4})(\d{2})(\d{2})-/);
  return !m ? "" : m.length > 2 ? `${m[1]}-${m[2]}-${m[3]}` : m[1];
};

const koBody = (raw: string) => {
  const body = raw.replace(/^---[\s\S]*?\n---\n/, "").split("<!-- en -->")[0];
  return body.split(/\n## 그 밖의 소식[^\n]*\n/)[0];
};

const paragraphsOf = (body: string) =>
  body.split("\n").filter((l) => l.trim() && !/^\s*(#|[-*]\s|\d+\.\s|\||>|<)/.test(l));

const sentencesOf = (text: string) =>
  text
    .replace(/\[\[([^|\]]+)\|[^\]]*\]\]/g, "$1")
    .replace(/==|!!|\*\*|_/g, "")
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[가-힣]/.test(s) && s.length > 1);

const endingOf = (s: string): Ending =>
  /(니다|니까)[.?!]?["')」]*$/.test(s) ? "hamnida" : /요[.?!]?["')」]*$/.test(s) ? "haeyo" : "other";

/**
 * 한 문단 안에서 이웃한 두 문장의 끝맺음이 바뀌는 횟수 (12/23). 비율이 알맞아도 한 문장씩 번갈아 쓰면 규칙을
 * 채운 티가 난다. maxZigzag는 문장마다 끝맺음이 바뀌며 이어진 가장 긴 문장 수다.
 */
const zigzagOf = (paragraphs: string[]) => {
  let pairs = 0;
  let switches = 0;
  let maxZigzag = 1;
  for (const p of paragraphs) {
    const ends = sentencesOf(p).map(endingOf);
    let run = 1;
    for (let i = 1; i < ends.length; i++) {
      const switched = ends[i] !== ends[i - 1];
      pairs++;
      if (switched) switches++;
      run = switched ? run + 1 : 1;
      maxZigzag = Math.max(maxZigzag, run);
    }
  }
  return { pairs, switches, maxZigzag };
};

/**
 * 소제목이 바로 아래 첫 문장과 같은 말인 섹션 수 (12/25). 소제목의 단어(앞 두 글자, 셋 이상) 80%가 첫 문장에
 * 다시 나오면 센다. 할 일을 적는 "다음 할 것"은 짧아서 겹치기 쉬워 뺀다.
 */
const headingEchoOf = (body: string) => {
  const words = (s: string) => (s.match(/[가-힣A-Za-z0-9]+/g) ?? []).filter((w) => w.length > 1).map((w) => w.slice(0, 2));
  return [...body.matchAll(/^## ([^\n|]+?) \| ([^\n]+)\n+([^\n]+)/gm)].filter(([, name, heading, para]) => {
    if (name.trim() === "다음 할 것") return false;
    const want = words(heading);
    const first = new Set(words(sentencesOf(para)[0] ?? ""));
    return want.length >= 3 && want.filter((w) => first.has(w)).length / want.length >= 0.8;
  }).length;
};

/**
 * 한 문단 안에서 같은 끝맺음이 이어진 가장 긴 문장 수 (12/29). maxRun은 문단과 섹션 경계를 넘어 세서, 소제목으로 끊긴
 * 문장까지 이어진 것으로 나왔다. 지난 점검과 비교하려고 maxRun도 그대로 둔다.
 */
const maxRunInParagraphOf = (paragraphs: string[]) => {
  let max = 0;
  for (const p of paragraphs) {
    let run = 0;
    let prev: Ending | "" = "";
    for (const e of sentencesOf(p).map(endingOf)) {
      run = e === prev ? run + 1 : 1;
      prev = e;
      if (e !== "other") max = Math.max(max, run);
    }
  }
  return max;
};

/** "전에는"·"지금은"으로 시작하거나 쉼표 뒤에 "지금은"을 이은 문장 수 (12/29). 말맛 규칙은 한 글에 둘까지다. */
const beforeNowOf = (sentences: string[]) => sentences.filter((s) => /^(전에는|지금은)\s|,\s*지금은\s/.test(s)).length;

export function flavorStat(file: string): Stat | null {
  const body = koBody(readFileSync(file, "utf8"));
  const paragraphs = paragraphsOf(body);
  const ss = sentencesOf(paragraphs.join(" "));
  if (ss.length < 3) return null;
  const ends = ss.map(endingOf);
  let maxRun = 1;
  let run = 1;
  for (let i = 1; i < ends.length; i++) {
    run = ends[i] === ends[i - 1] ? run + 1 : 1;
    maxRun = Math.max(maxRun, run);
  }
  const lens = ss.map((s) => s.length);
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
  return {
    file,
    sentences: ss.length,
    hamnida: ends.filter((e) => e === "hamnida").length,
    haeyo: ends.filter((e) => e === "haeyo").length,
    questions: ss.filter((s) => /\?["')」]*$/.test(s)).length,
    maxRun,
    ...zigzagOf(paragraphs),
    shortShare: lens.filter((l) => l <= 15).length / lens.length,
    lenStdev: Math.round(sd),
    headingEcho: headingEchoOf(body),
    maxRunInParagraph: maxRunInParagraphOf(paragraphs),
    beforeNow: beforeNowOf(ss),
  };
}

if (process.argv[1]?.endsWith("flavor-stats.ts")) {
  const args = process.argv.slice(2);
  const si = args.indexOf("--since");
  const since = si >= 0 ? args[si + 1] : "";
  const stats = ROOTS.flatMap(walk)
    .filter((f) => !since || dateOf(f) >= since)
    .map(flavorStat)
    .filter((s): s is Stat => !!s);
  if (args.includes("--json")) {
    console.log(JSON.stringify(stats, null, 2));
  } else {
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    for (const s of stats)
      console.log(
        `${s.file}  문장 ${s.sentences} · 습니다 ${pct(s.hamnida / s.sentences)} · 해요 ${pct(s.haeyo / s.sentences)} · 질문 ${s.questions} · 같은 끝맺음 최장 ${s.maxRun} · 말투 바뀜 ${pct(s.switches / Math.max(1, s.pairs))}(번갈아 최장 ${s.maxZigzag}) · 짧은 문장 ${pct(s.shortShare)} · 길이 편차 ${s.lenStdev} · 소제목 되풀이 ${s.headingEcho} · 문단 안 같은 끝맺음 최장 ${s.maxRunInParagraph} · 전에는/지금은 ${s.beforeNow}`,
      );
    const all = stats.reduce((a, s) => a + s.sentences, 0);
    const sum = (k: "hamnida" | "haeyo" | "questions" | "pairs" | "switches") => stats.reduce((a, s) => a + s[k], 0);
    console.log(
      `\n합계 ${stats.length}편 · 문장 ${all} · 습니다 ${pct(sum("hamnida") / all)} · 해요 ${pct(sum("haeyo") / all)} · 질문 ${sum("questions")} · 같은 끝맺음 4문장 넘게 이은 글 ${stats.filter((s) => s.maxRun > 3).length}편 · 말투 바뀜 ${pct(sum("switches") / sum("pairs"))} · 한 문단에서 다섯 문장 넘게 번갈아 쓴 글 ${stats.filter((s) => s.maxZigzag > 5).length}편 · 소제목 되풀이 ${stats.reduce((a, s) => a + s.headingEcho, 0)}곳 · 한 문단에서 같은 끝맺음 4문장 넘게 이은 글 ${stats.filter((s) => s.maxRunInParagraph > 3).length}편 · 전에는/지금은 3문장 넘게 쓴 글 ${stats.filter((s) => s.beforeNow > 2).length}편`,
    );
  }
}
