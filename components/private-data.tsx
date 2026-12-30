"use client";
/**
 * 관리자 화면 — 로그인한 관리자에게만 숨긴 프로젝트(topic vibelog-hidden)의 원래 카드·글·쇼츠와
 * 가리지 않은 지난 실행을 끼워 넣는다. 방문자 화면은 미리 만든 그대로다 (app/api/private).
 *
 * 관리자인지는 헤더 종이 이미 묻는 /api/notifications의 admin으로 안다 — 방문자마다 요청을
 * 하나 더 보내지 않으려는 것이다. 한 페이지의 여러 칸이 같은 요청 하나를 나눠 쓴다.
 */
import { useEffect, useState } from "react";
import type { ChannelCard, ChannelPostRef, LabCard, LabNoteRef, Project, RunLog, ShortsMeta } from "@/lib/content";
import type { LabResearchCard, PendingNote } from "@/lib/lab-sources";
import { sharedFetch } from "@/lib/shared-fetch";
import { ownBrowser } from "@/lib/track";
import { fetchNotes } from "./notify-bell";
import { readCache, writeCache } from "@/lib/session-cache";
import { useLang } from "./lang";
import { EyeOff } from "./visibility-toggle";

export interface PrivateDevlog {
  repo: string;
  date: string;
  dateShort: string;
  /** 글이 처음 나온 시각 — 홈 잔디 (12/14) */
  publishedAt?: string;
  title: string;
  titleEn?: string;
  summary?: string;
  summaryEn?: string;
  commits?: number;
  /** 채널로그·랩로그의 원료 수 — 커밋 수 자리에 "소스 N" (lib/source-count.ts) */
  sources?: number;
  intro?: boolean;
  hasFail?: boolean;
  short?: boolean;
  /** 공개 예약 — 검수 중인 랩로그가 이 시각에 공개된다 (lib/lab-sources.ts reviewLogs) */
  until?: string;
  href: string;
  /** 무엇을 숨겨서 안 보이나 — 글 하나, 채널째, 프로젝트째 */
  hiddenBy: HiddenBy;
  /** 채널로그면 그 글이 모은 게시물 — 채널 페이지 게시물 탭·개수에 관리자에게만 더한다 */
  channelPosts?: ChannelPostRef[];
}

/** short·cpost·lnote는 쇼츠·게시물·메모 하나만 숨긴 것 */
export type HiddenBy = "post" | "channel" | "project" | "lab" | "short" | "cpost" | "lnote" | "research";

export interface PrivateData {
  projects: Project[];
  devlogs: PrivateDevlog[];
  shorts: (ShortsMeta & { title: string; titleEn?: string; href?: string; hiddenBy: HiddenBy })[];
  /** 하나씩 숨긴 채널 게시물 — repo는 채널. logHref가 없으면 아직 글에 들어가지 않은 것 */
  hiddenChannelPosts?: (ChannelPostRef & { repo: string; logHref?: string })[];
  /** 하나씩 숨긴 실험실 메모 — repo는 주제 */
  hiddenLabNotes?: (LabNoteRef & { repo: string; logHref: string })[];
  /** 실험실 주제마다 아직 공개된 랩로그에 들어가지 않은 소스 (lib/lab-sources.ts pendingSources) */
  labPending?: Record<string, { notes: PendingNote[]; research: LabResearchCard[] }>;
  /** 공개 전 채널의 홈 "채널" 칸 (lib/channels.ts PUBLIC_CHANNELS) */
  channels?: (ChannelCard & { hiddenChannel?: boolean; visibleLogs?: number })[];
  /** 숨긴 실험실 주제와 글을 숨긴 공개 주제의 칸 — 채널 칸과 같다 */
  lab?: (LabCard & { hiddenTopic?: boolean })[];
  run: RunLog | null;
  /** 앞서 읽어 둔 값 — 새 값을 한 번 더 받는다 (lib/kept.ts) */
  stale?: boolean;
}

let last: PrivateData | null = null;
/** 페이지를 옮겨 다녀도 20초 지난 값은 다시 받는다 — 한 번 받은 값을 탭을 닫을 때까지 쓰던 때는 사이트를 연 뒤
 * 올린 메모가 새로 고치기 전까지 실험실에 나오지 않았다 (12/14) */
const share = sharedFetch<PrivateData | null>(20_000);

const listeners = new Set<(d: PrivateData | null) => void>();

const fetchPrivate = (fresh = false): Promise<PrivateData | null> =>
  fetch(`/api/private${fresh ? "?fresh=1" : ""}`, { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<PrivateData>) : r.status === 404 ? null : last));

function keep(d: PrivateData | null) {
  last = d;
  writeCache("private", d);
}

