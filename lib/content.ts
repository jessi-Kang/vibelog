import type { PostPull } from "./git-log-rows";
import { readNewsShas } from "./news-commits";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { PostFigure } from "../scripts/figure-types";
import { cleanCredit, cleanPhotos, cleanVideos, isBlobMedia, type PostCredit, type PostMark, type PostVideo } from "./post-video";
import { firstTermsOnly, plainTerms, termsOnly } from "./term-marker";
import { aliasName, hiddenSlugs, isHiddenProject } from "./hidden-projects";
import { allChannels, platformUrl } from "./channels";
import { allLabTopics } from "./lab";
import { loadResearch } from "./lab-research";
import { aliasesFor, hiddenAliasName } from "./hidden-aliases";
import { isHiddenChannel, isHiddenChannelPost, isHiddenLabNote, isHiddenLabTopic, isHiddenPost, isHiddenResearch, isHiddenShort, isHiddenWorklog } from "./visibility";
import { shortcode } from "./channel-insights";
import { isWorklogType, WORKLOG_KEY, type WorklogItem } from "./worklog";
import type { RunLog } from "./run-log";
import { postPath } from "./post-id";
import { fmtShort as fmtShortDate } from "./format";
import type { ReactionMetric } from "./channel-insights";

const CONTENT_DIR = path.join(process.cwd(), "content");

export type ProjectStatus = "idea" | "building" | "preview" | "live" | "resting";

export interface Project {
  slug: string; // 레포 이름
  /** 프로젝트 식별색 — 파이프라인이 한 번 정하면 바꾸지 않는다 (lib/project-color.ts) */
  color?: string;
  /** 화면에 쓰는 이름 — vibelog.json name > 소개 글이 코드에서 찾은 서비스 이름 > 레포 이름 */
  name: string;
  nameEn?: string;
  /** 소개 글이 코드를 읽고 쓴 프로젝트 설명 한두 문장 — 글 제목 아래에 붙고, 누르면 소개 글로 간다 */
  about?: string;
  aboutEn?: string;
  /** about이 만든 사람이 고친 GitHub 설명에서 왔다 (lib/project-about.ts) */
  aboutFromRepo?: boolean;
  /** 프로젝트 아이콘 (Tabler outline) — 소개 글이 고른다 (lib/project-icon.ts) */
  icon?: import("./project-icon").ProjectIcon;
  description: string;
  /** 파이프라인이 만든 영어 번역 — 없으면 UI가 ko로 폴백 */
  descriptionEn?: string;
  status: ProjectStatus;
  stack: string[];
  repoUrl: string;
  /** 비공개 레포 — 방문자에게 GitHub 링크를 걸지 않는다. 값이 없으면(수집이 아직 적지 않았으면) 모르는 것으로 보고 걸지 않는다 */
  private?: boolean;
  /** 읽는 브랜치 — 기본 브랜치가 아닐 때만 적힌다 (lib/work-branch.ts) */
  branch?: string;
  homepage?: string;
  language?: string;
  lastActivity: string; // ISO date
  /** 마지막 사람 커밋 시각(ISO) — lastActivity는 이 시각의 날짜다 (lib/last-work.ts). 적힌 적이 없으면 비어 있다 */
  lastWorkAt?: string;
  weekCommits?: number; // collect 단계에서 계산
  todayCommits?: number; // 오늘(KST) 커밋 수 — 홈 "오늘 커밋"
  countsDate?: string; // 위 카운트들의 기준 날짜(KST) — 자정 지나면 화면이 0으로 판정
  totalCommits?: number; // 레포 전체 누적 커밋 — 프로젝트 상세
  /** 쇼츠 테마 — topic vibelog-theme-<이름>에서. 없으면 terminal */
  theme?: string;
  /** topic vibelog-hidden — 방문자에게는 이름 대신 "미공개 프로젝트 <alias>" (lib/hidden-projects.ts) */
  hidden?: boolean;
  alias?: string;
  /** 방문자용 익명 카드 — 이름·설명·주소가 없고 누를 수 없다 (getProjectCards) */
  anon?: boolean;
  /** 카드가 가는 곳 — 관리자 화면의 숨긴 프로젝트는 /private/projects/<slug> */
  href?: string;
}

/** 데브로그 본문의 고정 구조 — "뭘 했다 / 왜 / 삽질 포인트 / 다음 할 것" */
/** frontmatter `pulls: [[번호, 제목, 영어 제목, [이 글의 sha…], [[원래 커밋 sha, 메시지, 영어]…]]]` */
function readPulls(v: unknown): PostPull[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((g) =>
    Array.isArray(g) && typeof g[0] === "number" && typeof g[1] === "string" && Array.isArray(g[3])
      ? [
          {
            number: g[0],
            title: g[1],
            ...(g[2] ? { titleEn: String(g[2]) } : {}),
            shas: g[3].map(String),
            ...(Array.isArray(g[4]) && g[4].length > 0
              ? {
                  commits: g[4]
                    .filter((c: unknown): c is unknown[] => Array.isArray(c))
                    .map((c) => [String(c[0]), String(c[1]), c[2] ? String(c[2]) : ""] as [string, string, string]),
                }
              : {}),
          },
        ]
      : [],
  );
}

export interface DevlogSections {
  did?: string;
  why?: string;
  fail?: string;
  next?: string;
  /** 소개 글에만 — "지금까지 만든 것" */
  built?: string;
  /** 그 밖의 소식 — 이야기 하나에 못 담은 큰 작업, 소식마다 두 문장 (docs/post-other-work.html A안) */
  news?: string;
  /** 채널로그에만 — 올린 뒤 7일 값으로 판정한 반응 (scripts/channel-log.ts, 판정은 lib/channel-insights.ts) */
  reaction?: string;
}

export interface DevlogEntry {
  repo: string;
  date: string; // YYYY-MM-DD
  title: string;
  titleEn?: string;
  manual: boolean;
  body: string; // 마크다운 본문 (KR)
  bodyEn?: string; // 영어 번역 — <!-- en --> 구분자 뒤
  sections: DevlogSections; // KR 본문의 섹션 파싱 (실패 시 빈 객체 → body 폴백)
  sectionsEn: DevlogSections;
  /** 그 글이 쓴 소제목 (splitHeading) — 없으면 화면이 정해 둔 말을 쓴다 */
  headings?: SectionHeadings;
  headingsEn?: SectionHeadings;
  /** 실제 삽질이 있는 글인지 — "특별한 삽질은 없었습니다" 류는 false */
  hasFail: boolean;
  /** 글이 처음 나온 시각(ISO) — 홈 잔디가 그 시간 칸을 흰 계열로 칠한다 (12/14, scripts/published-at.ts). 그 전 글은 없다 */
  publishedAt?: string;
  summary?: string; // 목록용 — "뭘 했다" 첫 문장
  summaryEn?: string; // 목록용 — EN 본문 "What I did" 첫 문장
  commits?: number; // 원료 커밋 수 (frontmatter)
  /** 이 글의 커밋이 들어간 PR — 화면의 git log가 커밋 둘 이상인 PR을 제목 아래 묶는다 (scripts/run.ts) */
  pulls?: PostPull[];
  shas?: [string, string][]; // 원료 git log [sha, 한 줄 메시지]
  shasEn?: [string, string][]; // 커밋 메시지 영어 번역 (파이프라인 생성)
  /** "그 밖의 소식"의 소식마다 든 커밋 해시 — 소식 끝 커밋 수의 말풍선 (lib/news-commits.ts) */
  newsShas?: string[][];
  day: number; // 이 레포의 몇 번째 글
  short?: ShortsMeta; // 이 글의 쇼츠 (있으면)
  /** 책 삽화처럼 문단 사이에 들어가는 그림. 검증을 통과한 것만 실린다 */
  figures?: PostFigure[];
  /** 사람이 붙인 영상(<date>.videos.json)과 밤 실행이 고른 사진(<date>.photos.json) — lib/post-video.ts */
  videos?: PostVideo[];
  /** 이 글이 이어 가는 같은 레포 지난 글의 날짜 (frontmatter continues). 그 글이 있을 때만 */
  continues?: string;
  /**
   * 프로젝트 소개 글 (frontmatter intro: true) — 그 프로젝트의 첫 글. 커밋이 아니라 레포
   * 코드를 읽고 쓴다 (scripts/intro.ts). day 번호를 세지 않는다(0): 소개 글을 나중에
   * 넣은 프로젝트는 번호가 밀려, 이미 만든 쇼츠에 박힌 DAY 번호와 어긋나기 때문이다.
   */
  intro?: boolean;
  /** 채널로그 — GitHub 없이 운영하는 채널의 기록으로 쓴 글 (scripts/channel-log.ts). 커밋 대신 게시물이 원료다 */
  channel?: ChannelPostInfo;
  /** 랩로그 — 실험실 주제의 메모로 쓴 글 (scripts/lab-log.ts). 커밋 대신 메모가 원료다 */
  lab?: LabNoteInfo;
}

