"use client";
/**
 * 데브로그 피드 — ProjectFilter(쇼츠와 공용). 전부 보여 준다.
 *
 * 10편씩 끊어 "이전 글 N편 더"로 열던 것을 걷어냈다. 글은 하루 한 편이라 한 해가 쌓여도 수백 줄이고, 필터가
 * 이미 프로젝트별로 줄여 준다. 버튼 뒤에 숨은 글은 검색·스크롤 어느 쪽에서도
 * 없는 글이었다.
 */
import { useState } from "react";
import { useProjectFilter } from "@/lib/use-project-filter";
import { useLang } from "./lang";
import { SourceFilter, GROUP_ORDER, groupValue, type SourceGroup } from "./source-filter";
import { EmptyState, FailMark, SectionHeader, ShortMark, XMark } from "./ui";

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden className="flex-none" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="10" r="7" />
      <path d="M21 21l-6-6" />
    </svg>
  );
}
import { DevlogTimelineEntry } from "./vibelog";
import { postPath } from "@/lib/post-id";
import { fmtDate, humanizeLastActive } from "@/lib/format";
import { HiddenChip, usePrivate, type HiddenBy } from "./private-data";

export interface FeedItem {
  repo: string;
  date: string;
  dateLabel: string; // "2026-09-14 · 일"
  dateLabelEn?: string;
  title: string;
  titleEn?: string;
  summary?: string;
  summaryEn?: string;
  commits?: number;
  hasFail: boolean;
  hasShort: boolean;
  intro?: boolean;
  /** 관리자 화면의 숨긴 글 — "숨김" 칩, 주소는 /private/p/… */
  hiddenBy?: HiddenBy;
  until?: string;
  href?: string;
}

export interface FeedProject {
  slug: string;
  name: string;
  nameEn?: string;
  /** 출처 구분 — 로그 목록의 거르기가 이것으로 묶는다 */
  group: SourceGroup;
  status: string;
  lastActive: string;
  lastActiveEn?: string;
}

