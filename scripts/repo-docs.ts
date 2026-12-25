/**
 * 레포에 있는 설명 문서(README, docs/)에서 오늘 커밋과 관련된 문단만 골라 글 재료에 붙인다 (12/25).
 *
 * README 앞 3,000자만 읽던 때는 커밋이 이름만 대고 넘어간 화면이나 규칙을 글도 설명 없이 이름만
 * 썼다. 문서를 통째로 넘기지는 않는다 — 커밋이 말하지 않은 기능과 계획까지 글에 들어가고 토큰도 늘어난다.
 *
 * - 고르기는 코드가 한다(모델을 부르지 않는다). 커밋 하나와 문단 하나가 드문 단어를 여럿 같이 쓸 때만 붙인다.
 * - 문단은 그 커밋 아래에 묶어 넘긴다. 글 지시문은 커밋이 이름을 댄 것을 설명할 때만 쓰게 하고,
 *   재료 검사(generate.ts reviewGrounding)는 지금처럼 커밋 메시지만 기준으로 본다.
 * - 파일 이름과 경로는 넘기지 않고 로그에도 적지 않는다. 게임의 정답·결말을 말하는 문단은 뺀다.
 *
 * 세션이 글을 직접 쓸 때: `npx tsx scripts/repo-docs.ts <repo> <date>` — 그 글의 커밋에 맞는 문단을 보여 준다.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Octokit } from "@octokit/rest";
import type { RepoCommit } from "./collect";
import { NOT_PLAN, PLAN_EXT, planRank, SKIP_DIR, SKIP_FILE, TEMPLATE_README } from "./intro";
import { maskSecrets, withoutTrailers } from "./safety";

export interface RepoDoc {
  /** 이 문단이 설명하는 커밋 */
  sha: string;
  text: string;
}

/** 글 한 편에 붙이는 양 — 8,000자면 입력 토큰이 6천 안팎 늘어난다 */
export const DOCS_CHARS = 8000;
const MAX_FILES = 12;
const MAX_BYTES = 400_000;
const BLOCK_CHARS = 700;
/** 커밋 하나에 붙이는 길이 — 긴 문단은 문장 끝에서 자른다 */
const DOC_CHARS = 500;
/** 문서를 고친 일이나 도구 손질은 설명을 붙일 화면이 없다 */
const NO_SCREEN = /^(docs|chore|test|ci)\b/;
/** 문단과 커밋이 이만큼은 같은 단어를 써야 한다 */
const MIN_SHARED = 4;
/** 문단에 든 단어 무게 중 커밋에도 있는 몫 — 낮으면 커밋이 말하지 않은 이야기가 더 많은 문단이다 */
const MIN_COVER = 0.25;

/** 플레이어가 직접 찾아야 하는 것을 말하는 문단 */
const SPOILER = /정답|범인|진범|스포일러|반전|결말|엔딩|culprit|spoiler|\bending\b/i;
/** AI에게 주는 지시(CLAUDE.md 등), 글 재료로 따로 읽는 세션 요약, 글꼴 라이선스 */
const NOT_DOC = /(^|\/)(claude|agents|gemini)\.md$|(^|\/)(devlog|worklog|content)\/|licen[cs]e/i;
/** 파일 이름과 경로 */
const FILE_REF = /(?=[\d./-]*[a-z_@])[\w@.-]*(?:\/[\w@.-]+)+|\b[\w-]+\.(?:[cm]?[jt]sx?|json|md|png|jpe?g|webp|svg|css|html|py|sh|ya?ml|mp3|wav)\b/gi;