/** 랩로그의 원료 메모 — 프로젝트 채팅에 남긴 한 줄·사진 (content/lab-notes/<주제>/) */
export interface LabNoteRef {
  /** content/lab-notes/<주제>.json의 id — 메모 하나를 숨길 때 쓴다 */
  id?: string;
  at: string;
  /** 무엇을 쓰다가 남긴 메모인가 (Claude, Codex …) — 적은 것만 */
  tool?: string;
  /** 그 도구로 하던 일 — 메모를 받을 때 대화에서 붙여 둔다 */
  task?: string;
  text: string;
  textEn?: string;
  /** 이 사이트에 올린 사진만 — /media/lab/<주제>/… */
  image?: string;
  /** 웹에서 찾아 넣은 그림의 출처 (캡처가 아닐 때) */
  imageCredit?: PostCredit;
  /** 그림 크기 — 상세 보기가 비율대로 자리를 잡는다 */
  width?: number;
  height?: number;
  /** 글이 가리키는 자리 (그림 크기에 대한 비율) — 메모를 받을 때 그림을 보고 적는다 */
  marks?: PostMark[];
}

/** 랩로그가 쓴 리서치 — 글 머리 정보·소스 칸에 쓰는 요약만 (본문은 lib/lab-research.ts) */
export interface LabResearchRef {
  id: string;
  at: string;
  title: string;
  titleEn?: string;
}

export interface LabNoteInfo {
  notes: LabNoteRef[];
  research?: LabResearchRef[];
  /**
   * 검수가 끝나는 시각 — 랩로그는 발행 뒤 24시간 관리자에게만 보이고(12/13), 1시간마다 도는 인식 배치가
   * 이 시각이 지난 글에서 이 줄을 지워 공개한다 (scripts/lab-release.ts). 값이 있는 동안은 숨긴 글과 같다
   */
  reviewUntil?: string;
}

function parseLab(data: Record<string, unknown>, blob = false): LabNoteInfo | undefined {
  if (typeof data.lab !== "string") return undefined;
  const notes = (Array.isArray(data.notes) ? data.notes : [])
    .filter((n): n is Record<string, unknown> => Boolean(n) && typeof n === "object")
    .map((n) => {
      const image =
        typeof n.image === "string" && (/^\/media\/lab\/[a-z0-9-]+\/[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/.test(n.image) || (blob && isBlobMedia(n.image))) ? n.image : undefined;
      return {
        ...(typeof n.id === "string" && /^[A-Za-z0-9._-]{1,100}$/.test(n.id) ? { id: n.id } : {}),
        at: String(n.at ?? ""),
        ...(typeof n.tool === "string" && n.tool.trim() ? { tool: n.tool.slice(0, 40) } : {}),
        ...(typeof n.task === "string" && n.task.trim() ? { task: n.task.slice(0, 80) } : {}),
        text: String(n.text ?? "").slice(0, 600),
        ...(typeof n.textEn === "string" && n.textEn.trim() ? { textEn: n.textEn.slice(0, 900) } : {}),
        ...(image ? { image } : {}),
        ...(image && cleanCredit(n.imageCredit) ? { imageCredit: cleanCredit(n.imageCredit) } : {}),
      };
    });
  const research = (Array.isArray(data.research) ? data.research : [])
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .filter((r) => typeof r.id === "string" && /^r-[a-z0-9-]{1,80}$/.test(r.id) && typeof r.title === "string")
    .map((r) => ({
      id: String(r.id),
      at: String(r.at ?? ""),
      title: String(r.title).slice(0, 140),
      ...(typeof r.titleEn === "string" && r.titleEn.trim() ? { titleEn: r.titleEn.slice(0, 200) } : {}),
    }));
  const reviewUntil = typeof data.reviewUntil === "string" && !Number.isNaN(Date.parse(data.reviewUntil)) ? data.reviewUntil : undefined;
  return { notes, ...(research.length ? { research } : {}), ...(reviewUntil ? { reviewUntil } : {}) };
}

/** 검수 중인 랩로그 — 방문자에게는 숨긴 글과 같다 */
export const inReview = (e: { lab?: LabNoteInfo }): boolean => Boolean(e.lab?.reviewUntil);

export interface ChannelPostRef {
  postedAt: string;
  /** 그 플랫폼 주소만 남긴다 (lib/channels.ts platformUrl) */
  permalink?: string;
  /** Blob에 떠 둔 이미지 사본 — 이 사이트 저장소 주소만. 릴스면 표지 그림 */
  image?: string;
  /** 릴스(세로 영상)인지 일반 게시물인지 — 보낸 쪽이 알려 준 것만 */
  type?: "reel" | "post";
  /** 릴스 영상 사본 — 이 사이트 저장소 주소만 */
  video?: string;
  /** 여러 장짜리 게시물의 사진 수 (2 이상일 때만) */
  count?: number;
  /** 여러 장짜리 게시물의 사진 사본 전부 — 팝업에서 넘겨 본다. 첫 장이 image다 */
  images?: string[];
  /** 여러 장 게시물의 낱장(영상·사진) — 밤 실행이 인스타에서 받아 둔 것 (scripts/channel-carousel.ts). 있으면 images보다 앞선다 */
  slides?: CarouselSlide[];
  caption: string;
  /** 영어 화면용 캡션 첫 줄 번역 — 원료 칸이 영어로 읽힐 때 쓴다 (git log의 shasEn과 같은 자리) */
  captionEn?: string;
  /** 채널 안 번호 — 그 채널의 모든 채널로그 게시물을 올린 순서로 센 것(숨긴 것 포함, 1부터). 성과 탭의 #번호와 같다 */
  n?: number;
}

/** 반응 섹션 아래 판정 카드 한 장 — 코드가 낸 숫자와 판정 그대로 (frontmatter reactions) */
export interface ChannelReaction {
  platform?: "youtube";
  postedAt: string;
  type: "reel" | "post";
  caption: string;
  captionEn?: string;
  intent?: string;
  intentEn?: string;
  /** 비교에 쓴 같은 형식 앞 게시물 수 — 5개가 안 되면 판정 없이 값만 */
  baseCount: number;
  metrics: ReactionMetric[];
}

export interface ChannelPostInfo {
  platform: string;
  posts: ChannelPostRef[];
  reactions?: ChannelReaction[];
  /** 이 글이 재료로 쓴 작업 기록 (lib/worklog.ts) */
  worklog?: WorklogItem[];
}

/** 글 파일의 작업 기록 — 보낸 쪽이 쓴 문장과 우리 Blob 사본 그림만 */
function parseWorklog(v: unknown): WorklogItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .filter((r) => typeof r.key === "string" && WORKLOG_KEY.test(r.key) && typeof r.text === "string" && !Number.isNaN(Date.parse(String(r.at))))
    .slice(0, 100)
    .map((r) => {
      const str = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.slice(0, n) : undefined);
      const images = (Array.isArray(r.images) ? r.images : []).map(blobImage).filter((u): u is string => Boolean(u)).slice(0, 10);
      const textEn = str(r.textEn, 1500);
      const why = str(r.why, 1500);
      const whyEn = str(r.whyEn, 1500);
      return {
        key: String(r.key),
        at: String(r.at),
        ...(isWorklogType(r.type) ? { type: r.type } : {}),
        text: String(r.text).slice(0, 1500),
        ...(textEn ? { textEn } : {}),
        ...(why ? { why } : {}),
        ...(whyEn ? { whyEn } : {}),
        ...(images.length ? { images } : {}),
      };
    });
}

const METRIC_KEYS = new Set(["skipRate", "avgWatch", "saves1k", "reach", "profileVisits", "subs1k", "views", "avgPct"]);
const VERDICTS = new Set(["good", "same", "bad"]);

