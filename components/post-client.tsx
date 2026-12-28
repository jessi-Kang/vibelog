"use client";
/**
 * 데브로그 본문 — KO/EN 탭, 고정 섹션 구조, 원료 git log.
 * 데스크톱(lg): 본문은 왼쪽 읽기 컬럼(≈680), 쇼츠 썸네일은 오른쪽 340px
 * 고정 레일 — 남는 좌우 여백을 미디어에 쓴다. 모바일·태블릿: 기존 세로 순서.
 */
import { firstSentence } from "@/lib/project-name";
import { ev } from "@/lib/track";
import { captionTitle } from "@/lib/caption-title";
import Link from "@/components/intent-link";
import Image from "next/image";
import { projectColor, withAlpha } from "@/lib/project-color";
import { hasRealFail } from "@/lib/has-fail";
import { gitLogRows, splitPrTail, splitType, type PostPull } from "@/lib/git-log-rows";
import { createContext, useContext, useEffect, useMemo, useState, type AnchorHTMLAttributes } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { keepBackslashes } from "@/lib/md-backslash";
import { setPostRepo } from "@/lib/nav-memory";
import { ProjectIcon } from "./project-icon";
import { useLang } from "./lang";
import remarkGfm from "remark-gfm";
import { allowedPostLink } from "@/lib/md-links";
import { remarkTerms } from "@/lib/remark-terms";
import { remarkHighlight } from "@/lib/remark-highlight";
import { limitHighlights, plainTerms, stripHighlights } from "@/lib/term-marker";
import { remarkPostRefs } from "@/lib/remark-post-refs";
import { PhraseText } from "./phrase-text";
import { ReactionCards } from "./reaction-cards";
import type { ChannelReaction } from "@/lib/content";
import { TermTip } from "./term-tip";
import { Comments } from "./comments";
import { postId, postPath } from "@/lib/post-id";
import type { PluggableList } from "unified";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { multiKind } from "@/lib/channel-insights";
import { Thumb } from "./shorts-grid";
import { POST_COVER, PlayMark, StackMark, postMedia } from "./channel-posts-grid";
import { isPlayable, isWidePost, playLabel, postPlatformName, videoKindName } from "@/lib/channel-post-kind";
import { Arrow, Card, ChevronDown, ChevronRight, EmptyState, FailMark, SectionHeader, ShortMark, TailSpace, materialMeta } from "./ui";
import { DevlogCompactEntry } from "./vibelog";
import { wlogId, type WorklogItem } from "@/lib/worklog";
import { CommitPeek } from "./commit-peek";
import { sourceGroups, SourceLog, SourcePeek } from "./source-log";
import { materialLabel } from "@/lib/source-count";
import { newsItems } from "@/lib/news-commits";
import { LabNoteCard, type LabNote } from "./lab-note-card";
import { HiddenChip, usePrivate } from "./private-data";
import { useLiveHidden } from "./live-hidden";
import { shareCpostPath, shareShortPath, useOpenParam } from "./share";
import { useShownPosts } from "./channel-posts-grid";
import { useShownNotes } from "./lab-note-card";
import { ResearchMark } from "./lab-research-card";
import { fmtDate, fmtDuration } from "@/lib/format";
import { PostFigure as Figure, PostVideoFigure } from "./post-figure";
import type { PostVideo } from "@/lib/post-video";
import {
  splitParas,
  type FigSection,
  type PostFigure,
} from "../scripts/figure-types";

/** 글 끝 "최근 데브로그" 한 줄 — 홈 목록과 같은 모양 (docs/post-feed-next.html B안) */
export interface NearbyPost {
  href: string;
  date: string;
  repo: string;
  title: string;
  titleEn?: string;
  commits?: number;
  intro?: boolean;
  hasShort?: boolean;
  hasFail?: boolean;
  /** 채널로그·랩로그의 원료 수 — 커밋 수 자리에 "소스 N" (lib/source-count.ts) */
  sources?: number;
}


/** 채널로그의 원료 게시물 (lib/content.ts ChannelPostRef와 같은 모양) */
export interface ChannelPost {
  postedAt: string;
  permalink?: string;
  image?: string;
  type?: "reel" | "post";
  video?: string;
  count?: number;
  images?: string[];
  slides?: { image?: string; video?: string }[];
  caption: string;
  captionEn?: string;
  /** 채널 번호 — 성과 탭의 #번호와 같다 (lib/content.ts getDevlogs) */
  n?: number;
}

export interface PostData {
  repo: string;
  date: string;
  dateLabel: string;
  title: string;
  titleEn?: string;
  day: number;
  commits?: number;
  /** 채널로그·랩로그의 원료 수 — 커밋 수 자리에 "소스 N" (lib/source-count.ts) */
  sources?: number;
  shas?: [string, string][];
  shasEn?: [string, string][];
  /** "그 밖의 소식"의 소식마다 든 커밋 해시 (lib/news-commits.ts) */
  newsShas?: string[][];
  /** 이 글의 커밋이 들어간 PR — 커밋 둘 이상인 PR은 git log에서 제목 아래 묶는다 */
  pulls?: PostPull[];
  sections: { did?: string; why?: string; fail?: string; next?: string; built?: string; news?: string; reaction?: string };
  sectionsEn: { did?: string; why?: string; fail?: string; next?: string; built?: string; news?: string; reaction?: string };
  /** 그 글이 쓴 소제목 — 없으면 아래에 정해 둔 말을 그린다 (lib/content.ts splitHeading) */
  headings?: { did?: string; why?: string; fail?: string; next?: string; reaction?: string };
  headingsEn?: { did?: string; why?: string; fail?: string; next?: string; reaction?: string };
  /** 프로젝트 소개 글 — 커밋이 아니라 레포 코드를 읽고 쓴 그 프로젝트의 첫 글 (scripts/intro.ts) */
  intro?: boolean;
  /** 채널로그 — 커밋 대신 SNS 게시물로 쓴 글 (scripts/channel-log.ts) */
  channel?: { platform: string; posts: ChannelPost[]; reactions?: ChannelReaction[]; worklog?: WorklogItem[] };
  /** 랩로그 — 실험실 주제의 메모로 쓴 글 (scripts/lab-log.ts) */
  lab?: { notes: LabNote[]; research?: { id: string; at: string; title: string; titleEn?: string }[] };
  /** 화면에 쓰는 프로젝트 이름과, 소개 글이 코드를 읽고 쓴 프로젝트 설명 */
  project: {
    name: string;
    nameEn?: string;
    about?: string;
    aboutEn?: string;
    /** 설명 상자에 두는 한 줄 — 없으면 설명의 첫 문장을 한 줄에서 자른다 (lib/one-line.ts) */
    line?: { ko: string; en: string };
    /** 소개 글 주소 — 이 글이 소개 글이거나 소개 글이 아직 없으면 없다 */
    introHref?: string;
    /** 프로젝트 아이콘 (lib/project-icon.ts) */
    icon?: import("@/lib/project-icon").ProjectIcon;
    /** 공개 레포면 커밋 주소 앞부분 — git log의 해시를 그 커밋으로 잇는다 */
    commitBase?: string;
  };
  hasEn: boolean;
  body: string; // 섹션 파싱 실패 시 폴백
  /** 문단 사이에 들어가는 삽화 (검증 통과분만) */
  figures?: PostFigure[];
  /** 사람이 붙인 영상 (lib/post-video.ts) */
  videos?: PostVideo[];
  short?: {
    template: string;
    duration?: number;
    media?: { ko?: string; en?: string; poster?: string; posterEn?: string };
    hook?: string;
    hookKeywords?: string[];
  };
}

