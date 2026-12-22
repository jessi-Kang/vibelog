"use client";
/**
 * 공개된 프로젝트·채널 페이지에 관리자에게만 그 레포의 숨긴 글을 끼워 넣는다 (lib/visibility.ts의 글 숨김).
 * 방문자 페이지는 미리 만들어 두어 숨긴 글이 빠져 있다 — 글을 하나 숨기면 관리자도 그 페이지에서 글을
 * 찾을 수 없었고, 하나뿐인 글을 숨긴 채널은 통째로 비어 보였다 (12/12). 누르면 /private/p/…로 가서
 * "공개하기"를 누를 수 있다.
 */
import { fmtDate } from "@/lib/format";
import { T } from "./lang";
import { materialMeta } from "./ui";
import { DevlogTimelineEntry } from "./vibelog";
import { HiddenChip, usePrivate } from "./private-data";

export function PrivateRepoLogs({ repo }: { repo: string }) {
  const priv = usePrivate();
  const logs = (priv?.devlogs ?? []).filter((d) => d.repo === repo);
  if (logs.length === 0) return null;
  return (
    <div className="flex flex-col gap-7">
      {logs.map((d) => (
        <DevlogTimelineEntry
          key={d.date}
          href={d.href}
          date={<T ko={fmtDate(d.date)} en={fmtDate(d.date, "en")} />}
          title={<T ko={d.title} en={d.titleEn ?? d.title} />}
          summary={d.summary ? <T ko={d.summary} en={d.summaryEn ?? d.summary} /> : undefined}
          last
          meta={[{ text: <HiddenChip by={d.hiddenBy} until={d.until} /> }, ...materialMeta(d)]}
        />
      ))}
    </div>
  );
}