function parseReactions(v: unknown): ChannelReaction[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === "object")
    .filter((r) => r.type === "reel" || r.type === "post")
    .slice(0, 20)
    .map((r) => ({
      ...(r.platform === "youtube" ? { platform: "youtube" as const } : {}),
      postedAt: String(r.postedAt ?? ""),
      type: r.type as "reel" | "post",
      caption: String(r.caption ?? "").slice(0, 200),
      ...(typeof r.captionEn === "string" && r.captionEn.trim() ? { captionEn: r.captionEn.slice(0, 300) } : {}),
      ...(typeof r.intent === "string" && r.intent.trim() ? { intent: r.intent.slice(0, 400) } : {}),
      ...(typeof r.intentEn === "string" && r.intentEn.trim() ? { intentEn: r.intentEn.slice(0, 900) } : {}),
      baseCount: typeof r.baseCount === "number" ? r.baseCount : 0,
      metrics: (Array.isArray(r.metrics) ? r.metrics : [])
        .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === "object" && METRIC_KEYS.has(String(m.key)) && typeof m.value === "number")
        .map((m) => ({
          key: m.key as ReactionMetric["key"],
          value: m.value as number,
          ...(typeof m.base === "number" ? { base: m.base } : {}),
          ...(VERDICTS.has(String(m.verdict)) ? { verdict: m.verdict as ReactionMetric["verdict"] } : {}),
        })),
    }));
}

/** 여러 장 게시물의 낱장 하나 — 영상이면 video와 표지 image, 사진이면 image */
export interface CarouselSlide {
  image?: string;
  video?: string;
}

/** content/channel-media/<채널>.json — 게시물 코드별 낱장 (scripts/channel-carousel.ts가 쓴다) */
const carouselCache = new Map<string, Record<string, CarouselSlide[]>>();
function carouselSlides(slug: string, permalink: string | undefined): CarouselSlide[] | undefined {
  const code = permalink?.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];
  if (!code || !/^[a-z0-9-]+$/.test(slug)) return undefined;
  if (!carouselCache.has(slug)) {
    let data: Record<string, CarouselSlide[]> = {};
    try {
      data = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "channel-media", `${slug}.json`), "utf8"));
    } catch {
      // 파일이 없으면 낱장 없음
    }
    carouselCache.set(slug, data);
  }
  const raw = carouselCache.get(slug)?.[code];
  if (!Array.isArray(raw)) return undefined;
  const out = raw
    .map((x) => ({ image: blobImage(x?.image), video: blobImage(x?.video) }))
    .filter((x) => x.image || x.video)
    .map((x) => ({ ...(x.image ? { image: x.image } : {}), ...(x.video ? { video: x.video } : {}) }))
    .slice(0, 20);
  return out.length > 1 ? out : undefined;
}

/** 이미지·영상 사본은 우리 Blob 저장소 주소만 그린다 — 다른 주소는 방문자 접속을 남에게 알리는 추적 그림이 될 수 있다 */
export function blobImage(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.endsWith(".public.blob.vercel-storage.com") ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

function parseChannel(data: Record<string, unknown>): ChannelPostInfo | undefined {
  if (typeof data.platform !== "string" || typeof data.channel !== "string") return undefined;
  const posts = (Array.isArray(data.posts) ? data.posts : [])
    .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
    .map((p) => {
      const permalink = platformUrl(p.permalink);
      const image = blobImage(p.image);
      const video = blobImage(p.video);
      const type: ChannelPostRef["type"] = p.type === "reel" || p.type === "post" ? p.type : undefined;
      const count = typeof p.count === "number" && p.count > 1 ? Math.min(Math.floor(p.count), 20) : undefined;
      const images = (Array.isArray(p.images) ? p.images : []).map(blobImage).filter((u): u is string => Boolean(u)).slice(0, 20);
      return {
        postedAt: String(p.postedAt ?? ""),
        ...(permalink ? { permalink } : {}),
        ...(image ? { image } : {}),
        ...(type ? { type } : {}),
        ...(video ? { video } : {}),
        ...(count ? { count } : {}),
        ...(images.length > 1 ? { images } : {}),
        ...((): { slides?: CarouselSlide[] } => {
          const slides = type === "reel" ? undefined : carouselSlides(String(data.channel), permalink);
          return slides ? { slides } : {};
        })(),
        caption: String(p.caption ?? "").slice(0, 200),
        ...(typeof p.captionEn === "string" && p.captionEn.trim() ? { captionEn: p.captionEn.slice(0, 300) } : {}),
      };
    });
  const reactions = parseReactions(data.reactions);
  const worklog = parseWorklog(data.worklog);
  return { platform: data.platform, posts, ...(reactions.length ? { reactions } : {}), ...(worklog.length ? { worklog } : {}) };
}

export interface ShortsMeta {
  /** 관리자 화면의 숨긴 쇼츠 — 무엇을 숨겼나(글 하나·프로젝트째)를 칩으로, 글 주소는 /private/p/… (components/private-data.tsx) */
  hiddenBy?: "post" | "project" | "short";
  href?: string;
  repo: string;
  date: string;
  template: string;
  hook: string; // 훅 문장 (썸네일용)
  hookKeywords: string[];
  title: string; // 데브로그 제목
  day: number;
  duration?: number; // 초
  /** koSm·enSm: 작게 보는 화면용 540×960 사본 (scripts/small-video.ts) */
  media?: { ko?: string; en?: string; koSm?: string; enSm?: string; poster?: string; posterEn?: string };
}

// 실행 기록 형식은 lib/run-log.ts — 갈래(데브로그·채널로그·랩로그)를 거기서 정한다
export type { RunLog, RunLogLine } from "./run-log";

/* ---------- projects ---------- */

// 숨긴 프로젝트(topic vibelog-hidden, lib/hidden-projects.ts)는 사이트에서 빠진다. 파이프라인 스크립트는
// 시작할 때 includeHiddenProjects()를 불러 전부 본다 — 숨긴 레포도 글은 계속 쌓인다
let showHidden = false;
export function includeHiddenProjects(): void {
  showHidden = true;
}
const visible = (slug: string, all?: boolean) => showHidden || all === true || !isHiddenProject(slug);
/** 채널은 lib/channels.ts의 PUBLIC_CHANNELS에 든 것만 방문자에게 보인다 */
const channelVisible = (slug: string, all?: boolean) => showHidden || all === true || !isHiddenChannel(slug);
/** 실험실 주제는 공개로 시작한다 — 관리자가 주제 페이지에서 숨길 수 있다 (lib/visibility.ts) */
const labVisible = (slug: string, all?: boolean) => showHidden || all === true || !isHiddenLabTopic(slug);
/** all: 숨긴 프로젝트까지 — 관리자 전용 화면(/private, /api/private)만 쓴다 */
export interface ContentOpts {
  all?: boolean;
}

/** 숨긴 프로젝트까지 — 이름이 나오지 않는 숫자(홈 커밋 수·잔디)만 쓴다 */
export function getAllProjects(): Project[] {
  const file = path.join(CONTENT_DIR, "projects.json");
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, "utf8")) as Project[];
}

export function getProjects(opts: ContentOpts = {}): Project[] {
  const file = path.join(CONTENT_DIR, "projects.json");
  if (!fs.existsSync(file)) return [];
  const projects: Project[] = JSON.parse(fs.readFileSync(file, "utf8"));
  // 옛 상태 이름 — 다음 인식이 다시 적기 전까지 resting으로 읽는다
  for (const p of projects) if ((p.status as string) === "paused") p.status = "resting";
  // 마지막 활동은 저장값과 최신 데브로그 날짜 중 더 최근 것 — 오늘 글이
  // 나왔으면 밤 실행을 기다리지 않고도 "오늘 움직임"으로 잡힌다
  const latestPost = new Map<string, string>();
  for (const d of getDevlogs(undefined, opts)) {
    const cur = latestPost.get(d.repo);
    if (!cur || d.date > cur) latestPost.set(d.repo, d.date);
  }
  for (const p of projects) {
    const post = latestPost.get(p.slug);
    if (post && post > p.lastActivity) p.lastActivity = post;
  }
  return projects.filter((p) => visible(p.slug, opts.all)).sort((a, b) =>
    b.lastActivity.localeCompare(a.lastActivity),
  );
}

/**
 * 홈 프로젝트 목록 — 보이는 프로젝트 + 숨긴 프로젝트의 익명 카드. 익명 카드에는 상태·마지막
 * 활동·스택만 남기고 레포 이름이 드러나는 칸(slug·레포 주소·설명·아이콘)을 비운다 — 이 값은
 * 페이지 데이터로 브라우저에 그대로 실린다 (시안 docs/project-status-and-private.html)
 */
