/**
 * 글 한 편이 몇 개 원료로 쓰였나 (12/22) — 목록과 글 머리의 같은 자리에 데브로그는 "커밋 N",
 * 채널로그·랩로그는 "소스 N"을 둔다. 데브로그에만 수가 있어서 나머지는 얼마나 모아 쓴 글인지 알 수 없었다.
 * 소스는 글 파일(frontmatter)에 적힌 것만 센다 — 채널로그는 게시물·작업 기록·반응 판정, 랩로그는 메모·리서치.
 * 하나씩 숨긴 것은 getDevlogs가 이미 뺀 뒤라 방문자 화면의 수에 들지 않는다.
 */
import type { DevlogEntry } from "./content";

export function sourceCount(d: Pick<DevlogEntry, "channel" | "lab">): number | undefined {
  const n = d.channel
    ? d.channel.posts.length + (d.channel.worklog?.length ?? 0) + (d.channel.reactions?.length ?? 0)
    : d.lab
      ? d.lab.notes.length + (d.lab.research?.length ?? 0)
      : 0;
  return n || undefined;
}

/** 셀 것이 없으면(소개 글 등) undefined — 0을 적지 않고 자리를 비운다 */
export function materialLabel(d: { commits?: number; sources?: number }, en: boolean): string | undefined {
  if (d.commits) return en ? `${d.commits} commit${d.commits === 1 ? "" : "s"}` : `커밋 ${d.commits}`;
  if (d.sources) return en ? `${d.sources} source${d.sources === 1 ? "" : "s"}` : `소스 ${d.sources}`;
  return undefined;
}
