/**
 * 긴 한 덩어리 글을 화면에서만 문단으로 나눈다 (12/21, 작업 기록 펼친 줄).
 * 받은 기록은 줄바꿈 없이 문장 예닐곱 개가 이어져 와서 읽기 어려웠다. 저장된 원문은 고치지 않는다.
 *
 * - 문장 끝은 마침표·물음표·느낌표 **뒤에 띄어쓰기가 올 때만** 본다 — `optical.js`, `1.5`처럼
 *   점 뒤에 글자가 바로 붙는 파일 이름·숫자는 끊지 않는다. `e.g.`·`vs.` 같은 영어 줄임말도 끊지 않는다.
 * - 문장을 하나씩 떼면 목록처럼 보여서, 문단 하나가 정한 길이를 넘을 때까지 문장을 모은다.
 *   마지막 문단이 너무 짧으면 앞 문단에 붙인다. 짧은 글은 그대로 한 문단이다.
 * - 원문에 줄바꿈이 있으면 그 자리는 그대로 문단을 나눈다.
 */
const ABBR = /(?:^|\s)(?:e\.g|i\.e|vs|etc|cf|approx|Mr|Ms|Dr|No)\.$/i;

export function sentences(text: string): string[] {
  const out: string[] = [];
  const re = /[.?!…](?:["'”’)\]」』]*)\s+/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const end = m.index! + m[0].length;
    const piece = text.slice(last, end).trimEnd();
    if (ABBR.test(piece)) continue;
    out.push(piece);
    last = end;
  }
  const rest = text.slice(last).trim();
  if (rest) out.push(rest);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** 한국어는 120자, 영어는 220자 안팎에서 문단을 나눈다 — 넓은 화면 두세 줄, 폰 네다섯 줄 */
export function paragraphs(text: string, en = /^[\x00-\x7F\s]*$/.test(text.replace(/[「」]/g, ""))): string[] {
  const target = en ? 220 : 120;
  const blocks = text.split(/\n\s*\n|\n/).map((b) => b.trim()).filter(Boolean);
  const out: string[] = [];
  for (const block of blocks) {
    if (block.length < target * 1.5) {
      out.push(block);
      continue;
    }
    const paras: string[] = [];
    let cur = "";
    for (const s of sentences(block)) {
      cur = cur ? `${cur} ${s}` : s;
      if (cur.length >= target) {
        paras.push(cur);
        cur = "";
      }
    }
    if (cur) {
      if (paras.length && cur.length < target * 0.4) paras[paras.length - 1] += ` ${cur}`;
      else paras.push(cur);
    }
    out.push(...paras);
  }
  return out;
}

/**
 * 파일 이름·경로·코드 값(`design-system/principles.js`, `COVER_VDROP`)을 한 덩어리로 — 폰에서 하이픈·빗금 자리에서
 * 갈라져 `design-` / `system/…`로 읽혔다. 32자를 넘는 것은 좁은 화면 폭을 넘을 수 있어 묶지 않는다.
 */
const CODE_RE = /[A-Za-z0-9_][\w-]*(?:[./][\w-]+)+|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/g;

export function codeParts(text: string): { text: string; code?: boolean }[] {
  const out: { text: string; code?: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(CODE_RE)) {
    const t = m[0];
    const codeLike = /[/_]|\.[a-z]{1,5}$/.test(t) && !/^\d+(\.\d+)*$/.test(t);
    if (!codeLike || t.length > 32) continue;
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: t, code: true });
    last = m.index! + t.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
