"use client";
/**
 * 프로젝트, 채널, 실험실 목록 페이지 아래의 최근 글 — 그 메뉴의 글만 최신순으로 둔다.
 * 관리자에게는 숨긴 글을 날짜순으로 섞는다 (components/private-data.tsx). 방문자에게는 서버가 만든 목록 그대로다.
 */
import { fmtDate } from "@/lib/format";
import { T } from "./lang";
import { HiddenChip, usePrivate, type HiddenBy } from "./private-data";
import type { SourceGroup } from "./source-filter";
import { Arrow, FailMark, SectionHeader, ShortMark, materialMeta } from "./ui";
import { DevlogTimelineEntry } from "./vibelog";

export interface LatestPost {
  href: string;
  repo: string;
  date: string;
  title: string;
  titleEn?: string;
  summary?: string;
  summaryEn?: string;
  commits?: number;
  sources?: number;
  intro?: boolean;
  short?: boolean;
  hasFail?: boolean;
  hiddenBy?: HiddenBy;
  until?: string;
  thumbs?: { src: string; shape: "cover" | "wide" | "capture" }[];
}

/** 두 열이라 짝수로 둔다 */
const LATEST_MAX = 6;

const TITLE: Record<SourceGroup, { ko: string; en: string }> = {
  project: { ko: "최근 데브로그", en: "Latest devlogs" },
  channel: { ko: "최근 채널로그", en: "Latest channel logs" },
  lab: { ko: "최근 랩로그", en: "Latest lab logs" },
};

export function LatestPosts({
  group,
  items,
  slugs,
  max = LATEST_MAX,
}: {
  group: SourceGroup;
  items: LatestPost[];
  /** 이 메뉴에 있는 것들의 slug — 글 하나만 숨긴 것을 관리자 목록에 넣을 때 어느 메뉴의 글인지 안다 */
  slugs: string[];
  max?: number;
}) {
  const priv = usePrivate();
  let list = items;
  if (priv) {
    const own = { project: priv.projects, channel: priv.channels ?? [], lab: priv.lab ?? [] }[group];
    const mine = new Set([...slugs, ...own.map((x) => x.slug)]);
    list = [...items, ...priv.devlogs.filter((d) => mine.has(d.repo))].sort((a, b) => b.date.localeCompare(a.date));
  }
  list = list.slice(0, max);
  if (list.length === 0) return null;
  const metaOf = (d: LatestPost) => [
    ...(d.hiddenBy ? [{ text: <HiddenChip by={d.hiddenBy} until={d.until} /> }] : []),
    ...(d.intro ? [{ text: <T ko="프로젝트 소개" en="project intro" />, tone: "soft" as const }] : []),
    ...materialMeta(d),
    ...(d.short ? [{ text: <T ko={<ShortMark label="쇼츠 있음" inRow />} en={<ShortMark label="has short" inRow />} /> }] : []),
    ...(d.hasFail ? [{ text: <T ko={<FailMark label="삽질" inRow />} en={<FailMark label="rabbit hole" inRow />} /> }] : []),
  ];
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader
        title={<T {...TITLE[group]} />}
        aside={<><T ko="전체" en="all" /><Arrow /></>}
        href={`/log?project=g:${group}`}
      />
      <div className="grid grid-cols-1 gap-x-8 gap-y-7 border-t border-line pt-6 md:grid-cols-2 lg:gap-x-12">
        {list.map((d) => (
          <DevlogTimelineEntry
            key={`${d.repo}/${d.date}`}
            href={d.href}
            date={<T ko={fmtDate(d.date)} en={fmtDate(d.date, "en")} />}
            repo={d.repo}
            title={<T ko={d.title} en={d.titleEn ?? d.title} />}
            summary={d.summary && <T ko={d.summary} en={d.summaryEn ?? d.summary} />}
            thumbs={d.thumbs}
            last
            meta={metaOf(d)}
          />
        ))}
      </div>
    </section>
  );
}