function load(): Promise<PrivateData | null> {
  return share("private", () =>
    // 관리자로 로그인한 적이 있는 브라우저는 알림 답을 기다리지 않고 바로 묻는다 — 로그아웃했으면 404가 온다 (12/31)
    (ownBrowser() ? Promise.resolve({ admin: true }) : fetchNotes())
      .then((n) =>
        // 알림 요청이 실패했으면(null) 관리자가 아니라고 정하지 않는다 — 앞서 받은 값을 그대로 둔다
        !n
          ? (last ?? readCache<PrivateData>("private"))
          : n.admin
            ? fetchPrivate()
            : null,
      )
      .catch(() => last)
      .then((d) => {
        keep(d);
        if (d?.stale)
          void fetchPrivate(true)
            .then((next) => {
              keep(next);
              for (const l of listeners) l(next);
            })
            .catch(() => {});
        return d;
      }),
  );
}

/** 관리자면 숨긴 내용, 아니면 null (방문자 화면은 그대로). 다시 받는 동안은 앞서 받은 값을 먼저 보여 준다 */
export function usePrivate(): PrivateData | null {
  const [data, setData] = useState<PrivateData | null>(last);
  useEffect(() => {
    let dead = false;
    // 새로 고친 직후 — 받는 동안 방문자 화면이 끼지 않게 이 탭에서 앞서 받은 값을 먼저 그린다 (12/19)
    if (!last) {
      const c = readCache<PrivateData>("private");
      if (c) setData(c);
    }
    void load().then((d) => {
      if (!dead) setData(d);
    });
    listeners.add(setData);
    return () => {
      dead = true;
      listeners.delete(setData);
    };
  }, []);
  return data;
}

/** 숨김 표시 — 지금 방문자에게는 안 보인다는 것을 눈 아이콘 하나로 알린다. 글자 칩("숨긴 글" 등)은 12/15에 모두 아이콘으로 바꿨다 —
 * 숨김·공개 버튼과 같은 눈 모양이라 따로 읽을 말이 없다. 무엇을 숨겨서 그런지는 읽기 도구 이름(aria-label)과 마우스를 올린 설명에 남긴다 */
const HIDDEN_LABEL: Record<HiddenBy, { ko: string; en: string }> = {
  post: { ko: "숨긴 글", en: "hidden post" },
  channel: { ko: "숨긴 채널", en: "hidden channel" },
  project: { ko: "숨긴 프로젝트", en: "hidden project" },
  lab: { ko: "숨긴 주제", en: "hidden topic" },
  short: { ko: "숨긴 쇼츠", en: "hidden short" },
  cpost: { ko: "숨긴 게시물", en: "hidden post" },
  lnote: { ko: "숨긴 메모", en: "hidden note" },
  research: { ko: "숨긴 리서치", en: "hidden research" },
};

/**
 * 공개 예약 시각 — 한국 시각으로 (밤 실행·인식 배치가 한국 시각으로 돈다). 랩로그는 발행 뒤 24시간 검수하고
 * 공개되고, 그 글이 쓴 메모·리서치도 같이 공개된다 (12/13). 상태 칩을 따로 두지 않고 숨김 칩 옆에 시각만 붙인다
 */
export function PublishAt({ at }: { at: string }) {
  const { lang } = useLang();
  const k = new Date(new Date(at).getTime() + 9 * 3600_000);
  const md = `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
  const h = k.getUTCHours();
  return <span className="whitespace-nowrap font-sans text-2xs text-muted">{lang === "en" ? `public ${md} ${h}:00 KST` : `${md} ${h}시 공개`}</span>;
}

export function HiddenChip({ by, until }: { by: HiddenBy; until?: string }) {
  const { lang } = useLang();
  const l = HIDDEN_LABEL[by];
  const label = lang === "en" ? l.en : l.ko;
  const icon = (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0 items-center self-center text-muted">
      <EyeOff size={14} />
    </span>
  );
  if (!until) return icon;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      {icon}
      <PublishAt at={until} />
    </span>
  );
}

/** 숨긴 글 수 — "랩로그 3편" 옆에 눈 아이콘과 숫자만 붙인다 (글자 "(숨긴 글 N)"을 대신한다) */
export function HiddenCount({ n }: { n: number }) {
  const { lang } = useLang();
  if (!n) return null;
  const label = lang === "en" ? `${n} hidden` : `숨긴 글 ${n}`;
  return (
    <span role="img" aria-label={label} title={label} className="ml-1.5 inline-flex items-center gap-0.5 align-[-2px] text-muted">
      <EyeOff size={13} />
      <span aria-hidden="true">{n}</span>
    </span>
  );
}
