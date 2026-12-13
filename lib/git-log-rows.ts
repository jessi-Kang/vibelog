/**
 * 글 화면 "원료 · git log"의 줄 — 커밋을 PR 제목 아래 묶는다 (12/13, 시안 A안).
 * PR은 작업 한 건이라, PR 제목 한 줄이 그 아래 커밋들이 무슨 일이었는지 말한다.
 * PR은 대부분 스쿼시로 병합돼 main에는 커밋 하나만 남는다 — 그 자리에 PR 제목을 두고
 * PR 브랜치의 원래 커밋(`commits`, scripts/run.ts가 적는다)을 들여 써 펼친다.
 * 원래 커밋이 하나뿐인 PR은 묶지 않고 그 커밋 줄 그대로 둔다.
 * 묶음은 그 PR의 커밋이 git log에 처음 나온 자리에 선다.
 * 같은 작업이 PR과 main 직접 푸시로 두 번 올라간 날이 있어(12/11), 펼친 커밋과 메시지가
 * 같은 커밋 줄은 다시 세우지 않는다.
 */
export interface PostPull {
  number: number;
  title: string;
  titleEn?: string;
  /** 이 글의 git log에 있는 커밋 (7자리) — 스쿼시면 병합 커밋 하나 */
  shas: string[];
  /** PR 브랜치의 원래 커밋 [sha, 한 줄 메시지, 영어] — 둘 이상일 때만 적힌다 */
  commits?: [string, string, string][];
}

export type GitLogRow =
  | { kind: "commit"; sha: string; msg: string }
  | { kind: "pull"; pull: PostPull; commits: [string, string, string?][] };

export function gitLogRows(shas: [string, string][], pulls: PostPull[]): GitLogRow[] {
  const groupOf = new Map<string, { pull: PostPull; commits: [string, string, string?][] }>();
  for (const p of pulls) {
    const own = shas.filter(([s]) => p.shas.includes(s));
    const commits: [string, string, string?][] =
      p.commits && p.commits.length > 1 ? p.commits : own.length > 1 ? own : [];
    if (commits.length < 2 || own.length === 0) continue;
    const g = { pull: p, commits };
    for (const [s] of own) if (!groupOf.has(s)) groupOf.set(s, g);
  }
  const rows: GitLogRow[] = [];
  const placed = new Set<number>();
  const shown = new Set([...groupOf.values()].flatMap((g) => g.commits.map((c) => c[1])));
  for (const [sha, msg] of shas) {
    const g = groupOf.get(sha);
    if (!g) {
      if (!shown.has(msg)) rows.push({ kind: "commit", sha, msg });
      continue;
    }
    if (placed.has(g.pull.number)) continue;
    placed.add(g.pull.number);
    rows.push({ kind: "pull", pull: g.pull, commits: g.commits });
  }
  return rows;
}
