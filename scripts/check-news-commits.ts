/**
 * "그 밖의 소식"의 소식별 커밋 검사 (12/20).
 *
 * 소식은 커밋을 가볍게 묶어 훑는 자리라, 본문에 이름이 안 나오는 커밋도 있다.
 * 그 커밋은 소식 끝 커밋 수를 누르면 뜨는 말풍선(components/commit-peek.tsx)에서 제목으로 보인다.
 * 말풍선은 frontmatter `newsShas`(lib/news-commits.ts)를 그리므로, 값이 빠지거나
 * 기울임 수와 어긋나면 화면의 커밋 수와 말풍선 속 커밋이 다르게 나간다.
 * 지난 글 53편에는 이 값이 없어 말풍선이 뜨지 않았다.
 *
 * 보는 것: 소식 섹션이 있는 글에 newsShas가 있는가, 소식 수와 같은가,
 * 소식마다 해시 개수가 한국어·영어 기울임 수와 같은가, 해시가 그 글의 커밋(shas)에 있는가,
 * 한 커밋이 두 소식에 들지 않았는가.
 *
 *   npx tsx scripts/check-news-commits.ts            # content/devlog 전체
 *   npx tsx scripts/check-news-commits.ts <파일…>
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { newsItems, readNewsShas } from "../lib/news-commits";

const KO_HEADING = /^##\s+그 밖의 소식\s*$/m;
const EN_HEADING = /^##\s+other news\s*$/im;

function section(md: string, heading: RegExp): string | null {
  const m = heading.exec(md);
  if (!m) return null;
  const rest = md.slice(m.index + m[0].length);
  const next = rest.search(/^##\s|^<!-- en -->/m);
  return next === -1 ? rest : rest.slice(0, next);
}

function counts(sec: string, en: boolean): (number | null)[] {
  const re = en ? /_(\d+) commits?_/ : /_커밋 (\d+)개_/;
  return newsItems(sec).map((it) => {
    const m = re.exec(it);
    return m ? Number(m[1]) : null;
  });
}

export function checkNewsCommits(file: string): string[] {
  const raw = fs.readFileSync(file, "utf8");
  const { data, content } = matter(raw);
  const [koPart, enPart = ""] = content.split("<!-- en -->");
  const ko = section(koPart, KO_HEADING);
  if (ko === null) return [];
  const news = readNewsShas(data.newsShas);
  if (!news) return ["그 밖의 소식이 있는데 newsShas가 없습니다"];
  const out: string[] = [];
  const koCounts = counts(ko, false);
  if (koCounts.length !== news.length) out.push(`소식 ${koCounts.length}개인데 newsShas는 ${news.length}묶음입니다`);
  const en = section(enPart, EN_HEADING);
  const enCounts = en === null ? [] : counts(en, true);
  const known = new Set(
    (Array.isArray(data.shas) ? data.shas : []).map((s: unknown) => String(Array.isArray(s) ? s[0] : s).slice(0, 7)),
  );
  const seen = new Set<string>();
  news.forEach((list, i) => {
    if (!list.length) out.push(`소식 ${i + 1}에 든 커밋이 없습니다`);
    if (koCounts[i] != null && koCounts[i] !== list.length) out.push(`소식 ${i + 1}: 커밋 ${koCounts[i]}개라고 썼는데 해시는 ${list.length}개`);
    if (enCounts[i] != null && enCounts[i] !== list.length) out.push(`소식 ${i + 1}: 영어판 ${enCounts[i]} commits인데 해시는 ${list.length}개`);
    for (const s of list) {
      if (!known.has(s)) out.push(`소식 ${i + 1}: ${s}는 이 글의 커밋에 없습니다`);
      if (seen.has(s)) out.push(`소식 ${i + 1}: ${s}가 앞 소식에도 들어 있습니다`);
      seen.add(s);
    }
  });
  return out;
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : [];
  });
}

if (process.argv[1] && /check-news-commits\.ts$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  const files = args.length ? args : walk("content/devlog");
  let bad = 0;
  for (const f of files) {
    const errs = checkNewsCommits(f);
    if (errs.length) {
      bad++;
      for (const e of errs) console.error(`${f}: ${e}`);
    }
  }
  console.log(`news-commits · ${files.length}편 중 ${bad}편이 어긋남`);
  process.exit(bad ? 1 : 0);
}
