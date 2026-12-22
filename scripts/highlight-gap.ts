/**
 * 형광펜이 빠진 긴 섹션 찾기 (12/22).
 *
 * 지시문이 "없으면 칠하지 않습니다"라고만 적혀 있어서, 세션이 쓴 채널로그 2편은 1,000자가 넘는데도 칠이 하나도 없이
 * 나갔고 데브로그도 긴 섹션이 여럿 비어 있었다. 글자가 많은 섹션일수록 어디를 읽을지 짚어 줘야 한다.
 *
 * 보는 것: 한국어 섹션이 LONG_SECTION자 이상인데 `==구절==`(반응 섹션은 `!!구절!!`도)이 없는가,
 * 영어판의 같은 순서 섹션에도 칠이 있는가. "다음 할 것"과 "그 밖의 소식"은 칠하지 않는 섹션이라 보지 않는다.
 *
 *   npx tsx scripts/highlight-gap.ts            # content의 글·리서치 전체
 *   npx tsx scripts/highlight-gap.ts <파일…>    # pre-commit이 올린 글만
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { HIGHLIGHT_RE, plainTerms } from "../lib/term-marker";

/** 이 글자 수부터 칠이 하나 있어야 한다 — 폰에서 여덟 줄 안팎 */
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

/** 칠이 빠진 섹션 이름 — 한국어에 칠이 없거나, 한국어에만 있고 영어판에 없는 곳 */
export function highlightGaps(ko: string, en?: string): string[] {
  const enSecs = en ? sectionsOf(en) : [];
  return sectionsOf(ko).flatMap((s, i) => {
    if (SKIP.test(s.name) || s.length < LONG_SECTION) return [];
    if (!s.marked) return [`${s.name} (${s.length}자)`];
    return enSecs[i] && !enSecs[i].marked ? [`${s.name} 영어판`] : [];
  });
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
    for (const g of highlightGaps(ko, en)) {
      bad++;
      console.error(`${f}: ${g} — 긴 섹션인데 형광펜(==구절==)이 없습니다`);
    }
  }
  if (bad) {
    console.error(`기준은 .claude/skills/plain-meaning "형광펜"`);
    process.exit(1);
  }
  console.log(`형광펜 검사 통과 — ${files.length}편`);
}
