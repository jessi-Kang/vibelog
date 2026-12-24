/**
 * 데브로그 커밋 제목의 영어판 검사 (12/24).
 *
 * 영어 화면의 git log와 커밋 수 말풍선은 frontmatter `shasEn`(PR 안의 커밋은 `pulls`)에서
 * 영어 제목을 찾고, 없으면 한국어 제목을 그대로 그린다. 밤 실행은 글을 쓰면서 제목을 옮기지만
 * 세션이 직접 쓴 글은 그 단계를 거치지 않아, 커밋 735개가 영어 화면에 한국어로 나갔다.
 * 글을 쓴 세션이 `shas` 다음 줄에 `shasEn: [["해시", "영어 제목"], …]`을 같이 적는다.
 *
 * 한국어 제목과 똑같은 값도 빠진 것으로 본다 — 모델이 옮기지 않고 돌려준 제목이 저장돼 있었다.
 * 제목이 한국어 단어 자체를 다루는 커밋이 있어, 영어 제목 속 한글은 막지 않는다.
 *
 *   npx tsx scripts/check-commit-titles-en.ts            # content/devlog 전체
 *   npx tsx scripts/check-commit-titles-en.ts <파일…>
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const HANGUL = /[가-힣]/;

function rows(v: unknown): unknown[][] {
  return Array.isArray(v) ? v.filter((x): x is unknown[] => Array.isArray(x)) : [];
}

/** 영어 제목이 빠진 커밋 — "해시 한국어 제목" */
export function missingEnglishTitles(data: Record<string, unknown>): string[] {
  const en = new Map(rows(data.shasEn).map((r) => [String(r[0]), String(r[1] ?? "")]));
  const out = new Map<string, string>();
  const look = (sha: string, msg: string, own = "") => {
    const title = own || en.get(sha) || "";
    if (HANGUL.test(msg) && (!title || title === msg)) out.set(sha, `${sha} ${msg}`);
  };
  for (const r of rows(data.shas)) look(String(r[0]), String(r[1] ?? ""));
  for (const p of rows(data.pulls)) {
    const commits = rows(p[4]);
    for (const c of commits) look(String(c[0]), String(c[1] ?? ""), String(c[2] ?? ""));
    // 커밋 하나짜리 PR은 화면이 PR 제목을 쓰지 않는다 (lib/git-log-rows.ts)
    if (commits.length > 1) look(`#${p[0]}`, String(p[1] ?? ""), String(p[2] ?? ""));
  }
  return [...out.values()];
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : [];
  });
}

if (process.argv[1] && /check-commit-titles-en\.ts$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  const files = args.length ? args : walk("content/devlog");
  let bad = 0;
  for (const f of files) {
    const miss = missingEnglishTitles(matter(fs.readFileSync(f, "utf8")).data);
    if (!miss.length) continue;
    bad++;
    console.error(`${f}: 영어 제목이 없는 커밋 ${miss.length}개 — frontmatter shasEn에 적습니다`);
    for (const m of miss.slice(0, 5)) console.error(`  ${m}`);
  }
  console.log(`commit-titles-en · ${files.length}편 중 ${bad}편에 빠진 제목이 있음`);
  process.exit(bad ? 1 : 0);
}