export function FeedClient({
  items: publicItems,
  projects: publicProjects,
}: {
  items: FeedItem[];
  projects: FeedProject[];
}) {
  const { lang } = useLang();
  const en = lang === "en";
  // 관리자에게는 숨긴 프로젝트의 글과 칩을 섞는다 (components/private-data.tsx)
  const priv = usePrivate();
  const items: FeedItem[] = priv
    ? [
        ...publicItems,
        ...priv.devlogs.map((d) => ({
          repo: d.repo,
          date: d.date,
          dateLabel: fmtDate(d.date),
          dateLabelEn: fmtDate(d.date, "en"),
          title: d.title,
          titleEn: d.titleEn,
          summary: d.summary,
          summaryEn: d.summaryEn,
          commits: d.commits,
          hasFail: Boolean(d.hasFail),
          hasShort: Boolean(d.short),
          intro: d.intro,
          hiddenBy: d.hiddenBy,
          ...(d.until ? { until: d.until } : {}),
          href: d.href,
        })),
      ].sort((a, b) => b.date.localeCompare(a.date))
    : publicItems;
  const projects: FeedProject[] = priv
    ? [
        ...publicProjects,
        ...priv.projects.map((p) => ({
          slug: p.slug,
          name: p.name,
          ...(p.nameEn ? { nameEn: p.nameEn } : {}),
          group: "project" as const,
          status: p.status,
          lastActive: humanizeLastActive(p.lastActivity),
          lastActiveEn: humanizeLastActive(p.lastActivity, "en"),
        })),
        // 공개 전 채널 — 홈 "채널" 칸과 글 머리의 채널 이름이 ?project=<채널>로 온다
        ...(priv.channels ?? []).map((c) => ({
          slug: c.slug,
          name: c.name,
          group: "channel" as const,
          status: "building",
          lastActive: humanizeLastActive(c.lastDate),
          lastActiveEn: humanizeLastActive(c.lastDate, "en"),
        })),
      ]
    : publicProjects;
  const [filter, pick] = useProjectFilter([...projects.map((p) => p.slug), ...GROUP_ORDER.map(groupValue)]);

  const counts: Record<string, number> = { all: items.length };
  for (const d of items) counts[d.repo] = (counts[d.repo] ?? 0) + 1;
  const groupOf = new Map(projects.map((p) => [p.slug, p.group]));
  // 제목·요약으로 찾기 (12/15) — 67편을 출처로만 거를 수 있어 글을 찾으려면 끝까지 훑어야 했다.
  // 한국어·영어 둘 다에서 찾는다(화면 언어와 다른 말로 기억할 수 있다). 띄어 쓴 낱말은 모두 들어 있어야 한다
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (d: FeedItem) => {
    if (!words.length) return true;
    const hay = [d.title, d.titleEn, d.summary, d.summaryEn].filter(Boolean).join("\n").toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const list = items.filter(
    (d) =>
      (filter === "all" || d.repo === filter || (filter.startsWith("g:") && groupValue(groupOf.get(d.repo) ?? "project") === filter)) &&
      matches(d),
  );
  const proj = projects.find((p) => p.slug === filter);


  return (
    <>
      <SectionHeader level={1}
        title={en ? "Log" : "로그"}
        // 개수는 메뉴 옆 숫자가 이미 말한다. 규칙 문구도 정보 없이 꾸미기만 해서 뺐다
      />
      {/* 넓은 화면은 목록 오른쪽에 거르기 칸을 세로로 둔다 — 가로 칩 한 줄 아래 목록이 왼쪽 절반만 쓰고
          오른쪽이 통째로 비었다 (12/12). 좁은 화면은 목록 위 가로 칩 그대로 */}
      <div className="-mt-6 flex flex-col gap-6 lg:-mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start lg:gap-16">
        <aside className="lg:sticky lg:top-24 lg:order-2 lg:flex lg:flex-col lg:gap-2.5">
          <div className="hidden font-sans text-xs text-muted lg:block">
            {en ? "Filter by source" : "출처로 거르기"}
          </div>
          <SourceFilter
            sources={projects}
            counts={counts}
            value={filter}
            onChange={pick}
            label={en ? "Filter by source" : "출처로 거르기"}
          />
        </aside>
        <div className="min-w-0 lg:order-1">
      <label className="mb-7 flex h-[44px] items-center gap-2.5 rounded-md border border-line bg-bg px-3 text-muted focus-within:border-accent focus-within:shadow-[0_0_0_6px_rgba(94,225,195,0.12)]">
        <SearchIcon />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={en ? "Search titles and summaries" : "제목·요약에서 찾기"}
          aria-label={en ? "Search posts" : "글 찾기"}
          className="h-full min-w-0 flex-1 bg-transparent font-sans text-base field-input text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {words.length > 0 && (
          <span aria-live="polite" className="flex-none font-sans text-xs tabular-nums">
            {en ? `${list.length} found` : `${list.length}편`}
          </span>
        )}
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label={en ? "Clear search" : "찾기 지우기"}
            className="hit -mr-1 flex size-7 flex-none cursor-pointer items-center justify-center rounded-sm hover:text-ink"
          >
            <XMark size={16} />
          </button>
        )}
      </label>
      {list.length === 0 && words.length > 0 ? (
        <EmptyState
          title={en ? `No posts with "${q.trim()}"` : `"${q.trim()}"가 든 글이 없습니다`}
          action={
            <button
              type="button"
              onClick={() => setQ("")}
              className="hit h-8 cursor-pointer rounded-sm border border-line bg-panel2 px-3 text-sm font-bold text-ink transition-opacity duration-150 hover:opacity-85 active:scale-[.98]"
            >
              {en ? "Clear search" : "찾기 지우기"}
            </button>
          }
        />
      ) : list.length === 0 ? (
        <EmptyState
          title={
            proj
              ? en
                ? `No posts for ${proj.name} yet`
                : `${proj.name}에는 아직 글이 없습니다`
              : en
                ? "No posts yet"
                : "아직 글이 없습니다"
          }
          body={
            proj && proj.status === "resting"
              ? en
                ? `No commits since ${proj.lastActiveEn ?? proj.lastActive}.`
                : `${proj.lastActive}부터 커밋이 없습니다.`
              : en
                ? "The first post goes up at 4am after a plan or code lands in the repo."
                : "레포에 기획서나 코드가 올라온 다음 새벽 4시에 첫 글이 나옵니다."
          }
          action={
            <button
              type="button"
              onClick={() => pick("all")}
              className="hit h-8 cursor-pointer rounded-sm border border-line bg-panel2 px-3 text-sm font-bold text-ink transition-opacity duration-150 hover:opacity-85 active:scale-[.98]"
            >
              {en ? "Show all" : "전체 보기"}
            </button>
          }
        />
      ) : (
        <div className="flex flex-col gap-7">
          {list.map((d, i) => (
            <DevlogTimelineEntry
              key={`${d.repo}/${d.date}`}
              href={d.href ?? postPath(d)}
              date={en ? (d.dateLabelEn ?? d.dateLabel) : d.dateLabel}
              repo={d.repo}
              title={en ? (d.titleEn ?? d.title) : d.title}
              summary={en ? (d.summaryEn ?? d.summary) : d.summary}
              last={i === list.length - 1}
              meta={[
                ...(d.hiddenBy ? [{ text: <HiddenChip by={d.hiddenBy} until={d.until} /> }] : []),
                // 소개 글은 커밋 수가 없다 — 대신 무슨 글인지 붙인다
                ...(d.intro ? [{ text: en ? "project intro" : "프로젝트 소개", tone: "soft" as const }] : []),
                ...(d.commits
                  ? [
                      en
                        ? `${d.commits} commit${d.commits === 1 ? "" : "s"}`
                        : `커밋 ${d.commits}`,
                    ]
                  : []),
                ...(d.hasShort
                  ? [{ text: <ShortMark label={en ? "has short" : "쇼츠 있음"} inRow /> }]
                  : []),
                ...(d.hasFail
                  ? [{ text: <FailMark label={en ? "rabbit hole" : "삽질"} inRow /> }]
                  : []),
              ]}
            />
          ))}
        </div>
      )}
        </div>
      </div>
    </>
  );
}
