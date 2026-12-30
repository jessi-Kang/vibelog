"use client";
/** 랩로그의 메모 카드 — 글의 오른쪽 칸과 주제 페이지 "메모" 탭이 같이 쓴다 */
import Image from "next/image";
import { stripHighlights } from "@/lib/term-marker";
import { HighlightText } from "@/components/highlight-text";
import Link from "@/components/intent-link";
import { lnoteId } from "@/lib/item-id";
import type { PostMark } from "@/lib/post-video";
import { useLiveHidden } from "./live-hidden";
import { PublishAt, usePrivate } from "./private-data";
import { VisibilityToggle } from "./visibility-toggle";
import { ShareButton, shareNotePath } from "./share";
import { Arrow } from "./ui";
import { ev } from "@/lib/track";

/** 랩로그의 원료 메모 (lib/content.ts LabNoteRef와 같은 모양) */
export interface LabNote {
  id?: string;
  at: string;
  tool?: string;
  task?: string;
  text: string;
  textEn?: string;
  image?: string;
  /** 메모에 캡처가 없어 웹에서 찾아 넣은 그림의 출처 */
  imageCredit?: { name: string; url?: string };
  /** 그림 크기와 글이 가리키는 자리 — 상세 보기가 원래 비율로 그리고 테두리를 얹는다 */
  width?: number;
  height?: number;
  marks?: PostMark[];
  /** 관리자가 이 메모 하나를 숨겼다 — 관리자 자료(app/api/private)에서 온 것만 붙는다 */
  hidden?: boolean;
  /** 아직 공개되지 않은 소스 — 숨김 칩만 붙이고 눈 아이콘은 두지 않는다(공개는 그 소스를 쓴 글이 공개될 때 같이 된다) */
  pending?: boolean;
  /** 공개 예약 — 그 소스를 쓴 글이 검수를 마치고 공개되는 시각 */
  until?: string;
}

/**
 * 하나씩 숨긴 메모 — 방문자에게는 빼고, 관리자에게는 칩을 붙여 남긴다. 방금 숨긴 것(바로 반영 목록)도 같이 본다.
 * 주제 페이지 메모 탭과 글의 오른쪽 칸이 같이 쓴다
 */
export function useShownNotes<T extends LabNote>(topic: string, notes: T[]): T[] {
  const live = useLiveHidden();
  const admin = usePrivate() != null;
  return notes.map((n) => ({ ...n, hidden: Boolean(n.hidden || live.lnote.has(lnoteId(topic, n.id) ?? "")) })).filter((n) => admin || !n.hidden);
}

/** 메모 한 장 — 글의 오른쪽 칸과 주제 페이지 "메모" 탭이 같이 쓴다 */
export function LabNoteCard({
  note: n,
  index,
  en,
  onOpen,
  href,
  topic,
  share = true,
}: {
  note: LabNote;
  index?: number;
  en: boolean;
  onOpen: (src: string, label: string) => void;
  /** 그 메모를 쓴 글 — 주제 페이지에서만 */
  href?: string;
  /** 주제 — 있으면 관리자에게 숨김 눈 아이콘을 그린다 */
  topic?: string;
  /** false면 공유 버튼을 두지 않는다 — 숨긴 글(관리자 화면)의 메모 */
  share?: boolean;
}) {
  const text = en ? (n.textEn ?? n.text) : n.text;
  return (
    <div className="flex h-full flex-col gap-2.5 rounded-md border border-line bg-panel p-3.5">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {index != null && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-panel2 px-1.5 font-mono text-2xs text-ink">{index}</span>
        )}
        {n.tool && <span className="font-sans text-xs font-bold text-ink">{n.tool}</span>}
        {n.hidden && n.until && <PublishAt at={n.until} />}
        <span className="ml-auto font-mono text-2xs tabular-nums text-muted">{new Date(new Date(n.at).getTime() + 9 * 3600_000).toISOString().slice(0, 10)}</span>
        {/* 아이콘만 두어 버튼 칸 안쪽 여백(7px)만큼 오른쪽 끝이 들어가 보였다 — 카드 오른쪽 선에 아이콘을 맞춘다 */}
        <span className="-mr-[7px] flex items-center gap-0.5 hit-pair">
        {share && topic && n.id && !n.pending && !n.hidden && <ShareButton path={shareNotePath(`${topic}/${n.id}`)} />}
        {topic && n.id && <VisibilityToggle kind="lnote" id={`${topic}/${n.id}`} hidden={Boolean(n.hidden)} name={{ ko: stripHighlights(n.text), en: n.textEn && stripHighlights(n.textEn) }} />}
        </span>
      </span>
      <p className="m-0 font-sans text-sm leading-relaxed text-ink-soft"><HighlightText text={text} /></p>
      {n.image && (
        <button
          type="button"
          onClick={() => onOpen(n.image!, text)}
          aria-label={n.imageCredit ? (en ? "View image" : "그림 크게 보기") : en ? "View screenshot" : "캡처 크게 보기"}
          className="relative block aspect-[16/10] w-full cursor-pointer overflow-hidden rounded-sm bg-panel2 p-0 ring-1 ring-line-strong"
        >
          <Image src={n.image} alt="" fill sizes="(min-width: 1024px) 320px, 100vw" className="object-cover object-top" />
        </button>
      )}
      {n.image && n.imageCredit && (
        <span className="-mt-1 font-sans text-2xs text-muted">
          {en ? "Source " : "출처 "}
          {n.imageCredit.url ? (
            <a href={n.imageCredit.url} target="_blank" rel="noopener noreferrer nofollow" className="hit relative underline decoration-line-strong underline-offset-2 transition-colors duration-150 hover:text-ink-soft">
              {n.imageCredit.name}
            </a>
          ) : (
            n.imageCredit.name
          )}
        </span>
      )}
      {href && (
        <Link href={href} {...ev("note-log", href, false)} className="hit relative mt-auto self-start font-sans text-xs text-accent transition-opacity duration-150 hover:opacity-85">
          {en ? "Read the log" : "이 메모로 쓴 글"}<Arrow />
        </Link>
      )}
    </div>
  );
}
