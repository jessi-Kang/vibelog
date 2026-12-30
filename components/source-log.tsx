"use client";
/**
 * 채널로그·랩로그의 소스 (12/22 시안 A안 + 종류별 묶음) — 데브로그의 커밋 말풍선·git log와 같은 자리, 같은 줄 모양.
 * "소스 9"만으로는 무엇을 모아 쓴 글인지 알 수 없었다.
 *
 * - 글 머리 "소스 N"을 누르면(넓은 화면은 마우스를 올리면) 종류마다 개수와 앞 2개를 띄운다. 커밋과 달리 종류가 섞여 있어
 *   앞에서부터 6줄만 보이면 뒤쪽 종류가 빠진다.
 * - 글 아래 "원료 · source log"는 종류마다 숫자 칸을 나란히 두고, 누른 칸의 목록 하나만 아래에 펼친다(채널로그만). 랩로그는 메모와 리서치가 글 옆 칸에
 *   이미 있어 말풍선 끝 줄이 그 칸으로 간다.
 * - 반응 줄은 값을 맨 앞에 크게 두고 게시물 제목을 보조로 둔다. 나머지 종류는 제목이 곧 내용이라 제목이 앞선다.
 * - 줄을 누르면 게시물은 팝업, 작업 기록은 작업 기록 탭의 그 줄, 반응은 글의 반응 섹션으로 간다.
 */
import { useState } from "react";
import Link from "@/components/intent-link";
import { captionTitle } from "@/lib/caption-title";
import { metricLabel } from "@/lib/channel-insights";
import type { ChannelReaction } from "@/lib/content";
import { plainTerms, stripHighlights } from "@/lib/term-marker";
import { ev, track } from "@/lib/track";
import { WORKLOG_TYPE_LABEL, type WorklogItem } from "@/lib/worklog";
import { Peek } from "./commit-peek";
import { PhraseText } from "./phrase-text";
import { cap, fmtVal } from "./reaction-cards";
import { Card, ChevronDown, TailSpace } from "./ui";

const PEEK_ROWS = 2;
const PAGE = 10;

interface SourceRow {
  id: string;
  /** 왼쪽 칸 — git log의 커밋 타입 자리 */
  kind?: string;
  tone?: string;
  text: string;
  /** 글 끝에 작게 붙는 날짜·번호·값 */
  tail: string;
  href?: string;
  onOpen?: () => void;
  /** 반응 — 값이 이 줄의 내용이라 맨 앞에 크게 두고 게시물 제목은 아래에 작게 둔다 */
  metric?: { value: string; name: string };
}
export interface SourceGroup {
  key: string;
  name: string;
  rows: SourceRow[];
}

const md = (at: string) => {
  const d = new Date(new Date(at).getTime() + 9 * 3600_000);
  return Number.isNaN(d.getTime()) ? "" : `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};
/** 첫 문장 — 작업 기록과 메모는 커밋 제목 같은 한 줄이 따로 없다 */
const firstSentence = (s: string) => stripHighlights(plainTerms(s)).split(/(?<=[.?!])\s/)[0].trim();

export function sourceGroups({
  en,
  posts,
  worklog,
  reactions,
  notes,
  research,
}: {
  en: boolean;
  posts: { kind: string; text: string; n?: number; at: string; onOpen?: () => void }[];
  worklog: (WorklogItem & { href: string })[];
  reactions: ChannelReaction[];
  notes: { id?: string; at: string; text: string; textEn?: string }[];
  research: { id: string; at: string; title: string; titleEn?: string }[];
}): SourceGroup[] {
  const groups: SourceGroup[] = [
    {
      key: "posts",
      name: en ? "Posts" : "게시물",
      rows: posts.map((p, i) => ({
        id: `p${i}`,
        kind: p.kind,
        text: captionTitle(p.text),
        tail: [p.n ? `#${p.n}` : "", md(p.at)].filter(Boolean).join(" · "),
        onOpen: p.onOpen,
      })),
    },
    {
      key: "worklog",
      name: en ? "Work log" : "작업 기록",
      rows: worklog.map((w) => ({
        id: w.key,
        kind: w.type ? WORKLOG_TYPE_LABEL[w.type][en ? "en" : "ko"] : undefined,
        tone: w.type === "fix" ? "text-warn" : w.type === "feat" ? "text-accent" : undefined,
        text: firstSentence((en && w.textEn) || w.text),
        tail: md(w.at),
        href: w.href,
      })),
    },
    {
      key: "reactions",
      name: en ? "Reactions" : "반응",
      rows: reactions.map((r, i) => {
        const m = r.metrics[0];
        return {
          id: `r${i}`,
          kind: r.platform === "youtube" ? (r.type === "reel" ? (en ? "Short" : "쇼츠") : en ? "Video" : "영상") : r.type === "reel" ? (en ? "Reel" : "릴스") : en ? "Photo" : "사진",
          text: captionTitle((en && r.captionEn) || r.caption),
          tail: md(r.postedAt),
          metric: m && { value: fmtVal(m, m.value, en), name: cap(metricLabel(m.key, r.type, en ? "en" : "ko", r.platform)) },
          href: "#s-reaction",
        };
      }),
    },
    {
      key: "notes",
      name: en ? "Notes" : "메모",
      rows: notes.map((n, i) => ({ id: n.id ?? `n${i}`, text: firstSentence((en && n.textEn) || n.text), tail: md(n.at) })),
    },
    {
      key: "research",
      name: en ? "Research" : "리서치",
      rows: research.map((r) => ({ id: r.id, text: (en && r.titleEn) || r.title, tail: md(r.at) })),
    },
  ];
  return groups.filter((g) => g.rows.length > 0);
}