// 본문 속 링크는 새 창으로 — 읽던 글을 잃지 않게.
// 모델이 쓴 링크는 이 사이트와 GitHub만 살리고, 본문 그림은 그리지 않는다 (lib/md-links.ts).
// `node`는 react-markdown이 넘기는 구문 트리라 DOM 속성으로 내보내지 않는다.
const mdComponents = {
  a: ({
    node: _node,
    href,
    children,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { node?: unknown }) =>
    allowedPostLink(href) ? (
      <a {...rest} href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: () => null,
  // 용어 설명 표시 [[용어|설명]] → 점선 밑줄 + 누르면 말풍선 (lib/remark-terms.ts)
  "term-tip": ({ note, children }: { note?: string; children?: React.ReactNode }) => (
    <TermTip note={note ?? ""}>{children}</TermTip>
  ),
  // 채널로그 본문의 게시물 번호 → 채널 번호 칩, 누르면 그 게시물 팝업 (lib/remark-post-refs.ts)
  "post-ref": ({ i, children }: { i?: string; children?: React.ReactNode }) => <PostRefChip i={Number(i)}>{children}</PostRefChip>,
} as Components;

/** 본문 번호 칩이 여는 게시물 — 글의 i번째(0부터) 게시물을 연다 */
interface PostRefs {
  nums: number[];
  open: (i: number) => void;
  label: (i: number) => string;
  en: boolean;
}
const PostRefsContext = createContext<PostRefs | null>(null);

function PostRefChip({ i, children }: { i: number; children?: React.ReactNode }) {
  const refs = useContext(PostRefsContext);
  if (!refs || !(i >= 0 && i < refs.nums.length)) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => refs.open(i)}
      aria-label={refs.label(i)}
      className="hit relative mr-px inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-panel2 px-1.5 py-0 align-[1px] font-mono text-[.82em] leading-[1.5] text-ink transition-colors duration-150 hover:border-accent hover:text-accent"
    >
      {children}
    </button>
  );
}

/**
 * 물결표 하나짜리 취소선을 끈다.
 *
 * remark-gfm은 `~단어~`도 취소선으로 먹는데, 우리 글은 물결표를 **범위**에
 * 쓴다 — "둘 중 하나는 6~12점, 넷 중 하나는 9~16점"이 "6[12점, 넷 중 하나는
 * 9]16점"으로 가운데가 통째로 그어져 나갔다 (9/12 apart 글에서 드러났다).
 * 글은 사람이 고칠 수 없다 — 파이프라인이 매일 쓰는 문장이고, 범위 표기가
 * 잘못된 것도 아니다. 그래서 문장을 escape하는 대신 파서에서 끈다.
 * `~~두 개~~`는 그대로 취소선이라, 정말 그을 일이 생기면 그때 쓴다.
 */
const REMARK: PluggableList = [[remarkGfm, { singleTilde: false }], remarkHighlight, remarkTerms];
/** 반응 섹션 — 형광펜이 판정 색(잘됨 민트·빗나감 주황)이 된다. 다른 섹션은 읽을 곳 칠 (lib/remark-highlight.ts) */
const REMARK_HL: PluggableList = [[remarkGfm, { singleTilde: false }], [remarkHighlight, { reaction: true }], remarkTerms];

function Md({ children, highlight = false, em, h3Id }: { children: string; highlight?: boolean; em?: (label: string) => React.ReactNode; h3Id?: string }) {
  const refs = useContext(PostRefsContext);
  const base = highlight ? REMARK_HL : REMARK;
  const plugins: PluggableList = refs ? [...base, [remarkPostRefs, { nums: refs.nums, en: refs.en }]] : base;
  // 렌더마다 새 h3 부품을 만들면 소제목이 매번 새로 끼워져, 목차의 현재 위치가 떨어져 나간 옛 소제목을 잰다
  const comps = useMemo<Components>(
    () => ({
      ...mdComponents,
      ...(em ? { em: ({ children: c }: { children?: React.ReactNode }) => <em>{em(String(c ?? ""))}</em> } : {}),
      ...(h3Id ? { h3: ({ children: c }: { children?: React.ReactNode }) => <h3 id={h3Id} className="scroll-mt-20">{c}</h3> } : {}),
    }),
    [em, h3Id],
  );
  return (
    <div className="post-body text-md leading-[1.75] text-ink-soft [&_h3]:m-0 [&_h3]:pt-6 [&_h3]:text-md [&_h3]:font-bold [&_h3]:text-ink [&_a]:text-accent [&_code]:rounded-sm [&_code]:bg-panel2 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[.9em] [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown
        remarkPlugins={plugins}
        components={comps}
      >
        {keepBackslashes(children)}
      </ReactMarkdown>
    </div>
  );
}

/**
 * 섹션 하나를 그린다. 삽화가 있으면 **문단 사이에** 끼운다 — 책 삽화처럼.
 * 문단 번호는 splitParas가 정한다 (생성 쪽과 같은 함수를 쓴다 — 목록이
 * 두 군데로 갈라지면 자리가 어긋난다).
 */