export function getProjectCards(): Project[] {
  const shown = getProjects();
  if (showHidden) return shown;
  const anon: Project[] = getAllProjects()
    .filter((p) => isHiddenProject(p.slug))
    .map((p) => {
      const a = p.alias ?? "?";
      return {
        slug: `private-${a.toLowerCase()}`,
        name: aliasName(a),
        nameEn: aliasName(a, true),
        description: "",
        status: (p.status as string) === "paused" ? "resting" : p.status,
        // 스택은 보인다 — 무엇으로 만드는지는 이름 없이도 "만들고 있구나"를 말해 준다 (10/17)
        stack: p.stack ?? [],
        repoUrl: "",
        lastActivity: p.lastActivity,
        // 익명 카드에는 날짜까지만 싣는다
        ...(p.lastWorkAt ? { lastWorkAt: p.lastWorkAt.slice(0, 10) } : {}),
        alias: a,
        anon: true,
      };
    });
  return [...shown, ...anon].sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
}

/** 프로젝트마다 가장 최근 글 하나 — 넓은 카드 오른쪽 칸. 소개 글은 그날 한 일이 아니라 뺀다 */
export function getLatestLogs(): Record<string, { href: string; date: string; dateEn: string; title: string; titleEn?: string }> {
  const latest: ReturnType<typeof getLatestLogs> = {};
  // 목록은 최신순이라 처음 만난 것이 최근이다
  for (const d of getDevlogs()) {
    if (d.intro || d.channel || d.lab || latest[d.repo]) continue;
    latest[d.repo] = { href: postPath(d), date: fmtDate(d.date), dateEn: fmtDate(d.date, "en"), title: d.title, titleEn: d.titleEn };
  }
  return latest;
}

export function getProject(slug: string, opts: ContentOpts = {}): Project | undefined {
  return getProjects(opts).find((p) => p.slug === slug);
}

import { fmtDate } from "./format";
export { DOW, fmtDate, fmtShort, humanizeLastActive } from "./format";

/* ---------- devlogs ---------- */

const SECTION_MAP: Record<string, keyof DevlogSections> = {
  "뭘 했나": "did",
  "뭘 했다": "did",
  왜: "why",
  "삽질 포인트": "fail",
  "다음 할 것": "next",
  "그 밖의 소식": "news",
  "other news": "news",
  // 채널로그 — 올린 뒤 7일 반응
  반응: "reaction",
  reactions: "reaction",
  // 소개 글 (scripts/intro.ts) — 요약은 "어떤 프로젝트인가" 첫 문장에서 나온다
  "어떤 프로젝트인가": "did",
  "누구를 위해, 왜": "why",
  "지금까지 만든 것": "built",
  "what it is": "did",
  "who it's for, and why": "why",
  "what's built so far": "built",
  "what i did": "did",
  why: "why",
  "rabbit holes": "fail",
  "next up": "next",
};

/**
 * 소제목 줄 하나 — "## 뭘 했나 | 게시물 4개를 올렸습니다"처럼 섹션 이름 뒤에 그 글의 소제목이
 * 붙어 있다 (12/12부터). 섹션 이름은 파이프라인·검사기가 섹션을 찾는 표지이고, 화면에는
 * 뒤의 소제목을 그린다. "뭘 했다 / 왜 / 다음 할 것"이 글마다 똑같이 붙어 딱딱했다.
 * 소제목이 없는 글(그 전 글, 소개 글)은 섹션 이름만 있고 화면이 정해 둔 말을 그린다.
 */
export function splitHeading(line: string): { key?: keyof DevlogSections; title?: string } {
  const raw = line.trim();
  const bar = raw.indexOf(" | ");
  const name = (bar === -1 ? raw : raw.slice(0, bar)).trim();
  const key = SECTION_MAP[name.toLowerCase()] ?? SECTION_MAP[name];
  const title = bar === -1 ? "" : raw.slice(bar + 3).trim();
  return { ...(key ? { key } : {}), ...(title ? { title } : {}) };
}

export type SectionHeadings = Partial<Record<keyof DevlogSections, string>>;

export function parseSections(markdown: string): DevlogSections {
  const sections: DevlogSections = {};
  const parts = markdown.split(/^##\s+/m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf("\n");
    if (nl === -1) continue;
    const { key } = splitHeading(part.slice(0, nl));
    if (key) sections[key] = part.slice(nl + 1).trim();
  }
  return sections;
}