/** 이름 칸과 글 칸 — 줄마다 부모의 칸 폭을 그대로 쓴다 */
const GRID = "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3";
const GRID_ROW = "col-span-2 grid grid-cols-subgrid items-baseline";

const count = (groups: SourceGroup[]) => groups.reduce((n, g) => n + g.rows.length, 0);

/** 왼쪽 칸 — 폭은 그 목록에서 가장 긴 이름에 맞춘다(목록 격자). 폭을 "새로 만듦"에 맞춰 두면 "릴스" 옆이 비어 보였다 (12/28) */
const Kind = ({ row }: { row: SourceRow }) =>
  row.kind ? <span className={`whitespace-nowrap text-xs ${row.tone ?? "text-muted"}`}>{row.kind}</span> : null;

/**
 * 반응 한 줄의 글 칸 — 지표 이름, 그 아래 형식과 게시물 제목. 목록에서는 18px 숫자와 15px 이름의 윗선을 맞춘다.
 * 기준선을 맞추면 숫자가 이름보다 1.5px 위로 솟았다 (12/28). 말풍선은 둘의 크기가 같아 기준선 그대로 둔다.
 */
const MetricText = ({ row, clamp = false }: { row: SourceRow; clamp?: boolean }) => (
  <span className={`flex min-w-0 flex-col gap-0.5 ${clamp ? "" : "relative -top-[1.5px]"}`}>
    <span className={`text-ink-soft ${clamp ? "" : "transition-colors duration-150 group-hover:text-ink"}`}>{row.metric?.name}</span>
    <span className={`text-xs leading-normal text-muted [overflow-wrap:anywhere] ${clamp ? "line-clamp-1" : ""}`}>
      <span className="mr-1.5">{row.kind}</span>
      <PhraseText text={row.text} />
    </span>
  </span>
);