function Body({
  md,
  sec,
  figures,
  videos = [],
  en,
  highlight = false,
}: {
  md: string;
  /** 섹션 이름 — 본문에 더한 이야기(`### `)의 id를 여기서 만든다 (목차가 그 자리로 간다) */
  sec: FigSection | "reaction";
  figures: PostFigure[];
  videos?: PostVideo[];
  en: boolean;
  highlight?: boolean;
}) {
  // 읽을 곳 칠은 섹션마다 하나만 — 반응 섹션의 판정 칠은 게시물마다 하나라 줄이지 않는다
  if (!highlight) md = limitHighlights(md);
  if (!figures.length && !videos.length && !/^### /m.test(md)) return <Md highlight={highlight}>{md}</Md>;
  const paras = splitParas(md);
  const storyId = (i: number) =>
    paras[i].startsWith("### ") ? `s-${sec}-${paras.slice(0, i + 1).filter((p) => p.startsWith("### ")).length}` : undefined;
  return (
    <>
      {/* 문단마다 Md를 따로 그려 첫·끝 문단 여백이 0이 된다 — 둘째 문단부터 위 여백을 문단 사이(my-2)와 같게 준다.
          없던 때는 삽화가 든 섹션의 문단끼리 틈 없이 붙었다. 삽화 아래 여백(my-7)과는 겹쳐 큰 쪽만 남는다 */}
      {paras.map((p, i) => (
        <div key={i} className={i > 0 ? "mt-2" : undefined}>
          <Md highlight={highlight} h3Id={storyId(i)}>{p}</Md>
          {figures
            .filter((f) => f.after === i)
            .map((f, j) => (
              <Figure
                key={j}
                node={en ? f.nodeEn : f.node}
                caption={en ? f.captionEn : f.caption}
              />
            ))}
          {videos
            .filter((v) => v.after === i)
            .map((v, j) => (
              <PostVideoFigure key={`v${j}`} video={v} en={en} />
            ))}
        </div>
      ))}
    </>
  );
}

/** 섹션 안에 더한 이야기(`### `)의 소제목 — 용어·형광펜 표시를 뗀 글자 */
function storyHeadings(md?: string): string[] {
  return [...(md ?? "").matchAll(/^### (.+)$/gm)].map((m) => stripHighlights(plainTerms(m[1])));
}

/** 섹션 제목 — 안에 든 이야기 제목(### , 15px)보다 한 단계 크게 둔다. 둘 다 15px이던 때는 어디서 섹션이 바뀌는지 보이지 않았다 (12/25) */
function H({ warn, id, children }: { warn?: boolean; id?: string; children: string }) {
  return (
    <h2
      id={id ? `s-${id}` : undefined}
      className={`m-0 mb-2.5 scroll-mt-24 text-lg font-bold leading-snug ${warn ? "text-warn" : "text-ink"}`}
    >
      {children}
    </h2>
  );
}

export function PostClient({
  post,
  nearby = [],
  sameProject = [],
  hidden = false,
  titleAside,
  projectAside,
}: {
  post: PostData;
  nearby?: NearbyPost[];
  /** 같은 프로젝트의 가까운 날 — 쇼츠가 없는 글의 오른쪽 칸 */
  sameProject?: { href: string; date: string; dateEn?: string; title: string; titleEn?: string }[];
  /** 제목 줄 끝 — 관리자의 숨김·공개 눈 아이콘 (components/visibility-toggle.tsx) */
  titleAside?: React.ReactNode;
  /** 메타 줄 프로젝트 이름 바로 뒤 — 프로젝트째 숨긴 글의 눈 아이콘 */
  projectAside?: React.ReactNode;
  /** 숨긴 프로젝트의 글 — 관리자 전용 주소(/private/p/…)로만 열린다. "숨김" 칩을 달고 댓글은 두지 않는다 */
  hidden?: boolean;
}) {
  // 채널로그는 채널 페이지로 — 프로젝트 페이지와 같은 급이다
  const projectHref = post.channel
    ? `/channels/${post.repo}`
    : post.lab
      ? `/lab/${post.repo}`
      : hidden
      ? `/private/projects/${post.repo}`
      : `/projects/${post.repo}`;
  const { lang, setLang } = useLang(); // 전역 설정 — 헤더의 KO/EN 스위치
  // 바깥에서 바로 들어온 글의 뒤로는 그 글의 프로젝트 페이지로 (lib/nav-memory.ts)
  useEffect(() => {
    setPostRepo(post.repo, post.channel ? "channel" : post.lab ? "lab" : "project");
    return () => setPostRepo(undefined);
  }, [post.repo, post.channel, post.lab]);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  // 관리자가 방금 숨긴 쇼츠·게시물·메모(바로 반영 목록) — 방문자에게는 빼고, 관리자에게는 칩을 붙여 남긴다.
  // 배포가 끝나면 미리 만든 페이지에서도 빠진다 (lib/visibility.ts)
  const live = useLiveHidden();
  const admin = usePrivate() != null;
  const shortHidden = Boolean(post.short && live.short.has(`${post.repo}/${post.date}`));
  const short = shortHidden && !admin ? undefined : post.short;
  const shownChannelPosts = useShownPosts(post.repo, post.channel ? [...post.channel.posts].sort((x, y) => x.postedAt.localeCompare(y.postedAt)) : []);
  const shownLabNotes = useShownNotes(post.repo, post.lab ? [...post.lab.notes].sort((x, y) => x.at.localeCompare(y.at)) : []);
  // 원료 git log — 10개 넘는 날은 접어서 시작 (frontmatter엔 전부 실려 있다)
  const [showAllShas, setShowAllShas] = useState(false);
  /** 접혀 있어 아래에 "전부 보기" 버튼이 따라붙는 상태 */
  const logRows = gitLogRows(post.shas ?? [], post.pulls ?? []);
  const shasTruncated = !showAllShas && logRows.length > 10;
  const en = lang === "en";
  /** 커밋 메시지를 지금 언어로 — 말풍선(components/commit-peek.tsx)이 쓴다 */
  const msgOf = (sha: string, msg: string, msgEn?: string) =>
    en ? (msgEn ?? splitPrTail(post.shasEn?.find(([x]) => x === sha)?.[1] ?? msg).text) : msg;
  const s = en ? post.sectionsEn : post.sections;
  const figsOf = (k: FigSection): PostFigure[] =>
    (post.figures ?? []).filter((f) => f.section === k);
  const videosOf = (k: FigSection): PostVideo[] =>
    (post.videos ?? []).filter((v) => v.section === k);
  const parsed = Boolean(post.sections.did || post.sections.why);
  // 판정은 lib/has-fail.ts 하나로 — 첫 문장이 "없었습니다"여도 뒤에 이야기가
  // 이어지면 본문(과 삽화)을 그대로 보여 준다
  const noFail = !hasRealFail(s.fail);

  const fixedHeadings = post.intro
    ? en
      ? { did: "What it is", why: "Who it's for, and why", fail: "", next: "Next up", built: "What's built so far", news: "" }
      : { did: "어떤 프로젝트인가", why: "누구를 위해, 왜", fail: "", next: "다음 할 것", built: "지금까지 만든 것", news: "" }
    : en
      ? { did: "What I did", why: "Why", fail: "Rabbit holes", next: "Next up", built: "", news: "Other news", reaction: "Reactions" }
      : { did: "뭘 했다", why: "왜", fail: "삽질 포인트", next: "다음 할 것", built: "", news: "그 밖의 소식", reaction: "반응" };
  // 글마다 쓴 소제목이 있으면 그것을 그린다 — 정해 둔 말이 글마다 똑같이 붙어 딱딱했다 (12/12)
  const headings = { ...fixedHeadings, ...(en ? post.headingsEn : post.headings) };
  // 오른쪽 차례에서 지금 읽는 곳 — 화면 위쪽 3분의 1을 지난 마지막 소제목
  const [activeSec, setActiveSec] = useState<string>("did");
  useEffect(() => {
    const onScroll = () => {
      const els = [...document.querySelectorAll<HTMLElement>("h2[id^='s-'], h3[id^='s-']")];
      if (els.length === 0) return;
      const line = Math.min(window.innerHeight / 3, 140);
      let cur = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= line) cur = el.id;
      setActiveSec(cur.slice(2));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [lang]);
  const color = projectColor(post.repo);
  const projectName = en ? (post.project.nameEn ?? post.project.name) : post.project.name;
  // 언제나 한 줄 — 설명이 길면 본문이 그만큼 아래로 밀렸다 (12/24)
  const about =
    post.project.line?.[en ? "en" : "ko"] ??
    firstSentence(en ? (post.project.aboutEn ?? post.project.about) : post.project.about);

  const openShort = (v: "ko" | "en") =>
    setMedia({
      kind: "video",
      sources: short?.media ?? {},
      lang: v,
      label: `${post.title} 쇼츠`,
      visibility: { kind: "short", id: `${post.repo}/${post.date}`, hidden: false },
      ...(hidden ? {} : { share: shareShortPath(postPath(post)) }),
    });
  // 쇼츠 공유 주소(?open=short)로 들어오면 그 쇼츠를 바로 튼다
  useOpenParam(short?.media?.ko || short?.media?.en ? [short] : [], (_, v) => v === "short", () => openShort(lang));

  // 프로젝트 이름은 메타 줄 맨 앞에 둔다 (시안 B —
  // docs/post-project-and-kind.html). 전에는 "상단 경로가 이미 말한다"며 뺐는데,
  // 글 주소가 /p/<id>로 바뀐 뒤 그 경로 줄이 안 떠서 글을 열면 누구 글인지
  // 알 길이 없었다. 누르면 그 프로젝트 페이지로 간다.
  // 메타 줄의 "얼마나" 묶음 — 소개 글·채널로그·일반 글이 각자 다른 것을 센다
  const meta: string[] = post.intro
    ? [en ? "Project intro" : "소개 글"]
    : post.channel || post.lab
      ? [...[materialLabel(post, en) ?? []].flat(), post.channel ? (en ? "channel log" : "채널로그") : en ? "lab log" : "랩로그"]
      : [
          ...(post.commits != null ? [en ? `${post.commits} commit${post.commits === 1 ? "" : "s"}` : `커밋 ${post.commits}`] : []),
          `DAY ${String(post.day).padStart(2, "0")}`,
        ];
  // 프로젝트 설명 상자가 가는 곳 — 프로젝트는 소개 글, 채널·실험실 주제는 소개 글이 없어 그 페이지
  const aboutHref = post.project.introHref ?? (post.channel || post.lab ? projectHref : undefined);
  const aboutLabel = post.channel
    ? (en ? "About this channel" : "채널 소개")
    : post.lab
      ? (en ? "About this topic" : "주제 소개")
      : (en ? "About this project" : "프로젝트 소개");
  // 채널로그는 쇼츠 자리에 그 글이 읽은 게시물을 전부 세운다 — 글 한 편이 게시물 여러 개를 모아 쓰므로,
  // 하나만 세우면 나머지가 어느 것인지 알 수 없다. 번호·형식·날짜로 하나씩 갈라 보이고, 누르면 릴스는 재생,
  // 사진은 크게 보기. 글이 다룬 순서(올린 순서)대로 둔다
  // 캡션은 원문이 한국어다 — 영어로 읽는 중이면 번역한 첫 줄을 쓴다 (없으면 원문)
  const captionOf = (p: ChannelPost) => (en ? (p.captionEn ?? p.caption) : p.caption);
  const channelPosts = shownChannelPosts;
  const [openSources, setOpenSources] = useState<string | null>(null);
  const hasVerdict = Boolean(post.channel?.reactions?.some((r) => r.metrics.some((m) => m.verdict === "good" || m.verdict === "bad")));
  const kindOf = (p: ChannelPost) =>
    isPlayable(p) ? videoKindName(p, en) : p.type === "reel" ? (en ? "Reel" : "릴스") : p.slides ? multiKind(p.slides.length, p.slides.filter((x) => x.video).length, en) : p.count ? multiKind(p.count, 0, en) : p.type === "post" ? (en ? "Photo" : "사진") : en ? "Post" : "게시물";
  const openChannelPost = (p: (typeof channelPosts)[number]) => {
    const visibility = p.vid ? { visibility: { kind: "cpost" as const, id: p.vid, hidden: false }, ...(hidden || p.hidden ? {} : { share: shareCpostPath(p.vid) }) } : {};
    const m = postMedia(p, captionOf(p));
    if (m) setMedia({ ...m, ...visibility });
  };
  // 이 글의 소스 — 글 머리 "소스 N" 말풍선과 글 아래 접힌 묶음이 같은 목록을 쓴다 (components/source-log.tsx)
  const sources = sourceGroups({
    en,
    posts: channelPosts.map((p) => ({
      kind: kindOf(p),
      text: captionOf(p),
      n: p.n,
      at: p.postedAt,
      ...(isPlayable(p) || p.image ? { onOpen: () => openChannelPost(p) } : {}),
    })),
    worklog: (post.channel?.worklog ?? [])
      .filter((w) => admin || !live.wlog.has(wlogId(post.repo, w.key)))
      .map((w) => ({ ...w, href: hidden ? `/private/channels/${post.repo}?tab=worklog&open=${w.key}` : `/channels/${post.repo}/worklog?open=${w.key}` })),
    reactions: post.channel?.reactions ?? [],
    notes: shownLabNotes,
    research: post.lab?.research ?? [],
  });
  // 본문 "게시물 1" 칩의 짝 — 글 모델이 본 순서(올린 순서, 숨긴 것 포함)대로 채널 번호를 둔다
  const refPosts = post.channel ? [...post.channel.posts].sort((x, y) => x.postedAt.localeCompare(y.postedAt)) : [];
  const postRefs: PostRefs | null = refPosts.length
    ? {
        nums: refPosts.map((p, i) => p.n ?? i + 1),
        en,
        open: (i) => {
          const target = channelPosts.find((p) => p.postedAt === refPosts[i].postedAt && p.permalink === refPosts[i].permalink);
          if (target && (isPlayable(target) || target.image)) openChannelPost(target);
        },
        label: (i) => {
          const p = refPosts[i];
          const n = p.n ?? i + 1;
          return isPlayable(p) ? playLabel(p, en, n) : en ? `View post #${n}` : `#${n} 게시물 크게 보기`;
        },
      }
    : null;
  // 폰에서는 오른쪽 칸이 본문 아래로 내려가 쇼츠·게시물이 글을 다 읽은 뒤에야 나왔다 (12/15).
  // 머리 바로 아래 한 줄로 먼저 보여 준다. 채널로그의 캡션 목록(channelAside)은 데스크톱 오른쪽 칸에만 둔다 —
  // 폰에서 본문 아래에도 두던 때는 같은 게시물이 같은 제목으로 위아래 두 번 나왔다 (12/18)
  const playable = Boolean(short?.media?.ko || short?.media?.en);
  const mobileStrip = short && playable ? (
    <button
      type="button"
      onClick={() => openShort(lang)}
      aria-label={en ? "Play this post's short" : "이 글의 쇼츠 재생"}
      className="group flex w-full cursor-pointer items-center gap-3 rounded-md border border-line bg-panel p-2.5 text-left transition-colors duration-150 hover:border-line-strong lg:hidden"
    >
      <span className="relative block w-11 flex-none overflow-hidden rounded-sm bg-bg-deep aspect-[9/16]">
        {(en ? (short.media?.posterEn ?? short.media?.poster) : short.media?.poster) && (
          <Image src={(en ? (short.media?.posterEn ?? short.media?.poster) : short.media?.poster)!} alt="" fill sizes="44px" className="object-cover" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-sans text-sm font-bold text-ink">{en ? "Watch the short" : "쇼츠로 보기"}</span>
        <span className="font-mono text-2xs tabular-nums text-muted">{short.duration ? fmtDuration(short.duration) : ""}</span>
      </span>
      <span className="grid size-9 flex-none place-items-center rounded-full bg-accent text-bg">
        <PlayMark />
      </span>
    </button>
  ) : post.channel && channelPosts.length > 0 ? (
    <div className="flex flex-col gap-2 lg:hidden">
      <span className="font-sans text-xs text-muted">
        {en ? `Posts in this log · ${channelPosts.length}` : `이 글이 모은 게시물 ${channelPosts.length}개`}
      </span>
      <ol className="m-0 grid list-none grid-cols-4 gap-2 p-0">
        {channelPosts.map((p, i) => {
          const n = p.n ?? i + 1;
          return (
            // 가로 영상은 두 칸을 쓰고 표지를 자르지 않는다 — 한 칸의 3:4에 넣으면 표지 가운데만 남았다 (12/20)
            <li key={`${p.postedAt}-${i}`} className={isWidePost(p) ? "col-span-2" : undefined}>
              <button
                type="button"
                disabled={!(isPlayable(p) || p.image)}
                onClick={() => openChannelPost(p)}
                aria-label={isPlayable(p) ? playLabel(p, en, n) : en ? `View post #${n}` : `#${n} 게시물 크게 보기`}
                className={`relative block w-full cursor-pointer overflow-hidden rounded-sm p-0 disabled:cursor-default ${isWidePost(p) ? "aspect-[3/2] bg-panel2" : `${POST_COVER} bg-panel2`}`}
              >
                {p.image && <Image src={p.image} alt="" fill sizes={isWidePost(p) ? "(min-width: 768px) 320px, 50vw" : "(min-width: 768px) 160px, 25vw"} className={isWidePost(p) ? "object-contain" : "object-cover"} />}
                <span className="absolute bottom-1 left-1 rounded-full bg-black/60 px-1.5 font-mono text-2xs leading-[18px] text-white">#{n}</span>
                {isPlayable(p) && (
                  <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white">
                    <PlayMark />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  ) : null;
  const head = (
    <section className="flex flex-col gap-3">
      {post.intro && (
        <span
          className="ink-center inline-flex h-[23px] items-center self-start rounded-xs border px-2.5 text-2xs font-bold"
          style={{ color, borderColor: withAlpha(color, 0.4) }}
        >
          {en ? "Project intro" : "프로젝트 소개"}
        </span>
      )}
      {/* 공유·눈 아이콘은 제목 첫 줄 오른쪽에만 자리를 차지한다 — 옆 칸으로 두던 때는 제목이 세 줄로
          꺾이면 아이콘이 없는 아래 줄까지 아이콘 칸 폭만큼 좁아져 오른쪽이 비었다 (12/18).
          float 칸 높이를 제목 한 줄(1lh)로 두고 아이콘을 그 줄의 세로 가운데에 놓는다 */}
      <div className="flow-root text-xl leading-[1.3]">
        {titleAside && <div className="float-right -mr-[7px] ml-3 flex h-[1lh] items-center">{titleAside}</div>}
        <h1 className="m-0 font-bold tracking-[-.01em]">
          {en && post.titleEn ? post.titleEn : post.title}
        </h1>
      </div>
      {/* 메타 줄은 두 묶음이다 — "누구의 언제"(프로젝트 · 날짜)와 "얼마나"(커밋·day).
          묶음 안은 끊지 않고 묶음째로만 줄을 바꾼다. 한 줄로 이어 두던 때는 320에서
          "· day 29"만 다음 줄로 떨어져 애매한 두 줄이 됐다 (12/12). 한글이 섞여 고정폭
          폰트를 쓰지 않는다 — 고정폭 폰트에는 한글이 없어 글자 사이가 벌어졌다 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-sans text-xs tabular-nums text-muted">
        <span className="flex flex-wrap items-center gap-x-1.5 whitespace-nowrap">
          <Link
            href={projectHref}
            {...ev("post-meta-source", projectHref, false)}
            className="hit relative font-bold underline decoration-1 underline-offset-[3px] transition-opacity duration-150 hover:opacity-85"
            style={{
              color,
              textDecorationColor: withAlpha(color, 0.4),
            }}
          >
            {projectName}
          </Link>
          {projectAside}
          <span aria-hidden>·</span>
          <span>{fmtDate(post.date, lang)}</span>
        </span>
        <span className="flex items-center gap-x-1.5 whitespace-nowrap">
          {meta.map((m, i) => (
            <span key={m} className="flex items-center gap-x-1.5">
              {i > 0 && <span aria-hidden>·</span>}
              {/* "커밋 N"은 누르거나 마우스를 올리면 그날 커밋 제목을 보여 준다 (components/commit-peek.tsx) */}
              {i === 0 && !post.intro && !post.channel && !post.lab && logRows.length > 0 ? (
                <CommitPeek
                  label={m}
                  rows={logRows}
                  total={post.shas?.length ?? 0}
                  en={en}
                  msgOf={msgOf}
                />
              ) : i === 0 && sources.length > 0 ? (
                <SourcePeek
                  label={m}
                  groups={sources}
                  en={en}
                  onAll={post.channel ? () => setOpenSources((k) => k ?? sources[0].key) : undefined}
                />
              ) : (
                m
              )}
            </span>
          ))}
          {short && (
            <span className="ml-1 inline-flex">
              <ShortMark label={en ? "has short" : "쇼츠 있음"} size={13} />
            </span>
          )}
        </span>
      </div>
      {/* 프로젝트 설명 — 글 주소로 바로 들어온 사람이 무슨 프로젝트의 글인지 알고 읽게. 소개 글이
          쓴 한두 문장이고, 상자 전체가 소개 글로 가는 링크다. 설명만 두던 때는 어느 프로젝트
          얘기인지 상자 안에서 알 수 없어 이름을 머리에 둔다 (12/14 시안 B안). 넓은 화면은 색 바탕
          아이콘 칸 + 이름·설명 + 오른쪽 꺾쇠, 폰은 아이콘 칸을 빼고 이름 줄 하나 + 설명으로 줄인다.
          채널로그·랩로그는 소개 글이 없어 채널·주제 페이지로 간다 */}
      {about && aboutHref && (
        <Link
          href={aboutHref}
          {...ev("post-about", aboutHref)}
          className="group mt-1 flex flex-col gap-1 rounded-md bg-panel px-3.5 py-3 transition-colors duration-150 hover:bg-panel2 md:grid md:grid-cols-[40px_minmax(0,1fr)_20px] md:items-center md:gap-3.5 md:px-4 md:py-3.5"
          style={{ ["--pc" as string]: color }}
        >
          <span
            className="hidden size-10 place-items-center rounded-lg md:grid"
            style={{ backgroundColor: withAlpha(color, 0.12) }}
          >
            <ProjectIcon icon={post.project.icon} size={22} style={{ color }} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-2">
              <ProjectIcon icon={post.project.icon} size={16} className="md:hidden" style={{ color }} />
              <span className="min-w-0 text-sm font-bold text-ink">{projectName}</span>
              <span className="sr-only">{aboutLabel}</span>
              <ChevronRight size={16} className="-mr-[5.33px] ml-auto text-muted transition-colors duration-150 group-hover:text-[var(--pc)] md:hidden" />
            </span>
            <span className="truncate text-sm leading-relaxed text-ink-soft">{about}</span>
          </span>
          <ChevronRight size={20} className="-mr-[6.67px] hidden text-muted transition-colors duration-150 group-hover:text-[var(--pc)] md:block" />
        </Link>
      )}
    </section>
  );

  const tocItems = parsed
    ? ([
        ["did", s.did],
        ["why", s.why],
        ["built", post.intro && s.built],
        ["fail", !post.intro && !post.channel && !post.lab],
        ["reaction", post.channel && (s.reaction || post.channel.reactions?.length)],
        ["next", s.next],
        ["news", !post.intro && s.news],
      ] as const)
        .filter(([, on]) => Boolean(on))
        // 본문에 더한 이야기도 차례에 넣는다 — 삽질 섹션 끝에 놓인 이야기는 섹션 이름만으로는 있는지 알 수 없다 (12/25)
        .flatMap(([k]) => [
          { key: k as string, label: (headings as Record<string, string>)[k], sub: false },
          ...storyHeadings((s as Record<string, string | undefined>)[k]).map((label, i) => ({ key: `${k}-${i + 1}`, label, sub: true })),
        ])
    : [];

  // 폰에는 오른쪽 목차 칸이 없어 긴 글에서 섹션으로 건너뛸 길이 없었다 (12/15) — 글 머리 아래 접힌 목차
  const tocSections = tocItems.filter((t) => !t.sub).length;
  const mobileToc = tocSections > 2 && (
    <details className="group rounded-lg border border-line bg-panel lg:hidden">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
        <span className="-translate-y-px">{en ? `In this post · ${tocSections} sections` : `이 글 · ${tocSections}개 섹션`}</span>
        <ChevronDown size={16} className="-mr-[3.33px] text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <ol className="m-0 list-none border-t border-line px-4 py-1">
        {tocItems.map((t, i) => (
          <li key={t.key} className={i > 0 && !t.sub ? "border-t border-line" : ""}>
            <a
              href={`#s-${t.key}`}
              // 누르는 자리는 둘 다 44px로 두고, 글자만 서로 가까운 쪽에 붙여 한 묶음으로 보이게 한다
              className={`flex min-h-[44px] transition-colors duration-150 hover:text-ink ${
                t.sub
                  ? "items-start pb-2 pl-3.5 pt-0.5 text-xs leading-normal text-muted"
                  : `text-sm font-semibold leading-snug text-ink-soft ${tocItems[i + 1]?.sub ? "items-end pb-1 pt-3" : "items-center py-2"}`
              }`}
            >
              <span className="-translate-y-px">{t.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </details>
  );

  const article = (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-10 lg:mx-0 lg:max-w-none">
      {head}
      {mobileStrip && <div className="-mt-4 lg:hidden">{mobileStrip}</div>}
      {/* 감싼 칸도 lg:hidden — 목차만 숨기던 때는 넓은 화면에 빈 칸이 남아 글 머리와 첫 소제목 사이가 간격 하나만큼 더 벌어졌다 */}
      {mobileToc && <div className="-mt-4 lg:hidden">{mobileToc}</div>}

      {en && !post.hasEn && (
        <EmptyState
          compact
          title="No English translation yet"
          body="This post has only the Korean version."
          action={
            <button
              type="button"
              onClick={() => setLang("ko")}
              className="cursor-pointer font-mono text-xs text-accent transition-opacity duration-150 hover:opacity-85"
            >
              Read in Korean<Arrow />
            </button>
          }
        />
      )}

      {(!en || post.hasEn) && (
        <>
          {parsed ? (
            // lang — 영어 본문은 하이픈으로 끊는다 (app/globals.css의 .post-body)
            <section lang={en ? "en" : "ko"} className="flex flex-col gap-13">
              {s.did && (
                <div>
                  <H id="did">{headings.did}</H>
                  <Body md={s.did} sec="did" figures={figsOf("did")} videos={videosOf("did")} en={en} />
                </div>
              )}
              {s.why && (
                <div>
                  <H id="why">{headings.why}</H>
                  <Body md={s.why} sec="why" figures={figsOf("why")} videos={videosOf("why")} en={en} />
                </div>
              )}
              {post.intro && s.built && (
                <div>
                  <H id="built">{headings.built}</H>
                  <Body md={s.built} sec="built" figures={figsOf("built")} videos={videosOf("built")} en={en} />
                </div>
              )}
              {!post.intro && !post.channel && !post.lab && (
              <div>
                <H warn id="fail">{headings.fail}</H>
                {noFail ? (
                  <p className="m-0 text-md leading-[1.75] text-muted">
                    {en ? "None today." : "오늘은 없었습니다."}
                    {post.commits
                      ? en
                        ? ` ${post.commits} commits landed in one go.`
                        : ` 커밋 ${post.commits}개가 한 번에 붙었습니다.`
                      : ""}
                  </p>
                ) : (
                  <Body
                    sec="fail"
                    md={s.fail as string}
                    figures={figsOf("fail")}
                    videos={videosOf("fail")}
                    en={en}
                  />
                )}
              </div>
              )}
              {/* 채널로그 반응 — 올린 뒤 7일 값으로 코드가 판정한 것. 본문은 글 모델이 판정을 옮긴 문장(형광펜),
                  아래 카드는 frontmatter의 숫자 그대로다. 7일 값이 확정된 게시물이 없는 글에는 이 섹션이 없다 */}
              {post.channel && Boolean(s.reaction || post.channel.reactions?.length) && (
                <div>
                  <H id="reaction">{headings.reaction ?? (en ? "Reactions" : "반응")}</H>
                  {/* 판정 색은 잘됨·빗나감이 있는 글에서만 — 값만 적은 반응 섹션은 다른 섹션처럼 읽을 곳을 칠한다 */}
                  {s.reaction && <Body md={s.reaction} sec="reaction" figures={[]} en={en} highlight={hasVerdict} />}
                  {post.channel.reactions && <ReactionCards items={post.channel.reactions} en={en} />}
                </div>
              )}
              {s.next && (
                <div>
                  <H id="next">{headings.next}</H>
                  <Body md={s.next} sec="next" figures={figsOf("next")} videos={videosOf("next")} en={en} />
                </div>
              )}
              {/* 그 밖의 소식 — 이야기 하나에 못 담은 큰 작업 (docs/post-other-work.html A안). 본문 이야기(뭘 했나→왜→삽질→다음)가 끝난 뒤, git log 바로 위에 둔다 —
                  "왜" 위에 두었더니 이야기가 끊겼다. 소식마다
                  굵은 첫 문장이 무엇이 생겼나, 끝의 기울임(_커밋 25개_)이 든 커밋 수다 — 기울임은 이
                  섹션에서만 작은 회색 글자로 그린다. 한글이 섞여 고정폭 폰트를 쓰지 않는다 */}
              {!post.intro && s.news && (
                <div className="[&_em]:ml-1.5 [&_em]:whitespace-nowrap [&_em]:font-sans [&_em]:text-xs [&_em]:tabular-nums [&_em]:not-italic [&_em]:text-muted [&_strong]:text-ink">
                  <H id="news">{headings.news}</H>
                  {/* 소식 끝 커밋 수를 누르면 그 소식에 든 커밋 제목 — 소식별 해시가 있는 글만 (frontmatter newsShas) */}
                  {post.newsShas
                    ? <div className="flex flex-col gap-2">{newsItems(s.news).map((item, k) => {
                        const own = new Set(post.newsShas?.[k] ?? []);
                        const rows = own.size ? gitLogRows((post.shas ?? []).filter(([x]) => own.has(x)), post.pulls ?? []) : [];
                        return (
                          <Md
                            key={k}
                            em={(label) =>
                              rows.length ? (
                                <CommitPeek label={label} rows={rows} total={own.size} en={en} msgOf={msgOf} footer={false} />
                              ) : (
                                label
                              )
                            }
                          >
                            {item}
                          </Md>
                        );
                      })}</div>
                    : <Md>{s.news}</Md>}
                </div>
              )}
            </section>
          ) : (
            <div lang={en ? "en" : "ko"} className="prose-devlog post-body">
              <ReactMarkdown remarkPlugins={REMARK} components={mdComponents}>
                {keepBackslashes(limitHighlights(post.body, 3))}
              </ReactMarkdown>
            </div>
          )}
        </>
      )}
    </div>
  );

  // 쇼츠가 없으면 영역 자체를 뺀다. 스크린샷 섹션은 삭제 —
  // 정보가 얇았고(어제의 이 사이트 모습), 실제 화면은 쇼츠 데모가 보여준다.
  const thumb = short && (
    <Thumb
      s={{
        day: post.day,
        hook: short.hook ?? post.title,
        hookKeywords: short.hookKeywords ?? [],
        template: short.template,
        duration: short.duration,
        // EN으로 읽는 중이면 영어 훅 프레임 — 아직 없으면(구버전) ko 폴백
        poster: en
          ? (short.media?.posterEn ?? short.media?.poster)
          : short.media?.poster,
      }}
    />
  );
  const channelAside = channelPosts.length > 0 && (
    <aside className="hidden w-full max-w-[680px] flex-col gap-3.5 lg:sticky lg:flex lg:top-[90px] lg:mx-0 lg:max-w-none">
      <h2 className="m-0 text-md font-bold text-ink">
        {en ? `Posts in this log · ${channelPosts.length}` : `이 글이 모은 게시물 ${channelPosts.length}개`}
      </h2>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {channelPosts.map((p, i) => {
          const caption = captionOf(p);
          const canOpen = Boolean(isPlayable(p) || p.image);
          return (
            // 가로 영상은 표지를 카드 폭에 16:9로 두고 글을 그 아래에 둔다 — 88px 3:4 칸에서는 표지 가운데만 남았다 (12/20)
            <li key={`${p.postedAt}-${i}`} className={`flex ${isWidePost(p) ? "flex-col gap-3" : "gap-3.5"} rounded-md border border-line bg-panel p-3`}>
              <button
                type="button"
                disabled={!canOpen}
                onClick={() => openChannelPost(p)}
                aria-label={
                  isPlayable(p)
                    ? `${playLabel(p, en, p.n ?? i + 1)}: ${caption}`
                    : en
                      ? `View post #${p.n ?? i + 1} image: ${caption}`
                      : `#${p.n ?? i + 1} 게시물 그림 크게 보기: ${caption}`
                }
                className={`group relative block flex-none cursor-pointer self-start overflow-hidden rounded-sm bg-panel2 p-0 disabled:cursor-default ${isWidePost(p) ? "aspect-video w-full" : `w-[88px] ${POST_COVER}`}`}
              >
                {p.image && (
                  <Image src={p.image} alt="" fill sizes={isWidePost(p) ? "400px" : "88px"} className="object-cover" />
                )}
                {/* 표지 위 표시는 게시물 탭·성과 카드와 같은 오른쪽 위 작은 원 — 가운데 큰 재생 버튼이 표지 글자를 가렸다 */}
                {(isPlayable(p) || (p.slides?.length ?? p.count ?? 0) > 1) && (
                  <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-white">
                    {isPlayable(p) ? <PlayMark /> : <StackMark />}
                  </span>
                )}
              </button>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="flex items-center gap-2">
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-panel2 px-1.5 font-mono text-2xs text-ink">
                    #{p.n ?? i + 1}
                  </span>
                  <span className="font-sans text-xs font-medium text-ink">{kindOf(p)}</span>
                  <span className="font-mono text-2xs text-muted">{new Date(new Date(p.postedAt).getTime() + 9 * 3600_000).toISOString().slice(0, 10)}</span>
                  {p.hidden && <HiddenChip by="cpost" />}
                </span>
                <span className="line-clamp-3 font-sans text-sm leading-normal text-ink-soft [overflow-wrap:anywhere]"><PhraseText text={captionTitle(caption)} /></span>
                {p.permalink && (
                  <a
                    href={p.permalink}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    aria-label={en ? `Open post #${p.n ?? i + 1} on ${postPlatformName(p, en)}` : `#${p.n ?? i + 1} 게시물 ${postPlatformName(p, en)}에서 보기`}
                    className="hit relative mt-auto self-start pt-2 font-sans text-xs text-accent transition-opacity duration-150 hover:opacity-85"
                  >
                    {postPlatformName(p, en)}<Arrow dir="out" />
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </aside>
  );
  // 랩로그는 오른쪽 칸에 그 글이 읽은 메모를 남긴 순서대로 둔다 — 짧은 메모가 글에서 어떻게 풀렸는지
  // 나란히 볼 수 있게. 사진이 있으면 누르면 크게 보기
  const labNotes = shownLabNotes;
  const inBody = new Set((post.videos ?? []).map((v) => v.src));
  // 이 글이 읽은 리서치 — 길어서 카드로 펴지 않고 한 줄씩, 누르면 리서치 페이지로 간다 (12/13)
  const labResearch = post.lab?.research ?? [];
  const labAside = (labNotes.length > 0 || labResearch.length > 0) && (
    <aside id="sources" className="mx-auto flex w-full max-w-[680px] scroll-mt-20 flex-col gap-3.5 lg:sticky lg:top-[90px] lg:mx-0 lg:max-w-none">
      {labResearch.length > 0 && (
        <>
          <h2 className="m-0 text-md font-bold text-ink">{en ? `Research in this log · ${labResearch.length}` : `이 글이 읽은 리서치 ${labResearch.length}편`}</h2>
          <ul className="m-0 mb-3 list-none border-t border-line p-0">
            {labResearch.map((r) => (
              <li key={r.id} className="border-b border-line">
                <Link href={`${hidden ? "/private" : ""}/lab/${post.repo}/r/${r.id}`} {...ev("post-research", r.id)} className="group flex min-h-12 items-center gap-2.5 py-2">
                  <span className="flex-none text-accent">
                    <ResearchMark />
                  </span>
                  <span className="min-w-0 flex-1 font-sans text-sm text-ink-soft transition-colors duration-150 group-hover:text-ink">{en ? (r.titleEn ?? r.title) : r.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {labNotes.length > 0 && <h2 className="m-0 text-md font-bold text-ink">
        {en ? `Notes in this log · ${labNotes.length}` : `이 글이 모은 메모 ${labNotes.length}개`}
      </h2>}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {labNotes.map((n, i) => (
          <li key={`${n.at}-${i}`}>
            {/* 본문 사이에 이미 넣은 캡처는 메모 칸에서 다시 그리지 않는다 — 같은 그림이 두 번 나왔다 */}
            <LabNoteCard note={inBody.has(n.image ?? "") ? { ...n, image: undefined } : n} topic={post.repo} share={!hidden} index={i + 1} en={en} onOpen={(src, label) => setMedia({ kind: "image", src, label, fit: "screen" })} />
          </li>
        ))}
      </ol>
    </aside>
  );
  const aside = short && (
    <aside className="mx-auto flex w-full max-w-[680px] flex-col gap-3.5 lg:sticky lg:top-[90px] lg:mx-0 lg:max-w-none">
      <h2 className="m-0 text-md font-bold text-ink">
        {en ? "This post's short" : "이 글의 쇼츠"}
      </h2>
      {shortHidden && (
        <span className="-mt-2">
          <HiddenChip by="short" />
        </span>
      )}
      {short.media?.ko || short.media?.en ? (
        <button
          type="button"
          aria-label={en ? "Play short" : "쇼츠 재생"}
          // 글을 EN으로 읽고 있으면 쇼츠도 EN으로 — 없는 언어는 팝업이 알아서 폴백
          onClick={() => openShort(lang)}
          className="group w-full max-w-[340px] cursor-pointer p-0 text-left"
        >
          {thumb}
        </button>
      ) : (
        // 대본만 있고 영상은 아직 — 썸네일로 예고만 한다
        <div className="w-full max-w-[340px]">{thumb}</div>
      )}
    </aside>
  );

  // 쇼츠도 게시물도 없는 글의 오른쪽 칸 — 1280에서 오른쪽 3분의 1이 끝까지 비어 있었다 (12/12).
  // 이 글의 목차(지금 읽는 곳 표시)와 같은 프로젝트의 가까운 날을 둔다. 폰에서는 본문이 한 줄로
  // 이어지므로 그리지 않는다
  const tocAside = !short && !post.channel && !post.lab && (tocItems.length > 1 || sameProject.length > 0) && (
    <aside className="hidden lg:sticky lg:top-[90px] lg:flex lg:flex-col lg:gap-6">
      {tocItems.length > 1 && (
        <nav aria-label={en ? "In this post" : "이 글의 차례"} className="flex flex-col gap-2.5">
          <h2 className="m-0 text-sm font-bold text-ink">{en ? "In this post" : "이 글"}</h2>
          <ol className="m-0 flex list-none flex-col border-l border-line p-0">
            {tocItems.map((t, i) => (
              // 이야기는 자기 섹션에 붙이고 섹션끼리는 더 벌린다 (12/25 시안 A안)
              <li key={t.key} className={i > 0 && !t.sub ? "mt-2.5" : undefined}>
                <a
                  href={`#s-${t.key}`}
                  aria-current={activeSec === t.key ? "location" : undefined}
                  className={`-ml-px flex items-center border-l-2 font-sans transition-colors duration-150 ${
                    t.sub ? "py-1 pl-7 text-xs leading-normal" : "py-1.5 pl-4 text-sm font-semibold leading-snug"
                  } ${
                    activeSec === t.key
                      ? "border-accent text-ink"
                      : `border-transparent hover:text-ink ${t.sub ? "text-muted" : "text-ink-soft"}`
                  }`}
                >
                  <span className="-translate-y-px">{t.label}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {sameProject.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h2 className="m-0 text-sm font-bold text-ink">
            {en ? `More from ${projectName}` : `${projectName}의 다른 날`}
          </h2>
          <Card className="p-0">
            {sameProject.map((d, i) => (
              <Link
                key={d.href}
                href={d.href}
                {...ev("post-same-source", d.href)}
                className={`flex flex-col gap-1 px-4 py-3 transition-colors duration-150 hover:bg-panel2 ${
                  i > 0 ? "border-t border-line" : ""
                }`}
              >
                <span className="font-sans text-xs tabular-nums text-muted">{en ? (d.dateEn ?? d.date) : d.date}</span>
                <span className="font-sans text-sm leading-snug text-ink-soft">{en ? (d.titleEn ?? d.title) : d.title}</span>
              </Link>
            ))}
          </Card>
        </section>
      )}
    </aside>
  );

  const footer = (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-10 lg:col-start-1 lg:row-start-2 lg:mx-0 lg:max-w-none">
      {post.shas && post.shas.length > 0 && (
        <section id="git-log" className="flex scroll-mt-20 flex-col gap-3.5">
          <h2 className="m-0 text-md font-bold text-ink">
            {en ? "Raw material · git log" : "원료 · git log"}
          </h2>
          <Card inset className="px-[18px]">
            {/* 그날 커밋 전부가 원료다 — 다만 많은 날은 10개까지만 펼치고 접는다.
                줄 사이 선은 **다음에 올 것이 있을 때만** 긋는다. 마지막 줄에도
                긋던 건 아래 "전부 보기" 버튼과 가르려던 것인데, 조건이
                `!showAllShas`뿐이라 버튼이 없는 열 개 이하짜리 글에서도 그어졌다
                — 카드 테두리 바로 위에 선이 하나 떠 있었다.
                대부분의 글이 이 경우다. */}
            {(showAllShas ? logRows : logRows.slice(0, 10)).map((row, i, visible) => {
              const line = i < visible.length - 1 || shasTruncated ? "border-b border-line" : "";
              const msgOf = (sha: string, msg: string) =>
                en ? splitPrTail(post.shasEn?.find(([x]) => x === sha)?.[1] ?? msg).text : msg;
              // 왼쪽 칸은 커밋 타입 — 쇼츠 커밋 그래프와 같은 색(feat 강조색, fix 경고색, 나머지 회색).
              // 해시와 PR 번호는 글 끝에 작게 붙여 폰에서도 글이 칸 폭을 다 쓴다 (12/13 시안 B안)
              const typeCls = (t: string) => (t === "feat" ? "text-accent" : t === "fix" ? "text-warn" : "text-muted");
              const tail = (text: string, sha?: string) => {
                const base = post.project.commitBase;
                // 공개 레포의 커밋은 해시를 누르면 GitHub의 그 커밋으로 간다 (12/15). PR 줄의 #번호·개수는 글자 그대로
                if (!sha || !base || !/^[0-9a-f]{7,40}$/.test(sha))
                  return <><TailSpace /><span className="whitespace-nowrap font-mono text-xs text-muted">{text}</span></>;
                return (
                  <><TailSpace /><a
                    href={`${base}${sha}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={en ? `Commit ${sha} on GitHub` : `GitHub에서 커밋 ${sha} 보기`}
                    className="hit inline-flex items-center gap-1 whitespace-nowrap font-mono text-xs text-muted underline decoration-line-strong underline-offset-[3px] transition-colors duration-150 hover:text-accent hover:decoration-accent"
                  >
                    {text}
                    <Arrow bare dir="out" />
                  </a></>
                );
              };
              const line1 = (msg: string, tailText: string, kid = false, sha?: string) => {
                const { type, text } = splitType(msg);
                return (
                  <div className={`flex items-baseline gap-2.5 text-sm leading-normal ${kid ? "py-1" : ""}`}>
                    <span className={`w-[6ch] flex-none font-mono text-xs ${typeCls(type)}`}>{type}</span>
                    <span className="min-w-0 text-ink-soft">
                      {text}
                      {tail(tailText, sha)}
                    </span>
                  </div>
                );
              };
              if (row.kind === "commit")
                return (
                  <div key={`${row.sha}-${i}`} className={`pb-[13.5px] pt-3 ${line}`}>
                    {line1(
                      en && row.msgEn ? row.msgEn : en ? msgOf(row.sha, row.msg) : row.msg,
                      row.pr ? `${row.sha} · #${row.pr}` : row.sha,
                      false,
                      row.sha,
                    )}
                  </div>
                );
              // 커밋 여러 개가 들어간 PR — 제목 한 줄이 그 커밋들이 무슨 일이었는지 말한다
              return (
                <div key={`pr-${row.pull.number}`} className={`pb-[13px] pt-3 ${line}`}>
                  <div className="flex items-baseline gap-2.5 text-sm leading-normal">
                    <span className="w-[6ch] flex-none font-mono text-xs text-ink">PR</span>
                    <span className="min-w-0 font-medium text-ink">
                      {splitType(en ? row.pull.titleEn || row.pull.title : row.pull.title).text}
                      {tail(en ? `#${row.pull.number} · ${row.count} commits` : `#${row.pull.number} · 커밋 ${row.count}`)}
                    </span>
                  </div>
                  <div className="mt-1.5 ml-[3px] flex flex-col border-l-2 border-line-strong pl-3">
                    {row.commits.map(([sha, msg, msgEn]) => (
                      <div key={sha}>{line1(en && msgEn ? msgEn : msgOf(sha, msg), sha, true, sha)}</div>
                    ))}
                  </div>
                </div>
              );
            })}
            {logRows.length > 10 && !showAllShas && (
              <button
                type="button"
                onClick={() => setShowAllShas(true)}
                className="w-full cursor-pointer py-2.5 text-left font-sans text-xs text-accent transition-opacity duration-150 hover:opacity-85"
              >
                {en
                  ? `+ show all ${post.shas.length} commits`
                  : `+ 커밋 ${post.shas.length}개 전부 보기`}
              </button>
            )}
          </Card>
        </section>
      )}
      {/* 채널로그의 원료 — 게시물은 쇼츠 자리에도 하나씩 있지만(위 channelAside) 작업 기록은 글에서 볼 길이 없었다 (12/22) */}
      {post.channel && sources.length > 0 && <SourceLog groups={sources} open={openSources} setOpen={setOpenSources} en={en} />}
      {/* 숨긴 글에는 댓글을 두지 않는다 — 방문자가 볼 수 없는 글이다 */}
      {!hidden && <Comments postId={postId(post.repo, post.date)} />}
      {/* 이어 읽기 — 홈에서 최근 글을 보고 들어온 사람이 홈으로 돌아가지 않고 다음 글로 간다.
          홈과 같은 모든 프로젝트 최신순에서 이 글의 앞뒤만 (지금 글은 빼고). 자리는 댓글 다음
          (docs/post-feed-next.html B안) */}
      {nearby.length > 0 && (
        <section className="flex flex-col gap-3.5">
          <SectionHeader
            title={en ? "Recent logs" : "최근 로그"}
            aside={<>{en ? "all" : "전체"}<Arrow /></>}
            href="/log"
          />
          <Card className="p-0">
            {nearby.map((d, i, a) => (
              <DevlogCompactEntry
                key={d.href}
                evAt="post-end-next"
                href={d.href}
                date={d.date}
                repo={d.repo}
                title={en ? (d.titleEn ?? d.title) : d.title}
                last={i === a.length - 1}
                meta={[
                  ...(d.intro ? [{ text: en ? "project intro" : "프로젝트 소개", tone: "soft" as const }] : []),
                  ...materialMeta(d),
                  ...(d.hasShort ? [{ text: <ShortMark label={en ? "has short" : "쇼츠 있음"} inRow /> }] : []),
                  ...(d.hasFail ? [{ text: <FailMark label={en ? "rabbit hole" : "삽질"} inRow /> }] : []),
                ]}
              />
            ))}
          </Card>
        </section>
      )}
      <Link
        // utm_source로 글 맨 아래에 있는 이 링크를 눌렀는지 센다 — 무료 요금제의 방문 통계는 클릭
        // 이벤트를 못 받지만 들어온 주소의 utm 값은 나눠서 보여 준다
        href={hidden ? projectHref : `${projectHref}?utm_source=post-end`}
        {...ev("post-end-project", projectHref)}
        className="hit self-start font-sans text-sm text-accent transition-opacity duration-150 hover:opacity-85"
      >
        {en ? `More days of ${projectName}` : `${projectName}의 다른 날`}<Arrow />
      </Link>
    </div>
  );

  return (
    <PostRefsContext.Provider value={postRefs}>
      {/* 오른쪽 칸은 두 줄(글·글 아래)에 걸친다 — 한 줄에만 두던 때는 오른쪽 칸이 글보다 길면 첫 줄이
          오른쪽 칸 높이까지 늘어나 글 끝과 댓글 사이가 비었다. 늘어나는 높이는 둘째 줄(1fr)이 받는다 */}
      <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-12 lg:gap-y-12 lg:[&>aside]:col-start-2 lg:[&>aside]:row-span-2 lg:[&>aside]:row-start-1">
        {article}
        {aside || channelAside || labAside || tocAside}
        {footer}
      </div>

      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </PostRefsContext.Provider>
  );
}

