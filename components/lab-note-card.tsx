"use client";
/** 랩로그의 메모 카드 — 글의 오른쪽 칸과 주제 페이지 "메모" 탭이 같이 쓴다 */
import Image from "next/image";
import Link from "next/link";

/** 랩로그의 원료 메모 (lib/content.ts LabNoteRef와 같은 모양) */
export interface LabNote {
  at: string;
  tool?: string;
  task?: string;
  text: string;
  textEn?: string;
  image?: string;
  /** 메모에 캡처가 없어 웹에서 찾아 넣은 그림의 출처 */
  imageCredit?: { name: string; url?: string };
}

/** 메모 한 장 — 글의 오른쪽 칸과 주제 페이지 "메모" 탭이 같이 쓴다 */
export function LabNoteCard({
  note: n,
  index,
  en,
  onOpen,
  href,
}: {
  note: LabNote;
  index?: number;
  en: boolean;
  onOpen: (src: string, label: string) => void;
  /** 그 메모를 쓴 글 — 주제 페이지에서만 */
  href?: string;
}) {
  const text = en ? (n.textEn ?? n.text) : n.text;
  return (
    <div className="flex h-full flex-col gap-2.5 rounded-md border border-line bg-panel p-3.5">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {index != null && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-panel2 px-1.5 font-mono text-2xs text-ink">{index}</span>
        )}
        {n.tool && <span className="font-sans text-xs font-bold text-ink">{n.tool}</span>}
        {n.task && <span className="font-sans text-xs text-muted">{n.task}</span>}
        <span className="ml-auto font-mono text-2xs tabular-nums text-muted">{n.at.slice(5, 10).replace("-", ".")}</span>
      </span>
      <p className="m-0 font-sans text-sm leading-relaxed text-ink-soft">{text}</p>
      {n.image && (
        <button
          type="button"
          onClick={() => onOpen(n.image!, text)}
          aria-label={n.imageCredit ? (en ? "View image" : "그림 크게 보기") : en ? "View screenshot" : "캡처 크게 보기"}
          className="relative block aspect-[16/10] w-full cursor-pointer overflow-hidden rounded-sm bg-panel2 p-0"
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
        <Link href={href} className="hit relative mt-auto self-start font-sans text-xs text-accent transition-opacity duration-150 hover:opacity-85">
          {en ? "Read the log →" : "이 메모로 쓴 글 →"}
        </Link>
      )}
    </div>
  );
}
