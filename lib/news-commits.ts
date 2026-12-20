/**
 * "그 밖의 소식"의 소식마다 든 커밋 — frontmatter `newsShas: [[sha…]…]` (12/20).
 * 글 화면에서 소식 끝의 커밋 수(_커밋 25개_)를 누르면 그 커밋 제목이 뜬다 (components/commit-peek.tsx).
 * 글 모델이 소식 순서대로 해시를 내고, 파일을 쓸 때 재료에 있는 해시만 남기고 기울임 수를 그 개수로 맞춘다.
 * 순수 함수만 둔다 — 화면(브라우저)도 소식을 나눌 때 쓴다.
 */

const NEWS_HEADING = /^##\s+(그 밖의 소식|other news)\s*$/im;
const KO_COUNT = /_커밋 \d+개_/;
const EN_COUNT = /_\d+ commits?_/;

/** 소식 섹션 본문을 소식(문단) 하나씩으로 나눈다 */
export function newsItems(md: string): string[] {
  return md
    .split(/\n\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** 글 마크다운에서 소식 섹션의 시작·끝 자리 — 없으면 null */
function newsRange(md: string): [number, number] | null {
  const m = NEWS_HEADING.exec(md);
  if (!m) return null;
  const start = m.index + m[0].length;
  const next = md.slice(start).search(/^##\s/m);
  return [start, next === -1 ? md.length : start + next];
}

/** 소식마다 n번째 기울임 수를 해시 개수로 바꾼다 */
function fixCounts(md: string, lists: string[][], en: boolean): string {
  const r = newsRange(md);
  if (!r) return md;
  const items = md.slice(r[0], r[1]).split(/(\n\s*\n)/);
  let k = 0;
  const fixed = items.map((part) => {
    if (!part.trim() || /^\n\s*\n$/.test(part)) return part;
    const n = lists[k++]?.length ?? 0;
    if (!n) return part;
    return en
      ? part.replace(EN_COUNT, `_${n} commit${n === 1 ? "" : "s"}_`)
      : part.replace(KO_COUNT, `_커밋 ${n}개_`);
  });
  return md.slice(0, r[0]) + fixed.join("") + md.slice(r[1]);
}

/**
 * 모델이 낸 소식별 해시를 재료에 맞춘다. 소식 수가 다르면 어느 소식의 것인지 알 수 없어 버린다
 * (그 글에는 말풍선이 없고 커밋 수만 보인다).
 */
export function alignNewsShas(
  ko: string,
  en: string,
  news: string[][] | undefined,
  known: Set<string>,
): { ko: string; en: string; newsShas?: string[][] } {
  const r = newsRange(ko);
  if (!r || !news?.length) return { ko, en };
  const count = newsItems(ko.slice(r[0], r[1])).length;
  if (count !== news.length) return { ko, en };
  const lists = news.map((l) => [...new Set(l.map((s) => s.slice(0, 7)).filter((s) => known.has(s)))]);
  if (lists.every((l) => l.length === 0)) return { ko, en };
  return { ko: fixCounts(ko, lists, false), en: fixCounts(en, lists, true), newsShas: lists };
}

/** frontmatter 값 읽기 — 모양이 틀리면 없는 것으로 */
export function readNewsShas(v: unknown): string[][] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.map((l) => (Array.isArray(l) ? l.filter((s): s is string => typeof s === "string" && /^[0-9a-f]{7}$/.test(s)) : []));
  return out.some((l) => l.length) ? out : undefined;
}