export function SourcePeek({ label, groups, en, onAll }: { label: string; groups: SourceGroup[]; en: boolean; onAll?: () => void }) {
  const total = count(groups);
  return (
    <Peek
      label={label}
      event="sources"
      footer={{
        // 랩로그(onAll 없음)는 source log 칸이 없고 글 옆 메모 칸으로 간다
        text: onAll ? (en ? "Browse by type in source log" : "source log에서 종류별로 보기") : en ? `See all ${total} sources` : `소스 ${total}개 전부 보기`,
        target: "sources", onGo: onAll }}
    >
      {groups.map((g, gi) => (
        <section key={g.key} className={`py-[16px] text-sm font-normal leading-snug ${gi > 0 ? "border-t border-line" : ""}`}>
          <p className="m-0 text-xs font-bold text-ink">
            {g.name} <span className="font-normal tabular-nums text-muted">{g.rows.length}</span>
          </p>
          <ul className={`m-0 mt-[10px] list-none p-0 ${g.rows[0]?.metric ? "gap-y-[14px]" : "gap-y-[10px]"} ${GRID}`}>
            {g.rows.slice(0, PEEK_ROWS).map((r) =>
              r.metric ? (
                <li key={r.id} className={GRID_ROW}>
                  <span className="font-bold tabular-nums text-ink">{r.metric.value}</span>
                  <MetricText row={r} clamp />
                </li>
              ) : (
                <li key={r.id} className={GRID_ROW}>
                  <Kind row={r} />
                  <span className={`line-clamp-2 min-w-0 text-ink-soft [overflow-wrap:anywhere] ${r.kind ? "" : "col-span-2"}`}><PhraseText text={r.text} /></span>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </Peek>
  );
}

/**
 * 위아래 안쪽 여백은 줄 상자가 아니라 글자 끝에서 재서 같다(위아래 15px). 반응 줄은 첫 줄이 18px 숫자,
 * 끝 줄이 12px 글자라 같은 값을 주면 위가 5px 넓었다 (12/28).
 */
function Row({ row, line }: { row: SourceRow; line: boolean }) {
  const cls = `group ${GRID_ROW} min-h-11 w-full text-left text-sm leading-normal ${row.metric ? "pb-[10px] pt-[9px]" : "py-[11.5px]"} ${line ? "border-b border-line" : ""}`;
  const body = row.metric ? (
    <>
      <span className="text-lg font-bold leading-snug tabular-nums text-ink">{row.metric.value}</span>
      <MetricText row={row} />
    </>
  ) : (
    <>
      <Kind row={row} />
      <span className={`min-w-0 text-ink-soft [overflow-wrap:anywhere] ${row.kind ? "" : "col-span-2"} ${row.href || row.onOpen ? "transition-colors duration-150 group-hover:text-ink" : ""}`}>
        <PhraseText text={row.text} />
        <TailSpace />
        <span className="whitespace-nowrap text-xs tabular-nums text-muted">{row.tail}</span>
      </span>
    </>
  );
  if (row.onOpen)
    return (
      <button type="button" onClick={row.onOpen} className={`${cls} cursor-pointer`}>
        {body}
      </button>
    );
  if (row.href?.startsWith("#"))
    return (
      <a href={row.href} className={cls}>
        {body}
      </a>
    );
  if (row.href)
    return (
      <Link href={row.href} {...ev("post-source", row.href)} className={cls}>
        {body}
      </Link>
    );
  return <div className={cls}>{body}</div>;
}

export function SourceLog({ groups, open, setOpen, en }: { groups: SourceGroup[]; open: string | null; setOpen: (key: string | null) => void; en: boolean }) {
  const [all, setAll] = useState<string[]>([]);
  return (
    <section id="sources" className="flex scroll-mt-20 flex-col gap-3.5">
      <h2 className="m-0 text-md font-bold text-ink">{en ? "Raw material · source log" : "원료 · source log"}</h2>
      <div className="flex flex-col gap-2">
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
          {groups.map((g) => {
            const on = open === g.key;
            return (
              <button
                key={g.key}
                type="button"
                aria-label={`${g.name} ${g.rows.length}`}
                aria-expanded={on}
                aria-controls={`sources-${g.key}`}
                onClick={() => {
                  if (!on) track("sources", { how: "fold" });
                  setOpen(on ? null : g.key);
                }}
                className={`group relative flex cursor-pointer flex-col gap-1 rounded-md border px-3.5 pb-[calc(var(--spacing)*3+1px)] pt-[calc(var(--spacing)*3-1px)] text-left transition-colors duration-150 ${on ? "border-accent bg-panel2" : "border-line bg-panel hover:bg-panel2"}`}
              >
                <span className="text-lg font-bold leading-none tabular-nums text-ink">{g.rows.length}</span>
                <span className="whitespace-nowrap text-xs text-ink-soft">{g.name}</span>
                {/* 세로는 칸 가운데, 오른쪽은 왼쪽 글자와 같은 여백 — 아이콘 상자 안 빈자리(3.33px)를 뺀다 */}
                <ChevronDown
                  size={16}
                  className={`absolute right-[calc(var(--spacing)*3.5-3.33px)] top-1/2 -translate-y-1/2 text-muted transition-[transform,color] duration-150 group-hover:text-ink motion-reduce:transition-none ${on ? "rotate-180" : ""}`}
                />
              </button>
            );
          })}
        </div>
        {groups.map((g) => {
          const rows = all.includes(g.key) ? g.rows : g.rows.slice(0, PAGE);
          const more = rows.length < g.rows.length;
          return (
            <div key={g.key} id={`sources-${g.key}`} hidden={open !== g.key}>
              <Card inset className={`px-[18px] ${GRID}`}>
                {rows.map((r, i) => (
                  <Row key={r.id} row={r} line={i < rows.length - 1 || more} />
                ))}
                {more && (
                  <button
                    type="button"
                    onClick={() => setAll([...all, g.key])}
                    className="col-span-2 min-h-11 w-full cursor-pointer text-left text-xs text-accent transition-opacity duration-150 hover:opacity-85"
                  >
                    {en ? `+ show all ${g.rows.length}` : `+ ${g.rows.length}개 전부 보기`}
                  </button>
                )}
              </Card>
            </div>
          );
        })}
      </div>
    </section>
  );
}
