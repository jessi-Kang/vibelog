/**
 * 글 화면 "원료 · git log"의 줄 — 커밋을 PR 제목 아래 묶는다 (12/13, 시안 A안).
 * PR은 작업 한 건이라, PR 제목 한 줄이 그 아래 커밋들이 무슨 일이었는지 말한다.
 * PR은 대부분 스쿼시로 병합돼 main에는 커밋 하나만 남는다 — 그 자리에 PR 제목을 두고
 * PR 브랜치의 원래 커밋(`commits`, scripts/run.ts가 적는다)을 들여 써 펼친다.
 * 원래 커밋이 하나뿐인 PR은 묶지 않고 그 원래 커밋 메시지로 한 줄(+ PR 번호)을 세운다 —
 * 스쿼시 커밋 제목은 PR 제목이라 타입이 빠진 것이 있었다.
 * 묶음은 그 PR의 커밋이 git log에 처음 나온 자리에 선다. PR 제목과 같은 커밋 줄은 펼치지 않는다.
 * 같은 작업이 PR과 main 직접 푸시로 두 번 올라간 날이 있어(12/11), 펼친 커밋과 메시지가
 * 같은 커밋 줄은 다시 세우지 않는다.
 */
export interface PostPull {
  number: number;
  title: string;
  titleEn?: string;
  /** 이 글의 git log에 있는 커밋 (7자리) — 스쿼시면 병합 커밋 하나 */
  shas: string[];
  /** PR 브랜치의 원래 커밋 [sha, 한 줄 메시지, 영어] — 12/13 전 글은 둘 이상일 때만 적혔다 */
  commits?: [string, string, string][];
}

export type GitLogRow =
  | { kind: "commit"; sha: string; msg: string; msgEn?: string; pr?: number }
  | { kind: "pull"; pull: PostPull; count: number; commits: [string, string, string?][] };

const TYPE_RE = /^([a-z]+)(\([^)]*\))?:\s*/;
const PR_TAIL = /\s*\(#(\d+)\)\s*$/;

/** 커밋 제목의 타입(feat·fix …)과 나머지 — 타입이 없으면 type은 "" */
export function splitType(msg: string): { type: string; text: string } {
  const m = msg.match(TYPE_RE);
  return m ? { type: m[1], text: msg.slice(m[0].length) } : { type: "", text: msg };
}

const MERGE_RE = /^(병합|merge):\s*/i;

/**
 * 줄 왼쪽 칸의 단어와 제목 (2027-01-01 시안 B안) — 타입이 없으면 병합 커밋은 merge, 나머지는 commit.
 * 칸을 비우면 제목 앞에 빈칸이 남고, 그 줄만 당기면 섞인 목록에서 제목 시작 자리가 어긋난다.
 */
export function rowLabel(msg: string): { label: string; text: string } {
  const merge = msg.match(MERGE_RE);
  if (merge) return { label: "merge", text: msg.slice(merge[0].length) };
  const { type, text } = splitType(msg);
  return { label: type || "commit", text };
}

/** 목록에 타입·병합·PR 줄이 하나라도 있나 — 없으면(타입 규칙 전 글) 왼쪽 칸을 두지 않고 제목을 당긴다 */
export function hasLabels(rows: GitLogRow[], msgOf: (sha: string, msg: string, msgEn?: string) => string): boolean {
  return rows.some((r) => r.kind === "pull" || rowLabel(msgOf(r.sha, r.msg, r.msgEn)).label !== "commit");
}

/** 스쿼시 커밋 제목 끝의 "(#65)"를 떼어 번호로 */
export function splitPrTail(msg: string): { text: string; pr?: number } {
  const m = msg.match(PR_TAIL);
  return m ? { text: msg.slice(0, m.index), pr: Number(m[1]) } : { text: msg };
}

const bare = (msg: string) => splitType(splitPrTail(msg).text).text.trim();

export function gitLogRows(shas: [string, string][], pulls: PostPull[]): GitLogRow[] {
  type Slot = { row: GitLogRow; shas: string[] };
  const slotOf = new Map<string, Slot>();
  const seen = new Set<string>();
  for (const p of [...pulls].sort((a, b) => a.number - b.number)) {
    const own = shas.filter(([s]) => p.shas.includes(s));
    if (own.length === 0) continue;
    // 앞 PR 브랜치 위에서 이어 만든 PR은 앞 PR 커밋이 딸려 온다 — 번호가 빠른 PR에만 남긴다.
    // 12/13 전 글은 커밋 하나짜리 PR의 원래 커밋을 적지 않아, 그 PR의 main 커밋 제목으로도 거른다
    const inner = (p.commits ?? []).filter(([s, m]) => !seen.has(s) && !seen.has(`m:${bare(m)}`));
    (p.commits ?? []).forEach(([s, m]) => { seen.add(s); seen.add(`m:${bare(m)}`); });
    own.forEach(([, m]) => seen.add(`m:${bare(m)}`));
    let row: GitLogRow;
    const list: [string, string, string?][] = inner.length > 0 ? inner : own.length > 1 ? own : [];
    if (list.length > 1) {
      // PR 제목과 같은 커밋 줄은 머리줄이 이미 말한다
      const kids = list.filter(([, m]) => bare(m) !== bare(p.title));
      row = { kind: "pull", pull: p, count: list.length, commits: kids.length > 0 ? kids : list };
    } else if (list.length === 1 && own.length === 1) {
      row = { kind: "commit", sha: own[0][0], msg: list[0][1], msgEn: list[0][2] || undefined, pr: p.number };
    } else {
      row = { kind: "commit", sha: own[0][0], msg: splitPrTail(own[0][1]).text, pr: p.number };
    }
    const slot = { row, shas: own.map(([s]) => s) };
    for (const s of slot.shas) if (!slotOf.has(s)) slotOf.set(s, slot);
  }
  const rows: GitLogRow[] = [];
  const placed = new Set<Slot>();
  const shown = new Set(
    [...slotOf.values()].flatMap((g) => (g.row.kind === "pull" ? g.row.commits.map((c) => bare(c[1])) : [])),
  );
  for (const [sha, msg] of shas) {
    const slot = slotOf.get(sha);
    if (!slot) {
      if (shown.has(bare(msg))) continue;
      const t = splitPrTail(msg);
      rows.push({ kind: "commit", sha, msg: t.text, ...(t.pr ? { pr: t.pr } : {}) });
      continue;
    }
    if (placed.has(slot)) continue;
    placed.add(slot);
    rows.push(slot.row);
  }
  return rows;
}
