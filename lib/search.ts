/**
 * 사이트 전체 검색의 찾기 — 브라우저에서 돈다 (색인은 lib/search-index.ts).
 * 한국어·일본어는 띄어쓰기로 단어를 구분할 수 없어 글자 그대로 찾는다: 검색어를 띄어쓰기로 나눠, 나눈 말이 모두 한 콘텐츠의
 * 제목·요약·본문·출처 어딘가에 들어 있으면 걸린다. 화면 언어의 판만 본다 — 두 판을 같이 보던 때는 한국어 화면에서 "muse"가
 * 영어 본문의 museum에 걸려 결과 줄에 영어 조각이 섞였다 (12/16). 그 언어 판이 없는 칸만 다른 판을 쓴다.
 */
import type { SearchDoc, SearchKind } from "./search-docs";

export type { SearchDoc, SearchKind };

/** 대소문자·전각·호환 글자를 하나로 — "ＡＩ"와 "ai", 가타카나 반각도 같이 */
export const norm = (s: string) => s.normalize("NFKC").toLowerCase();

// 한글을 치는 중에는 "ㄹ"·"인스ㅌ"처럼 낱자가 먼저 들어온다 — 그대로 찾으면 결과가 0개로 떴다가 바뀌어서 낱자는 빼고 찾는다 (12/16)
const JAMO = /[\u1100-\u11ff\u3131-\u318e]/g;

export function terms(q: string): string[] {
  return [...new Set(norm(q).replace(JAMO, "").split(/\s+/).filter(Boolean))].slice(0, 8);
}

export interface Hit {
  doc: SearchDoc;
  score: number;
  /** 본문에서 찾은 자리 둘레 — 제목·요약에만 걸렸으면 없다 */
  snippet?: string;
}

interface Field {
  text: string;
  weight: number;
}

const fieldsOf = (d: SearchDoc, en: boolean): { title: Field[]; rest: Field[]; body: Field[] } => {
  const pick = (ko: string | undefined, e: string | undefined) => {
    const v = en ? e || ko : ko || e;
    return v ? [v] : [];
  };
  return {
    title: pick(d.t, d.te).map((text) => ({ text, weight: 10 })),
    rest: [...pick(d.s, d.se).map((text) => ({ text, weight: 4 })), ...pick(d.src, d.srcE).map((text) => ({ text, weight: 3 }))],
    body: pick(d.b, d.be).map((text) => ({ text, weight: 1 })),
  };
};

const SNIP = 56;

function snippetAt(text: string, at: number, len: number): string {
  const start = Math.max(0, at - SNIP / 2);
  const end = Math.min(text.length, at + len + SNIP);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

/** 색인 한 줄에 검색어를 대 본다 — 하나라도 못 찾으면 null */
export function match(d: SearchDoc, ts: string[], en: boolean): Hit | null {
  if (!ts.length) return null;
  const f = fieldsOf(d, en);
  const all = [...f.title, ...f.rest, ...f.body];
  const lowered = all.map((x) => norm(x.text));
  let score = 0;
  let snippet: string | undefined;
  for (const t of ts) {
    let best = 0;
    for (let i = 0; i < all.length; i++) {
      const at = lowered[i].indexOf(t);
      if (at < 0) continue;
      // 제목 맨 앞에서 걸리면 조금 더 — 이름으로 찾는 사람이 많다
      const w = all[i].weight + (at === 0 && all[i].weight === 10 ? 3 : 0);
      if (w > best) best = w;
      if (!snippet && all[i].weight === 1) snippet = snippetAt(all[i].text, at, t.length);
    }
    if (!best) return null;
    score += best;
  }
  // 제목·요약에 걸렸으면 본문 조각 대신 요약을 보여 준다
  const titleHit = ts.every((t) => f.title.some((x) => norm(x.text).includes(t)) || f.rest.some((x) => norm(x.text).includes(t)));
  return { doc: d, score, ...(snippet && !titleHit ? { snippet } : {}) };
}

export function search(docs: SearchDoc[], q: string, en: boolean): Hit[] {
  const ts = terms(q);
  if (!ts.length) return [];
  const out: Hit[] = [];
  for (const d of docs) {
    const h = match(d, ts, en);
    if (h) out.push(h);
  }
  return out.sort((a, b) => b.score - a.score || (b.doc.d ?? "").localeCompare(a.doc.d ?? ""));
}

/** 검색어가 든 자리를 나눠 굵게 그릴 수 있게 — [글자, 걸렸나] */
export function marks(text: string, ts: string[]): [string, boolean][] {
  if (!ts.length) return [[text, false]];
  const n = norm(text);
  // NFKC로 길이가 바뀌는 글자(전각 등)가 있으면 자리가 어긋나므로 굵게 하지 않는다
  if (n.length !== text.length) return [[text, false]];
  const on = new Array<boolean>(text.length).fill(false);
  for (const t of ts) for (let at = n.indexOf(t); at >= 0; at = n.indexOf(t, at + t.length)) on.fill(true, at, at + t.length);
  const out: [string, boolean][] = [];
  for (let i = 0; i < text.length; i++) {
    const last = out[out.length - 1];
    if (last && last[1] === on[i]) last[0] += text[i];
    else out.push([text[i], on[i]]);
  }
  return out;
}

/** 거르기 묶음 — 메뉴 갈래와 같은 말로 */
export const GROUPS: { key: string; ko: string; en: string; kinds: SearchKind[] }[] = [
  { key: "post", ko: "글", en: "Posts", kinds: ["devlog", "channellog", "lablog"] },
  { key: "short", ko: "쇼츠", en: "Shorts", kinds: ["short"] },
  { key: "cpost", ko: "게시물", en: "Channel posts", kinds: ["cpost"] },
  { key: "lab", ko: "메모·리서치", en: "Notes & research", kinds: ["note", "research"] },
  { key: "wlog", ko: "작업 기록", en: "Work log", kinds: ["wlog"] },
  { key: "place", ko: "프로젝트·채널", en: "Projects & channels", kinds: ["project", "channel", "topic"] },
];

export const KIND_LABEL: Record<SearchKind, { ko: string; en: string }> = {
  devlog: { ko: "데브로그", en: "Devlog" },
  channellog: { ko: "채널로그", en: "Channel log" },
  lablog: { ko: "랩로그", en: "Lab log" },
  short: { ko: "쇼츠", en: "Short" },
  cpost: { ko: "게시물", en: "Post" },
  note: { ko: "메모", en: "Note" },
  research: { ko: "리서치", en: "Research" },
  wlog: { ko: "작업 기록", en: "Work log" },
  project: { ko: "프로젝트", en: "Project" },
  channel: { ko: "채널", en: "Channel" },
  topic: { ko: "실험실 주제", en: "Lab topic" },
};
