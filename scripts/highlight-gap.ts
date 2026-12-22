/**
 * 형광펜 검사 (12/22).
 *
 * 막는 것(highlightProblems): 긴 섹션이 있는 글에 `==구절==`(반응 섹션은 `!!구절!!`도)이 하나도 없는 것, 한국어에는 있는데
 * 영어판 같은 순서 섹션에 없는 것. 세션이 쓴 채널로그 2편이 1,000자가 넘는데 칠이 하나도 없이 나갔다.
 * 알리기만 하는 것(highlightGaps): LONG_SECTION자 이상인데 칠이 없는 섹션. 길이만으로 막으면 강조할 내용이 아닌 문장을
 * 채워 넣게 된다. 다시 읽고 결과·숫자 변화·정한 것·이유가 있으면 칠하고, 없으면 비워 둔다.
 * "다음 할 것"과 "그 밖의 소식"은 칠하지 않는 섹션이라 보지 않는다.
 *
 *   npx tsx scripts/highlight-gap.ts            # content의 글·리서치 전체
 *   npx tsx scripts/highlight-gap.ts <파일…>    # pre-commit이 올린 글만
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { HIGHLIGHT_RE, plainTerms } from "../lib/term-marker";

/** 이 글자 수부터 다시 읽어 볼 섹션으로 알린다 — 폰에서 여덟 줄 안팎 */
export const LONG_SECTION = 200;

const SKIP = /^(다음 할 것|그 밖의 소식)/;

interface Sec {
  name: string;
  length: number;
  marked: boolean;
}

function sectionsOf(md: string): Sec[] {
  return md
    .split(/^##\s+/m)
    .slice(1)
    .map((s) => {
      const nl = s.indexOf("\n");
      const body = nl === -1 ? "" : s.slice(nl + 1).trim();
      return {
        name: (nl === -1 ? s : s.slice(0, nl)).split("|")[0].trim(),
        length: plainTerms(body).length,
        marked: new RegExp(HIGHLIGHT_RE.source).test(body),
      };
    });
}

/** 칠이 없는 긴 섹션 — 강조할 내용이 있는지 다시 읽어 볼 곳. 막지 않는다 */
export function highlightGaps(ko: string): string[] {
  return sectionsOf(ko)
    .filter((s) => !SKIP.test(s.name) && s.length >= LONG_SECTION && !s.marked)
    .map((s) => `${s.name} (${s.length}자)`);
}

/** 고쳐야 올라가는 것 */
export function highlightProblems(ko: string, en?: string): string[] {
  const secs = sectionsOf(ko);
  const enSecs = en ? sectionsOf(en) : [];
  const none = highlightGaps(ko).length > 0 && !secs.some((s) => s.marked);
  return [
    ...(none ? ["글 전체에 형광펜(==구절==)이 하나도 없습니다"] : []),
    ...secs.flatMap((s, i) => (s.marked && enSecs[i] && !enSecs[i].marked ? [`${s.name} 영어판에 형광펜이 없습니다`] : [])),
  ];
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : [];
  });
}

if (process.argv[1] && /highlight-gap\.ts$/.test(process.argv[1])) {
  const args = process.argv.slice(2);
  const files = args.length ? args : ["devlog", "channel", "lab", "lab-research"].flatMap((d) => walk(path.join("content", d)));
  let bad = 0;
  for (const f of files) {
    const [ko, en] = matter(fs.readFileSync(f, "utf8")).content.split("<!-- en -->");
    for (const p of highlightProblems(ko, en)) {
      bad++;
      console.error(`${f}: ${p}`);
    }
    for (const g of highlightGaps(ko)) console.log(`${f}: ${g} — 칠이 없는 긴 섹션. 강조할 내용이 있는지 다시 읽어 본다 (없으면 그대로 둔다)`);
  }
  if (bad) {
    console.error(`기준은 .claude/skills/plain-meaning "형광펜"`);
    process.exit(1);
  }
  console.log(`형광펜 검사 통과 — ${files.length}편`);
}