/** 괄호 속 코드 이름은 지우고, 문장에 든 코드 이름은 자리만 남긴다 — 글에 옮길 말이 아니다 */
const CODE_PAREN = /\s*\((?:`[^`]*`[,\s]*|\(파일\)[,\s]*)+\)/g;
const CODE_NAME = /`[^`가-힣]*`/g;

function tidy(text: string): string {
  const t = maskSecrets(text).replace(FILE_REF, "(파일)").replace(CODE_PAREN, "").replace(CODE_NAME, "(코드)").replace(/\*\*/g, "");
  if (t.length <= DOC_CHARS) return t;
  const cut = t.slice(0, DOC_CHARS);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"), cut.lastIndexOf("|\n"));
  return end > DOC_CHARS / 3 ? cut.slice(0, end + 1) : cut;
}

const JOSA = /(으로는|에서는|에게는|이라는|으로|에서|에게|까지|부터|처럼|보다|이나|라는|하는|하고|해서|했다|한다|하면|합니다|됩니다|된다|되는|습니다|은|는|이|가|을|를|의|에|도|로|와|과|만)$/;

export function terms(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().match(/[가-힣]{2,}|[a-z][a-z0-9]{2,}/g) ?? []) {
    const s = w.replace(JOSA, "");
    out.add(s.length >= 2 ? s : w);
  }
  return out;
}

/** 문서 하나를 제목을 단 문단으로 나눈다. 코드 블록과 그림은 뺀다 */
export function docBlocks(md: string): string[] {
  const out: string[] = [];
  let head = "";
  const clean = md.replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "").replace(/<!--[\s\S]*?-->/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "");
  for (const para of clean.split(/\n\s*\n|\n(?=#{1,6} )|(?<=^#{1,6} .*)\n/m)) {
    const h = para.match(/^#{1,6} +(.+)$/);
    if (h) {
      head = h[1].trim();
      continue;
    }
    // 긴 목록은 항목 단위로 다시 나눈다 — 한 항목만 맞아도 목록 전체가 따라오지 않게
    let buf = "";
    const flush = () => {
      if (buf.trim().length >= 40) out.push(head ? `${head}: ${buf.trim()}` : buf.trim());
      buf = "";
    };
    for (const line of para.split("\n")) {
      if (buf && (buf.length + line.length > BLOCK_CHARS || /^[-*] \*\*/.test(line))) flush();
      buf += `${line}\n`;
    }
    flush();
  }
  return out;
}

/** 커밋마다 가장 잘 맞는 문단 하나. 같은 문단은 가장 잘 맞는 커밋에만 붙인다 */
export function matchDocs(commits: Pick<RepoCommit, "sha" | "message">[], docs: string[], budget = DOCS_CHARS): RepoDoc[] {
  const blocks = docs.flatMap(docBlocks).filter((t) => !SPOILER.test(t)).map((text) => ({ text, terms: terms(text) }));
  if (!blocks.length) return [];
  const msgs = commits.filter((c) => !NO_SCREEN.test(c.message)).map((c) => ({ sha: c.sha, terms: terms(withoutTrailers(c.message)) }));
  const df = new Map<string, number>();
  const all = [...blocks, ...msgs];
  for (const x of all) for (const t of x.terms) df.set(t, (df.get(t) ?? 0) + 1);
  const weight = (t: string) => Math.log(all.length / (df.get(t) ?? 1));
  const total = blocks.map((b) => [...b.terms].reduce((s, t) => s + weight(t), 0) || 1);

  const best = new Map<number, { sha: string; score: number }>();
  for (const m of msgs) {
    let top: { i: number; score: number } | null = null;
    blocks.forEach((b, i) => {
      const shared = [...m.terms].filter((t) => b.terms.has(t));
      if (shared.length < MIN_SHARED) return;
      const w = shared.reduce((s, t) => s + weight(t), 0);
      if (w / total[i] < MIN_COVER) return;
      const score = w * (w / total[i]);
      if (!top || score > top.score) top = { i, score };
    });
    const t = top as { i: number; score: number } | null;
    if (t && t.score > (best.get(t.i)?.score ?? 0)) best.set(t.i, { sha: m.sha, score: t.score });
  }
  const out: RepoDoc[] = [];
  let used = 0;
  for (const [i, b] of [...best].sort((x, y) => y[1].score - x[1].score)) {
    const text = tidy(blocks[i].text);
    if (used + text.length > budget) continue;
    used += text.length;
    out.push({ sha: b.sha, text });
  }
  return out;
}

/** 글의 마지막 커밋 때의 문서를 읽는다 — 지난 글을 다시 쓸 때 그 뒤에 생긴 설명이 들어가지 않게 */
export async function collectRepoDocs(octokit: Octokit, owner: string, repo: string, commits: RepoCommit[]): Promise<RepoDoc[]> {
  if (!commits.length) return [];
  try {
    const { data: tree } = await octokit.rest.git.getTree({ owner, repo, tree_sha: commits[0].sha, recursive: "true" });
    const files = tree.tree
      .filter((t) => t.type === "blob" && t.path && t.sha && (t.size ?? 0) <= MAX_BYTES && PLAN_EXT.test(t.path) && !NOT_PLAN.test(t.path) && !NOT_DOC.test(t.path) && !SKIP_DIR.test(t.path) && !SKIP_FILE.test(t.path))
      .sort((a, b) => planRank(a.path!) - planRank(b.path!) || (b.size ?? 0) - (a.size ?? 0))
      .slice(0, MAX_FILES);
    const docs: string[] = [];
    for (const f of files) {
      const { data } = await octokit.rest.git.getBlob({ owner, repo, file_sha: f.sha! });
      const text = Buffer.from(data.content, "base64").toString("utf8");
      if (!TEMPLATE_README.test(text)) docs.push(text);
    }
    const found = matchDocs(commits, docs);
    console.log(`[docs] ${repo} 설명 문서 ${docs.length}개에서 커밋과 맞는 문단 ${found.length}개`);
    return found;
  } catch (err) {
    // 설명은 보충이라 못 읽어도 글은 커밋으로 쓴다. 오류 글에 파일 주소가 들어갈 수 있어 상태만 적는다
    console.warn(`[docs] ${repo} 설명 문서를 읽지 못함 (${(err as { status?: number }).status ?? "오류"})`);
    return [];
  }
}

async function main() {
  const [repo, date] = process.argv.slice(2);
  if (!repo || !date) throw new Error("사용법: npx tsx scripts/repo-docs.ts <repo> <date>");
  const { getDevlog } = await import("../lib/content");
  const { githubClient, getOwner } = await import("./collect");
  const octokit = githubClient();
  const owner = process.env.VIBELOG_OWNER ?? (await getOwner(octokit));
  const shas = getDevlog(repo, date)?.shas ?? [];
  const commits: RepoCommit[] = [];
  for (const [sha] of shas) {
    const { data } = await octokit.rest.repos.getCommit({ owner, repo, ref: sha });
    commits.push({ sha: data.sha, message: data.commit.message, date: "", files: [] });
  }
  for (const d of await collectRepoDocs(octokit, owner, repo, commits)) {
    const title = commits.find((c) => c.sha === d.sha)?.message.split("\n")[0];
    console.log(`\n## ${d.sha.slice(0, 7)} ${title}\n${d.text}`);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: Error) => {
    console.error(err.message);
    process.exit(1);
  });
}
