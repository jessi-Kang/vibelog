"use client";
/**
 * 관리자의 숨긴 것 목록 (app/private/page.tsx) — 종류마다 한 칸, 줄마다 이름·날짜와 숨김 표시(공개 예약이 있으면 그 시각).
 * 줄을 누르면 그것을 숨기고 푸는 페이지(눈 아이콘이 있는 곳)로 간다. 비어 있는 종류는 칸을 두지 않는다.
 */
import Link from "@/components/intent-link";
import { stripHighlights } from "@/lib/term-marker";
import type { ReactNode } from "react";
import { useLang } from "./lang";
import { HiddenChip, usePrivate, type HiddenBy } from "./private-data";
import { Card, EmptyState, SectionHeader } from "./ui";
import { fmtShort } from "@/lib/format";

type Row = { key: string; href: string; title: string; meta?: string; by?: HiddenBy; until?: string };

export function AdminHiddenList() {
  const { lang } = useLang();
  const en = lang === "en";
  const priv = usePrivate();
  if (!priv) {
    return <p className="m-0 font-sans text-sm text-muted">{en ? "Loading" : "불러오는 중"}</p>;
  }
  const t = (ko: string, e?: string) => (en ? (e ?? ko) : ko);
  const day = (iso: string) => fmtShort(iso.slice(0, 10));
  const topicName = (slug: string) => {
    const x = priv.lab?.find((l) => l.slug === slug);
    return x ? t(x.name, x.nameEn) : slug;
  };
  const channelName = (slug: string) => {
    const x = priv.channels?.find((c) => c.slug === slug);
    return x ? t(x.name, x.nameEn) : slug;
  };

  const groups: [string, Row[]][] = [
    [
      t("글", "Posts"),
      priv.devlogs.map((d) => ({ key: d.href, href: d.href, title: t(d.title, d.titleEn), meta: d.dateShort, by: d.hiddenBy, until: d.until })),
    ],
    [
      t("프로젝트", "Projects"),
      priv.projects.map((p) => ({ key: p.slug, href: `/private/projects/${p.slug}`, title: t(p.name, p.nameEn), by: "project" as const })),
    ],
    [
      t("채널", "Channels"),
      (priv.channels ?? []).filter((c) => c.hiddenChannel).map((c) => ({ key: c.slug, href: `/private/channels/${c.slug}`, title: t(c.name, c.nameEn), by: "channel" as const })),
    ],
    [
      t("실험실 주제", "Lab topics"),
      (priv.lab ?? []).filter((l) => l.hiddenTopic).map((l) => ({ key: l.slug, href: `/private/lab/${l.slug}`, title: t(l.name, l.nameEn), by: "lab" as const })),
    ],
    [
      t("쇼츠", "Shorts"),
      priv.shorts.map((s) => ({ key: `${s.repo}/${s.date}`, href: s.href ?? "/shorts", title: s.hook || t(s.title, s.titleEn), meta: fmtShort(s.date), by: s.hiddenBy })),
    ],
    [
      t("채널 게시물", "Channel posts"),
      (priv.hiddenChannelPosts ?? []).map((p, i) => ({
        key: p.permalink ?? `${p.repo}-${i}`,
        href: p.logHref ?? `/channels/${p.repo}/posts`,
        title: channelName(p.repo),
        meta: day(p.postedAt),
        by: "cpost" as const,
      })),
    ],
    [
      t("실험실 메모", "Lab notes"),
      (priv.hiddenLabNotes ?? []).map((n, i) => ({
        key: n.id ?? `${n.repo}-${i}`,
        href: n.logHref,
        title: stripHighlights(t(n.text, n.textEn)).slice(0, 80),
        meta: `${topicName(n.repo)} · ${day(n.at)}`,
        by: "lnote" as const,
      })),
    ],
    [
      t("글이 되기 전 메모·리서치", "Notes and research not in a log yet"),
      Object.entries(priv.labPending ?? {}).flatMap(([slug, p]) => [
        ...p.notes.map((n, i) => ({
          key: n.id ?? `${slug}-n${i}`,
          href: n.logHref ?? `/lab/${slug}/notes`,
          title: stripHighlights(t(n.text, n.textEn)).slice(0, 80),
          meta: `${topicName(slug)} · ${day(n.at)}`,
          by: "lnote" as const,
          until: n.until,
        })),
        ...p.research.map((r) => ({
          key: r.id,
          href: r.href,
          title: t(r.title, r.titleEn),
          meta: `${topicName(slug)} · ${day(r.at)}`,
          by: "research" as const,
        })),
      ]),
    ],
  ];
  const shown = groups.filter(([, rows]) => rows.length > 0);

  if (!shown.length) {
    return (
      <>
        <SectionHeader level={1} title={t("숨긴 것", "Hidden")} />
        <EmptyState title={t("숨긴 것이 없습니다", "Nothing is hidden")} />
      </>
    );
  }
  return (
    <>
      <SectionHeader level={1} title={t("숨긴 것", "Hidden")} />
      {/* 넓은 화면은 두 단으로 위에서부터 차곡차곡 — 두 칸 격자일 때는 짝이 된 묶음의 긴 쪽 높이에 맞춰
          다음 줄이 내려가 짧은 쪽 아래가 크게 비었다 (12/15). 묶음은 단 사이에서 쪼개지 않는다 */}
      <div className="flex flex-col gap-8 lg:block lg:columns-2 lg:gap-x-8">
        {shown.map(([name, rows]) => (
          <section key={name} className="flex min-w-0 break-inside-avoid flex-col gap-3 lg:mb-8 lg:last:mb-0">
            <h2 className="m-0 flex items-baseline gap-2 font-sans text-md font-bold text-ink">
              {name}
              <span className="text-sm font-normal tabular-nums text-muted">{rows.length}</span>
            </h2>
            <Card className="p-0">
              {rows.map((r, i) => (
                <RowLink key={r.key} row={r} first={i === 0} />
              ))}
            </Card>
          </section>
        ))}
      </div>
    </>
  );
}

function RowLink({ row, first }: { row: Row; first: boolean }): ReactNode {
  return (
    <Link
      href={row.href}
      className={`flex min-h-[44px] items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-panel2 ${first ? "" : "border-t border-line"}`}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="line-clamp-2 font-sans text-sm leading-snug text-ink">{row.title}</span>
        {row.meta && <span className="font-sans text-xs tabular-nums text-muted">{row.meta}</span>}
      </span>
      {row.by && <HiddenChip by={row.by} until={row.until} />}
    </Link>
  );
}