/** 글마다 쓴 소제목 — 없는 섹션은 빠진다. 말풍선 표시는 괄호 없이 용어만 남긴다 */
export function parseHeadings(markdown: string): SectionHeadings {
  const out: SectionHeadings = {};
  for (const part of markdown.split(/^##\s+/m).slice(1)) {
    const nl = part.indexOf("\n");
    if (nl === -1) continue;
    const { key, title } = splitHeading(part.slice(0, nl));
    // 모델이 규칙을 어겨도 화면이 깨지지 않게 — 굵게·따옴표·끝 문장부호를 걷고, 너무 길면 정해 둔 말로 둔다
    const clean = title ? termsOnly(title).replace(/\*\*|__|[`"“”]/g, "").replace(/[.。!?！？]+$/, "").trim() : "";
    if (key && clean && clean.length <= 60) out[key] = clean;
  }
  return out;
}


/**
 * 목록·카드의 요약 — 본문 "뭘 했나"의 첫 문장을 쓴다.
 *
 * 문장은 자르지 않고 통째로 넘긴다. 길이는 화면이 정한다 — 목록은 두 줄까지 보이고
 * 넘칠 때만 CSS가 말줄임을 붙인다(components/vibelog.tsx `PostRow`). 글자 수로 자르던
 * 때(55자)는 폭이 남는 데스크톱에서도 문장 가운데에 "…"가 붙었고, 글 모델이 따로 쓴
 * 요약(frontmatter summary)은 완결 문장이라 한 목록에 둘이 섞였다 (12/13).
 */

/** 글자 두 개씩 묶은 조각이 얼마나 겹치나 (0–1). 띄어쓰기·문장부호는 보지 않는다 */
export function bigramOverlap(a: string, b: string): number {
  const grams = (t: string) => {
    const s = t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const out = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) out.set(s.slice(i, i + 2), (out.get(s.slice(i, i + 2)) ?? 0) + 1);
    return out;
  };
  const ga = grams(a);
  const gb = grams(b);
  let both = 0;
  let total = 0;
  for (const [g, n] of ga) {
    both += Math.min(n, gb.get(g) ?? 0);
    total += n;
  }
  for (const n of gb.values()) total += n;
  return total ? (2 * both) / total : 0;
}

/** 요약이 제목을 거의 다시 말하는가 — 이 정도 겹치면 목록에서 같은 말이 두 줄로 보인다 */
const SAME_AS_TITLE = 0.55;

function firstSentence(text?: string, title?: string): string | undefined {
  if (!text) return undefined;
  const plain = text.replace(/\s+/g, " ").trim();
  // 첫 문장이 제목을 거의 그대로 되풀이하면 다음 문장을 요약으로 쓴다. 글 모델은
  // 제목과 "뭘 했나" 첫 문장을 같은 호출에서 쓰는데, 둘 다 "달라진 것 하나"를 말하라고
  // 해서 목록에 "하루 10문제 퀴즈를 끝없이 이어지는 게임으로 바꿨습니다" 아래
  // "하루 10문제 퀴즈를 끝없이 풀 수 있는 게임으로 바꿨습니다."가 붙었다 (10/16)
  const sentences = plain.match(/.{10,}?\.(?=\s|$)/g) ?? [];
  const fresh = title
    ? sentences.find((x) => bigramOverlap(x, title) < SAME_AS_TITLE)
    : undefined;
  return (fresh ?? sentences[0] ?? plain).trim();
}

/** 홈 잔디 재료 — 날짜(KST)별 0~23시 커밋 수. 파이프라인이 매일 밤 쌓는다 */
export function getCommitHours(): Record<string, number[]> {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(CONTENT_DIR, "commit-hours.json"), "utf8"),
    );
  } catch {
    return {}; // 아직 없으면 빈 격자 — 첫 실행 뒤 채워진다
  }
}

/** <date>.figures.json — 없으면 빈 배열. 읽다 실패하면 조용히 없는 셈 친다 */
function readFigures(dir: string, mdFile: string): PostFigure[] {
  const p = path.join(dir, mdFile.replace(/\.mdx?$/, ".figures.json"));
  try {
    const v: unknown = JSON.parse(fs.readFileSync(p, "utf8"));
    return Array.isArray(v) ? (v as PostFigure[]) : [];
  } catch {
    return [];
  }
}

/** <date>.videos.json — 없으면 빈 배열 */
function readVideos(dir: string, mdFile: string): PostVideo[] {
  try {
    return cleanVideos(JSON.parse(fs.readFileSync(path.join(dir, mdFile.replace(/\.mdx?$/, ".videos.json")), "utf8")));
  } catch {
    return [];
  }
}

/** <date>.photos.json — 레포 캡처에서 고른 사진 (scripts/photos.ts). 없으면 빈 배열 */
function readPhotos(dir: string, mdFile: string): PostVideo[] {
  try {
    return cleanPhotos(JSON.parse(fs.readFileSync(path.join(dir, mdFile.replace(/\.mdx?$/, ".photos.json")), "utf8")));
  } catch {
    return [];
  }
}

/**
 * 한 레포의 글 파일을 읽어 고친다. 배포된 서버(production)에서는 content/가 바뀌지 않으므로
 * 한 번 읽은 것을 다시 쓴다 — 글 목록이 필요한 곳(댓글 API 요청마다, 빌드 중 페이지마다)이
 * 부를 때마다 모든 글을 디스크에서 다시 읽고 파싱했다. 밤 파이프라인(tsx, NODE_ENV 없음)과
 * 개발 서버는 실행 중에 글을 쓰므로 캐시하지 않는다.
 */
const repoCache = new Map<string, DevlogEntry[]>();
const cacheContent = process.env.NODE_ENV === "production";

function repoDevlogs(devlogDir: string, r: string): DevlogEntry[] {
  const key = path.join(devlogDir, r);
  const hit = cacheContent ? repoCache.get(key) : undefined;
  if (hit) return hit;
  const entries: DevlogEntry[] = [];
  const dir = path.join(devlogDir, r);
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => /\.mdx?$/.test(f))
    .sort(); // 오래된 순 — day 번호 계산용
  let dayNo = 0;
  files.forEach((f) => {
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    const e = parseDevlogRaw(raw, r, f, { dir, dayNo: dayNo + 1 });
    if (!e.intro) dayNo++;
    entries.push(e);
  });
  if (cacheContent) repoCache.set(key, entries);
  return entries;
}

/**
 * 글 파일 한 편 — dir이 있으면 옆 파일(삽화·영상)도 읽는다. blob: 검수 중인 랩로그는 Blob에 있고 그림도
 * 아직 Blob 주소다 (lib/lab-blob.ts) — 그때만 Blob 그림을 받는다
 */
export function parseDevlogRaw(raw: string, r: string, f: string, opts: { dir?: string; dayNo: number; blob?: boolean }): DevlogEntry {
  {
    const { dir } = opts;
    const { data, content } = matter(raw);
    const intro = data.intro === true;
    const dayNo = opts.dayNo;
    const date = String(data.date ?? f.replace(/\.mdx?$/, ""));
    const [ko, en] = content.split(/<!--\s*en\s*-->/);
    // 같은 용어의 설명 표시([[용어|설명]])는 글에서 처음 한 번만 — 언어마다 따로 센다
    const body = firstTermsOnly(ko.trim());
    const bodyEn = en ? firstTermsOnly(en.trim()) : undefined;
    const sections = parseSections(body);
    const sectionsEn = bodyEn ? parseSections(bodyEn) : {};
    const headings = parseHeadings(body);
    const headingsEn = bodyEn ? parseHeadings(bodyEn) : {};
    const parseShas = (v: unknown): [string, string][] | undefined =>
      Array.isArray(v)
        ? (v
            .filter((s: unknown) => Array.isArray(s) && s.length >= 2)
            .map((s: unknown[]) => [String(s[0]), String(s[1])]) as [
            string,
            string,
          ][])
        : undefined;
    const shas = parseShas(data.shas);
    const shasEn = parseShas(data.shasEn);
    const pulls = readPulls(data.pulls);
    const newsShas = readNewsShas(data.newsShas);
    // 삽화는 사이드카 JSON이다 — SVG를 frontmatter에 넣으면 글이 안 읽힌다.
    // 파이프라인이 검증을 통과한 것만 쓴다 (scripts/figure-types.ts).
    const figures = dir ? readFigures(dir, f) : [];
    // 다이어그램을 나중에 다시 그리면(figures-backfill) 사진과 같은 문단에 놓일 수 있다 — 그때는 사진을 그리지 않는다
    const photos = dir ? readPhotos(dir, f).filter((p) => !figures.some((g) => g.section === p.section && g.after === p.after)) : [];
    // 랩로그는 메모에 붙은 캡처를 frontmatter images로 받아 영상과 같은 자리(문단 사이)에 넣는다
    const videos = [...(dir ? [...readVideos(dir, f), ...photos] : []), ...(typeof data.lab === "string" || typeof data.channel === "string" ? cleanVideos(data.images, { blob: opts.blob || typeof data.channel === "string" }).map((v) => ({ ...v, kind: "image" as const })) : [])];
    const channel = parseChannel(data);
    const lab = parseLab(data, opts.blob);
    return {
      repo: r,
      date,
      title: termsOnly(String(data.title ?? date)),
      ...(data.titleEn ? { titleEn: termsOnly(String(data.titleEn)) } : {}),
      manual: data.manual === true,
      body,
      ...(bodyEn ? { bodyEn } : {}),
      sections,
      sectionsEn,
      ...(Object.keys(headings).length ? { headings } : {}),
      ...(Object.keys(headingsEn).length ? { headingsEn } : {}),
      // 목록의 "삽질" 배지 — 그날 이야기의 중심이 삽질이었나 (글 모델이 정한
      // frontmatter failStory). 전에는 삽질 섹션이 있으면 붙였는데, 형식상 늘
      // 채워져 27편 전부에 붙었다. 값이 없는 글은 안 붙인다.
      hasFail: data.failStory === true,
      ...(typeof data.publishedAt === "string" && !Number.isNaN(new Date(data.publishedAt).getTime()) ? { publishedAt: data.publishedAt } : {}),
      // 요약은 목록·RSS·링크 미리보기 카드에 쓰여 말풍선을 못 띄운다 — 괄호 표기로
      // 글 모델이 따로 쓴 요약(frontmatter summary)이 먼저다 — 제목이 말하지 않은 것을
      // 말하라고 시킨 한 문장이다. 없는 글은 "뭘 했나"에서 제목과 다른 첫 문장을 쓴다
      summary:
        typeof data.summary === "string" && data.summary
          ? plainTerms(data.summary)
          : firstSentence(sections.did && plainTerms(sections.did), String(data.title ?? "")),
      ...(typeof data.summaryEn === "string" && data.summaryEn
        ? { summaryEn: plainTerms(data.summaryEn) }
        : sectionsEn.did
          ? { summaryEn: firstSentence(plainTerms(sectionsEn.did), data.titleEn ? String(data.titleEn) : undefined) }
          : {}),
      ...(typeof data.commits === "number" ? { commits: data.commits } : {}),
      ...(pulls.length ? { pulls } : {}),
      ...(shas ? { shas } : {}),
      ...(shasEn ? { shasEn } : {}),
      ...(newsShas ? { newsShas } : {}),
      ...(figures?.length ? { figures } : {}),
      ...(videos.length ? { videos } : {}),
      ...(typeof data.continues === "string" ? { continues: data.continues } : {}),
      day: intro ? 0 : dayNo,
      ...(intro ? { intro: true } : {}),
      ...(channel ? { channel } : {}),
      ...(lab ? { lab } : {}),
    };
  }
}

/** 글은 두고 그 글이 모은 게시물·메모 가운데 하나씩 숨긴 것만 뺀다 (lib/visibility.ts cpost·lnote) */
function withoutHiddenItems(e: DevlogEntry): DevlogEntry {
  const out = { ...e };
  if (e.channel)
    out.channel = {
      ...e.channel,
      posts: e.channel.posts.filter((p) => !isHiddenChannelPost(e.repo, shortcode(p.permalink))),
      ...(e.channel.worklog ? { worklog: e.channel.worklog.filter((w) => !isHiddenWorklog(e.repo, w.key)) } : {}),
    };
  if (e.lab) {
    const gone = e.lab.notes.filter((n) => isHiddenLabNote(e.repo, n.id));
    if (gone.length) {
      out.lab = { ...e.lab, notes: e.lab.notes.filter((n) => !gone.includes(n)) };
      // 숨긴 메모의 캡처는 본문 문단 사이에서도 뺀다
      const imgs = new Set(gone.map((n) => n.image).filter(Boolean));
      if (e.videos) out.videos = e.videos.filter((v) => !imgs.has(v.src));
    }
  }
  return out;
}

export function getDevlogs(repo?: string, opts: ContentOpts = {}): DevlogEntry[] {
  // 채널로그(content/channel/<slug>/)도 같은 목록에 섞는다 — 홈·피드·글 주소·댓글·RSS가 그대로 쓴다
  // 랩로그(content/lab/<주제>/)도 같다 — 주제 이름이 레포 이름 자리에 들어간다
  const channelDir = path.join(CONTENT_DIR, "channel");
  const labDir = path.join(CONTENT_DIR, "lab");
  const dirs = [path.join(CONTENT_DIR, "devlog"), channelDir, labDir].filter((d) => fs.existsSync(d));
  const names = (dir: string) =>
    (repo ? [repo] : fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)).filter((r) =>
      dir === channelDir ? channelVisible(r, opts.all) : dir === labDir ? labVisible(r, opts.all) : visible(r, opts.all),
    );

  // 얕은 복사 — 아래에서 continues·short를 글마다 고쳐 쓰므로 캐시한 것을 건드리지 않게
  // 관리자가 글 하나만 숨긴 것도 뺀다 (lib/visibility.ts)
  const entries: DevlogEntry[] = dirs.flatMap((dir) =>
    names(dir).flatMap((r) =>
      repoDevlogs(dir, r)
        .filter((e) => showHidden || opts.all === true || (!isHiddenPost(e.repo, e.date) && !inReview(e)))
        .map((e) => (showHidden || opts.all === true ? { ...e } : withoutHiddenItems(e))),
    ),
  );
  const sorted = entries.sort(
    (a, b) => b.date.localeCompare(a.date) || a.repo.localeCompare(b.repo),
  );
  // 이어지는 글은 같은 레포의 더 앞선 글만 — 없는 글이나 뒤의 글을 가리키면 버린다
  for (const e of sorted) {
    if (e.continues && !sorted.some((x) => x.repo === e.repo && x.date === e.continues && x.date < e.date))
      delete e.continues;
  }
  // 게시물 번호 — 글마다 1부터 세면 성과 탭의 #5와 글의 "게시물 1"이 같은 게시물인지 알 수 없었다 (12/15).
  // 숨긴 것까지 세어 숨김을 바꿔도 번호가 밀리지 않게 한다
  const nums = new Map<string, Map<string, number>>();
  const numsOf = (slug: string) => {
    let m = nums.get(slug);
    if (!m) {
      const all = repoDevlogs(channelDir, slug).flatMap((d) => d.channel?.posts ?? []);
      const keys = [...new Set(all.map((p) => p.permalink ?? p.postedAt))];
      const at = new Map(all.map((p) => [p.permalink ?? p.postedAt, p.postedAt]));
      keys.sort((a, b) => (at.get(a) ?? "").localeCompare(at.get(b) ?? ""));
      m = new Map(keys.map((k, i) => [k, i + 1]));
      nums.set(slug, m);
    }
    return m;
  };
  for (const e of sorted) {
    if (!e.channel) continue;
    const m = numsOf(e.repo);
    e.channel = { ...e.channel, posts: e.channel.posts.map((p) => ({ ...p, n: m.get(p.permalink ?? p.postedAt) })) };
  }
  // 쇼츠 연결
  const shorts = getShorts(opts);
  for (const e of sorted) {
    const s = shorts.find((x) => x.repo === e.repo && x.date === e.date);
    if (s) e.short = s;
  }
  return sorted;
}

/**
 * 글을 쓸 때 넘기는 같은 레포의 지난 글 8편 (최근 것부터) — 제목과 "다음 할 것".
 * 글 모델이 이야기가 이어지는지 보고, 이어지면 그 날짜를 continues로 고른다.
 * 10/7 시험에서 이어진 글은 모두 지난 글이 "다음 할 것"에 적어 둔 일을 한 날이었다.
 * 밤 실행(run.ts)과 지난 글 다시 쓰기(devlog-preview.ts)가 같이 쓴다.
 */
export function recentPosts(
  repo: string,
  before: string,
): { date: string; title: string; next?: string }[] {
  return getDevlogs(repo)
    .filter((d) => d.date < before)
    .slice(0, 8)
    .map((d) => ({
      date: d.date,
      title: d.title,
      ...(d.sections.next ? { next: plainTerms(d.sections.next).replace(/\s+/g, " ").slice(0, 300) } : {}),
    }));
}

/** 이 글의 앞(이어 가는 지난 글)과 뒤(이 글을 이어 간 글들) — 글 끝 "이 이야기의 앞뒤" */
export function storyThread(
  post: DevlogEntry,
  all: DevlogEntry[] = getDevlogs(post.repo),
): { prev?: DevlogEntry; next: DevlogEntry[] } {
  const same = all.filter((d) => d.repo === post.repo);
  return {
    prev: post.continues ? same.find((d) => d.date === post.continues) : undefined,
    next: same.filter((d) => d.continues === post.date).sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function getDevlog(repo: string, date: string, opts: ContentOpts = {}): DevlogEntry | undefined {
  return getDevlogs(repo, opts).find((d) => d.date === date);
}

/* ---------- shorts ---------- */

export function getShorts(opts: ContentOpts = {}): ShortsMeta[] {
  const dir = path.join(CONTENT_DIR, "shorts");
  if (!fs.existsSync(dir)) return [];
  const out: ShortsMeta[] = [];
  for (const repo of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!repo.isDirectory() || !visible(repo.name, opts.all)) continue;
    const rdir = path.join(dir, repo.name);
    for (const f of fs.readdirSync(rdir)) {
      if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(f)) continue;
      if (!showHidden && opts.all !== true && (isHiddenPost(repo.name, f.slice(0, 10)) || isHiddenShort(repo.name, f.slice(0, 10)))) continue;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(rdir, f), "utf8"));
        const hookLine = (j.lines ?? []).find(
          (l: { scene: string }) => l.scene === "hook",
        );
        let duration: number | undefined;
        const timingFile = path.join(
          rdir,
          f.replace(".json", ".ko.timing.json"),
        );
        if (fs.existsSync(timingFile)) {
          duration = Math.round(
            JSON.parse(fs.readFileSync(timingFile, "utf8")).duration + 3.5,
          );
        }
        out.push({
          repo: repo.name,
          date: f.slice(0, 10),
          template: String(j.template ?? "ship-it").replace("-", " "),
          hook: hookLine?.ko ?? "",
          hookKeywords: hookLine?.keywords ?? [],
          title: "", // 아래에서 데브로그 제목으로 채움 — 순환 방지용 지연
          day: j.day ?? 1,
          ...(duration ? { duration } : {}),
          ...(j.media ? { media: j.media } : {}),
        });
      } catch {
        // 깨진 JSON은 무시
      }
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** 한 프로젝트의 쇼츠 — 글 제목을 붙여서 (프로젝트 페이지의 쇼츠 탭) */
export function getProjectShorts(repo: string, opts: ContentOpts = {}): ShortsMeta[] {
  const logs = getDevlogs(repo, opts);
  return getShorts(opts)
    .filter((s) => s.repo === repo)
    .map((s) => ({ ...s, title: logs.find((d) => d.date === s.date)?.title ?? `${s.repo} · ${s.date}` }));
}

/* ---------- run log ---------- */

export function getRunLog(opts: ContentOpts = {}): RunLog | null {
  const file = path.join(CONTENT_DIR, "run.json");
  if (!fs.existsSync(file)) return null;
  try {
    const log = JSON.parse(fs.readFileSync(file, "utf8")) as RunLog;
    if (!Array.isArray(log.lines)) return null;
    if (showHidden || opts.all) return log;
    // 숨긴 채널(lib/channels.ts PUBLIC_CHANNELS 밖)을 말하는 줄은 통째로 뺀다 — 채널은 별칭 카드가 없다.
    // 채널 이름이 없는 채널 단계 줄("channel  · 실패")도 공개한 채널이 하나도 없으면 뺀다
    const hiddenCh = hiddenChannelSlugs();
    const noPublicChannel = !allChannels().some((c) => !isHiddenChannel(c.slug));
    const aboutHiddenChannel = (t: string) =>
      hiddenCh.some((s) => t.includes(s)) || (noPublicChannel && /^channel\s/.test(t));
    log.lines = log.lines.filter((l) => !aboutHiddenChannel(l.text) && !(noPublicChannel && l.log === "channel"));
    // 숨긴 프로젝트를 말하는 줄은 남기되 이름을 "미공개 프로젝트 A"로 바꾼다. 글 주소
    // (Anchor/2026-10-17.md)도 날짜까지 통째로 바꾼다 — 주소에 레포 이름이 들어 있다.
    // 화면용 이름 목록(project-name.ts)에는 숨긴 프로젝트가 없으므로 projects.json에서 읽는다
    const all = getAllProjects();
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rules = hiddenSlugs().flatMap((slug) => {
      const p = all.find((x) => x.slug === slug);
      const a = p?.alias ?? "?";
      const names = [slug, p?.name, p?.nameEn].filter((n): n is string => Boolean(n));
      return names
        .sort((x, y) => y.length - x.length)
        .map((n) => ({
          re: new RegExp(`${esc(n)}(?:/\\d{4}-\\d{2}-\\d{2}(?:\\.mdx?)?)?`, "g"),
          ko: aliasName(a),
          en: aliasName(a, true),
        }));
    });
    const mask = (t: string, en: boolean) => rules.reduce((x, r) => x.replace(r.re, en ? r.en : r.ko), t);
    return {
      ...log,
      lines: log.lines.map((l) => ({
        ...l,
        text: mask(l.text, false),
        ...(l.textEn ? { textEn: mask(l.textEn, true) } : {}),
      })),
    };
  } catch {
    return null;
  }
}

/** 그 프로젝트의 소개 글 — 없으면 undefined. 글 제목 아래 프로젝트 설명이 이 글로 간다 */
export function introPost(repo: string, opts: ContentOpts = {}): DevlogEntry | undefined {
  return getDevlogs(repo, opts).find((d) => d.intro);
}

/** 숨긴 채널 — 채널 목록과 content/channel/ 폴더를 합쳐 본다 (목록이 아직 없는 채널도 있다) */
export function hiddenChannelSlugs(): string[] {
  const dir = path.join(CONTENT_DIR, "channel");
  const dirs = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];
  return [...new Set([...allChannels().map((c) => c.slug), ...dirs])].filter(isHiddenChannel);
}

/** 홈 "채널" 칸 — 채널로그가 한 편이라도 있는 채널만 (시안 docs 채널로그 B안) */
export interface ChannelCard {
  slug: string;
  name: string;
  nameEn?: string;
  platform: string;
  /** 지금까지 채널로그가 읽은 게시물 수 */
  posts: number;
  logs: number;
  /** 마지막 채널로그 날짜 */
  lastDate: string;
  /** 마지막 게시물 날짜(KST) — 활동 순 정렬과 "쉬는 채널" 접기의 기준. 글이 되기 전 게시물도 센다 */
  lastPost: string;
  /** 마지막 게시물 시각(ISO) — 홈에서 같은 날 활동한 프로젝트·주제와 순서를 정한다. 익명 카드에는 싣지 않는다 */
  lastAt?: string;
  /** 최근 7일 게시물 수 (빌드 때 셈) */
  weekPosts: number;
  about?: string;
  aboutEn?: string;
  /** 가장 최근 채널로그 — 목록 페이지 오른쪽 칸 */
  latest?: { href: string; date: string; title: string; titleEn?: string };
  /** 숨긴 채널의 별칭 글자 — 방문자 익명 카드와 관리자 카드가 이 글자로 짝을 맞춘다 (lib/hidden-aliases.ts) */
  alias?: string;
  /** 방문자용 익명 카드 — 이름·설명·주소가 없고 누를 수 없다 (getChannelList) */
  anon?: boolean;
}

/** 채널마다 게시물 시각 — 채널로그 글에 든 것 + 아직 글이 되지 않은 것(content/channel-activity.json) */
function channelPostTimesBySlug(opts: ContentOpts = {}): Map<string, string[]> {
  const by = new Map<string, Set<string>>();
  const add = (slug: string, t: string) => {
    if (Number.isNaN(new Date(t).getTime())) return;
    if (!by.has(slug)) by.set(slug, new Set());
    by.get(slug)!.add(t);
  };
  for (const d of getDevlogs(undefined, opts)) if (d.channel) for (const p of d.channel.posts) add(d.repo, p.postedAt);
  const file = path.join(CONTENT_DIR, "channel-activity.json");
  if (fs.existsSync(file)) {
    try {
      const j = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      for (const [slug, list] of Object.entries(j)) {
        if (!Array.isArray(list)) continue;
        for (const t of list) if (typeof t === "string") add(slug, t);
      }
    } catch {
      // 깨진 파일은 무시 — 글에 든 게시물만 센다
    }
  }
  return new Map([...by].map(([k, v]) => [k, [...v].sort()] as const));
}

/** ISO 시각 → KST 날짜 */
function kstDate(iso: string): string {
  return new Date(new Date(iso).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 공개한 채널의 게시물 시각 — 홈 잔디의 밑줄. 채널로그 글에 든 게시물에 더해, 아직 글이 되지 않은
 * 게시물은 밤 실행이 적어 두는 content/channel-activity.json에서 읽는다 (scripts/channel-log.ts)
 */
export function getChannelPostTimes(opts: ContentOpts = {}): string[] {
  const times = new Set<string>();
  for (const d of getDevlogs(undefined, opts)) for (const p of d.channel?.posts ?? []) times.add(p.postedAt);
  const file = path.join(CONTENT_DIR, "channel-activity.json");
  if (fs.existsSync(file)) {
    try {
      const j = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
      for (const [slug, list] of Object.entries(j)) {
        if (!channelVisible(slug, opts.all) || !Array.isArray(list)) continue;
        for (const t of list) if (typeof t === "string" && !Number.isNaN(new Date(t).getTime())) times.add(t);
      }
    } catch {
      // 깨진 파일은 무시 — 글에 든 게시물만 그린다
    }
  }
  return [...times].sort();
}

export function getChannelCards(opts: ContentOpts = {}): ChannelCard[] {
  const logs = getDevlogs(undefined, opts).filter((d) => d.channel);
  const times = channelPostTimesBySlug(opts);
  const today = kstDate(new Date().toISOString());
  const weekStart = new Date(`${today}T00:00:00Z`);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const weekFrom = weekStart.toISOString().slice(0, 10);
  // 글이 없는 채널도 칸에 세운다 — 등록하고 첫 글이 나오기 전 채널이 관리자 화면에서도 통째로 빠졌다 (12/12).
  // 방문자에게 빼는 것은 숨김 여부(channelVisible)로만 정한다. 시험용 test- 채널은 세우지 않는다
  return allChannels()
    .filter((c) => channelVisible(c.slug, opts.all) && !c.slug.startsWith("test-"))
    .map((c) => {
      const mine = logs.filter((d) => d.repo === c.slug);
      const posted = (times.get(c.slug) ?? []).map(kstDate);
      const last = mine[0];
      const lastAt = times.get(c.slug)?.at(-1);
      return {
        slug: c.slug,
        name: c.name,
        ...(c.nameEn ? { nameEn: c.nameEn } : {}),
        platform: c.platform,
        posts: mine.reduce((n, d) => n + (d.channel?.posts.length ?? 0), 0),
        logs: mine.length,
        lastDate: last?.date ?? "",
        lastPost: posted.at(-1) ?? last?.date ?? "",
        ...(lastAt ? { lastAt: new Date(lastAt).toISOString() } : {}),
        weekPosts: posted.filter((d) => d >= weekFrom).length,
        ...(c.about ? { about: c.about } : {}),
        ...(c.aboutEn ? { aboutEn: c.aboutEn } : {}),
        ...(last ? { latest: { href: postPath(last), date: fmtShortDate(last.date), title: last.title, ...(last.titleEn ? { titleEn: last.titleEn } : {}) } } : {}),
      };
    })
    // 같은 날이면 나중에 올린 채널이 앞이다
    .sort((a, b) => b.lastPost.localeCompare(a.lastPost) || (times.get(b.slug)?.at(-1) ?? "").localeCompare(times.get(a.slug)?.at(-1) ?? ""));
}

/** 실험실 목록·홈 "실험실" 칸 — 주제마다. 글이 없는 주제도 보인다 (메모가 모이는 중이라는 것을 보여 준다) */
export interface LabCard {
  slug: string;
  name: string;
  nameEn?: string;
  icon?: string;
  about?: string;
  aboutEn?: string;
  notes: number;
  logs: number;
  lastDate: string;
  /** 마지막 메모를 남긴 날(KST) — 메모가 없으면 마지막 랩로그 날. 프로젝트의 마지막 커밋, 채널의 마지막 게시물과 같은 자리 (12/12) */
  lastNote: string;
  /** 마지막 메모 시각(ISO) — ChannelCard.lastAt과 같다 */
  lastAt?: string;
  /** 최근 7일(오늘 포함) 메모 수 */
  weekNotes: number;
  /** 글을 숨겨 방문자에게 안 보이는 랩로그를 뺀 수 — 관리자 칸에서 숨긴 글 수를 따로 적을 때만 (app/api/private) */
  visibleLogs?: number;
  /** 가장 최근 랩로그 — 실험실 목록 카드의 오른쪽 칸 (채널 목록과 같은 짜임) */
  latest?: { href: string; date: string; title: string; titleEn?: string };
  /** 숨긴 주제의 별칭 글자 (lib/hidden-aliases.ts) */
  alias?: string;
  /** 방문자용 익명 카드 (getLabList) */
  anon?: boolean;
}

/** content/lab-notes/<주제>.json의 메모 시각 — 글이 되기 전 메모도 활동으로 센다 (채널이 글 전 게시물을 세는 것과 같다) */
function labNoteTimes(slug: string, all?: boolean): string[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "lab-notes", `${slug}.json`), "utf8")) as { id?: string; at?: string }[];
    return raw
      .filter((n) => typeof n.at === "string" && (all === true || showHidden || !isHiddenLabNote(slug, n.id ?? "")))
      .map((n) => n.at as string)
      .sort();
  } catch {
    return [];
  }
}

/**
 * 홈 통계 칸의 재료 — 메뉴의 갈래(프로젝트·채널·실험실)마다 원료와 글의 날짜·시각 (12/13).
 * 숫자는 브라우저가 방문한 날 기준 최근 7일로 센다(정적 빌드라 날짜가 굳지 않게). 방문자에게 공개된 것만 —
 * 숨긴 글·채널·주제·메모는 빠지고, 관리자 화면은 components/home-stats.tsx가 숨긴 것을 더한다.
 * 실험실 소스는 공개된 랩로그가 쓴 것만 레포에 있다. 채널 게시물은 받는 즉시 공개라 브라우저가 새 게시물을 더 받는다
 */
export interface RecordTimes {
  /** 글 날짜(KST) — 갈래별 */
  devlogs: string[];
  channelLogs: string[];
  labLogs: string[];
  /** 원료 시각(ISO) */
  posts: string[];
  notes: string[];
  /** 글이 나온 시각(ISO) — 데브로그·채널로그·랩로그 모두. 잔디가 그 칸을 흰 계열로 칠한다 */
  published: string[];
  /** 새 게시물을 받아 올 공개 채널 */
  channels: string[];
}

export function getRecordTimes(): RecordTimes {
  const since = kstDate(new Date(Date.now() - 9 * 86400_000).toISOString());
  const logs = getDevlogs().filter((d) => d.date >= since);
  const notes: string[] = [];
  for (const t of allLabTopics()) {
    if (!labVisible(t.slug)) continue;
    notes.push(...labNoteTimes(t.slug), ...loadResearch(t.slug).filter((r) => !isHiddenResearch(t.slug, r.id)).map((r) => r.at));
  }
  const recent = (iso: string) => kstDate(iso) >= since;
  return {
    devlogs: logs.filter((d) => !d.channel && !d.lab).map((d) => d.date),
    channelLogs: logs.filter((d) => d.channel).map((d) => d.date),
    labLogs: logs.filter((d) => d.lab).map((d) => d.date),
    posts: getChannelPostTimes().filter(recent),
    notes: notes.filter(recent),
    published: logs.flatMap((d) => (d.publishedAt && recent(d.publishedAt) ? [d.publishedAt] : [])),
    channels: allChannels()
      .map((c) => c.slug)
      .filter((slug) => channelVisible(slug) && !slug.startsWith("test-")),
  };
}

export function getLabCards(opts: ContentOpts = {}): LabCard[] {
  const logs = getDevlogs(undefined, opts).filter((d) => d.lab);
  const today = kstDate(new Date().toISOString());
  const weekStart = new Date(`${today}T00:00:00Z`);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const weekFrom = weekStart.toISOString().slice(0, 10);
  return allLabTopics()
    .filter((t) => labVisible(t.slug, opts.all))
    .map((t) => {
      const mine = logs.filter((d) => d.repo === t.slug);
      const noted = labNoteTimes(t.slug, opts.all).map(kstDate);
      const lastDate = mine[0]?.date ?? "";
      const lastAt = labNoteTimes(t.slug, opts.all).at(-1);
      return {
        slug: t.slug,
        name: t.name,
        ...(t.nameEn ? { nameEn: t.nameEn } : {}),
        ...(t.icon ? { icon: t.icon } : {}),
        ...(t.about ? { about: t.about } : {}),
        ...(t.aboutEn ? { aboutEn: t.aboutEn } : {}),
        notes: mine.reduce((n, d) => n + (d.lab?.notes.length ?? 0), 0),
        logs: mine.length,
        lastDate,
        lastNote: [noted.at(-1) ?? "", lastDate].sort().at(-1) ?? "",
        ...(lastAt ? { lastAt: new Date(lastAt).toISOString() } : {}),
        weekNotes: noted.filter((d) => d >= weekFrom).length,
        ...(mine[0] ? { latest: { href: postPath(mine[0]), date: fmtShortDate(mine[0].date), title: mine[0].title, ...(mine[0].titleEn ? { titleEn: mine[0].titleEn } : {}) } } : {}),
      };
    })
    .sort((a, b) => {
      const at = (t: LabCard) => labNoteTimes(t.slug, opts.all).at(-1) ?? "";
      return b.lastNote.localeCompare(a.lastNote) || at(b).localeCompare(at(a)) || a.name.localeCompare(b.name);
    });
}

/**
 * 홈·채널 목록의 채널 칸과 메뉴 수 — 보이는 채널 + 숨긴 채널의 익명 카드 "미공개 채널 A" (프로젝트의
 * getProjectCards와 같다, 12/12). 익명 카드에는 플랫폼·게시물 날짜·수만 남기고 이름·설명·주소·최근 글을
 * 비운다 — 이 값은 페이지 데이터로 브라우저에 그대로 실린다
 */
export function getChannelList(): ChannelCard[] {
  const shown = getChannelCards();
  if (showHidden) return shown;
  const alias = aliasesFor("channel");
  const anon: ChannelCard[] = getChannelCards({ all: true })
    .filter((c) => isHiddenChannel(c.slug))
    .map((c) => {
      const a = alias[c.slug] ?? "?";
      return {
        slug: `private-${a.toLowerCase()}`,
        name: hiddenAliasName("channel", a),
        nameEn: hiddenAliasName("channel", a, true),
        platform: c.platform,
        posts: c.posts,
        logs: c.logs,
        lastDate: c.lastDate,
        lastPost: c.lastPost,
        weekPosts: c.weekPosts,
        alias: a,
        anon: true,
      };
    });
  return [...shown, ...anon].sort((a, b) => b.lastPost.localeCompare(a.lastPost));
}

/** 홈·실험실 목록의 실험실 칸과 메뉴 수 — 숨긴 주제는 익명 카드 "미공개 주제 A" (getChannelList와 같다) */
export function getLabList(): LabCard[] {
  const shown = getLabCards();
  if (showHidden) return shown;
  const alias = aliasesFor("lab");
  const anon: LabCard[] = getLabCards({ all: true })
    .filter((t) => isHiddenLabTopic(t.slug))
    .map((t) => {
      const a = alias[t.slug] ?? "?";
      return {
        slug: `private-${a.toLowerCase()}`,
        name: hiddenAliasName("lab", a),
        nameEn: hiddenAliasName("lab", a, true),
        notes: t.notes,
        logs: t.logs,
        lastDate: t.lastDate,
        lastNote: t.lastNote,
        weekNotes: t.weekNotes,
        alias: a,
        anon: true,
      };
    });
  return [...shown, ...anon].sort((a, b) => b.lastNote.localeCompare(a.lastNote));
}

/** 채널의 작업 기록 가운데 공개된 채널로그가 재료로 쓴 것 — 최근 것부터 (lib/worklog.ts). 아직 글에 들어가지 않은 기록은 브라우저가 따로 받는다 */
export function getWorklog(parent: string, opts: ContentOpts = {}): WorklogItem[] {
  return getDevlogs(parent, opts)
    .flatMap((d) => (d.channel?.worklog ?? []).map((w) => ({ ...w, logDate: d.date })))
    .sort((a, b) => b.at.localeCompare(a.at));
}
