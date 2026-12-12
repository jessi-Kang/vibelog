"use client";
/**
 * 관리자 화면 — 로그인한 관리자에게만 숨긴 프로젝트(topic vibelog-hidden)의 원래 카드·글·쇼츠와
 * 가리지 않은 지난 실행을 끼워 넣는다. 방문자 화면은 미리 만든 그대로다 (app/api/private).
 *
 * 관리자인지는 머리글 종이 이미 묻는 /api/notifications의 admin으로 안다 — 방문자마다 요청을
 * 하나 더 보내지 않으려는 것이다. 한 페이지의 여러 칸이 같은 요청 하나를 나눠 쓴다.
 */
import { useEffect, useState } from "react";
import type { ChannelCard, ChannelPostRef, LabCard, LabNoteRef, Project, RunLog, ShortsMeta } from "@/lib/content";
import { fetchNotes } from "./notify-bell";
import { useLang } from "./lang";

export interface PrivateDevlog {
  repo: string;
  date: string;
  dateShort: string;
  title: string;
  titleEn?: string;
  summary?: string;
  summaryEn?: string;
  commits?: number;
  prs?: number;
  intro?: boolean;
  hasFail?: boolean;
  short?: boolean;
  href: string;
  /** 무엇을 숨겨서 안 보이나 — 글 하나, 채널째, 프로젝트째 */
  hiddenBy: HiddenBy;
  /** 채널로그면 그 글이 모은 게시물 — 채널 페이지 게시물 탭·개수에 관리자에게만 더한다 */
  channelPosts?: ChannelPostRef[];
}

/** short·cpost·lnote는 쇼츠·게시물·메모 하나만 숨긴 것 */
export type HiddenBy = "post" | "channel" | "project" | "lab" | "short" | "cpost" | "lnote";

export interface PrivateData {
  projects: Project[];
  devlogs: PrivateDevlog[];
  shorts: (ShortsMeta & { title: string; titleEn?: string; href?: string; hiddenBy: HiddenBy })[];
  /** 하나씩 숨긴 채널 게시물 — repo는 채널. logHref가 없으면 아직 글에 들어가지 않은 것 */
  hiddenChannelPosts?: (ChannelPostRef & { repo: string; logHref?: string })[];
  /** 하나씩 숨긴 실험실 메모 — repo는 주제 */
  hiddenLabNotes?: (LabNoteRef & { repo: string; logHref: string })[];
  /** 공개 전 채널의 홈 "채널" 칸 (lib/channels.ts PUBLIC_CHANNELS) */
  channels?: (ChannelCard & { hiddenChannel?: boolean; visibleLogs?: number })[];
  /** 숨긴 실험실 주제와 글을 숨긴 공개 주제의 칸 — 채널 칸과 같다 */
  lab?: (LabCard & { hiddenTopic?: boolean })[];
  run: RunLog | null;
}

let shared: Promise<PrivateData | null> | null = null;

function load(): Promise<PrivateData | null> {
  shared ??= fetchNotes()
    .then((n) =>
      n?.admin
        ? fetch("/api/private", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<PrivateData>) : null))
        : null,
    )
    .catch(() => null);
  return shared;
}

/** 관리자면 숨긴 내용, 아니면 null (방문자 화면은 그대로) */
export function usePrivate(): PrivateData | null {
  const [data, setData] = useState<PrivateData | null>(null);
  useEffect(() => {
    let dead = false;
    void load().then((d) => {
      if (!dead) setData(d);
    });
    return () => {
      dead = true;
    };
  }, []);
  return data;
}

/** "숨김" 칩 — 지금 방문자에게는 안 보인다는 것과, 무엇을 숨겨서 그런지를 알린다.
 * "숨김" 한 낱말만 쓰던 때는 글 목록에서 채널 이름 옆에 붙어 채널이 숨겨진 것처럼 읽혔다 (12/12).
 * 대상 페이지 자신(글·채널·프로젝트 페이지)에서는 눈 아이콘이 상태를 보여 주므로 칩을 두지 않는다 */
const HIDDEN_LABEL: Record<HiddenBy, { ko: string; en: string }> = {
  post: { ko: "숨긴 글", en: "hidden post" },
  channel: { ko: "숨긴 채널", en: "hidden channel" },
  project: { ko: "숨긴 프로젝트", en: "hidden project" },
  lab: { ko: "숨긴 주제", en: "hidden topic" },
  short: { ko: "숨긴 쇼츠", en: "hidden short" },
  cpost: { ko: "숨긴 게시물", en: "hidden post" },
  lnote: { ko: "숨긴 메모", en: "hidden note" },
};

export function HiddenChip({ by }: { by: HiddenBy }) {
  const { lang } = useLang();
  const l = HIDDEN_LABEL[by];
  return (
    <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-xs border border-line-strong px-1.5 py-px font-sans text-2xs font-medium leading-normal text-muted">
      {lang === "en" ? l.en : l.ko}
    </span>
  );
}
