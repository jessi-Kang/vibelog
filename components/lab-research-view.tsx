/**
 * 리서치 페이지 (/lab/<주제>/r/<id>, 관리자 전용 /private/lab/<주제>/r/<id>) — 소개 페이지와 같은 짜임:
 * 본문은 왼쪽 선에서 시작하고 넓은 화면 오른쪽에 차례와 이 리서치가 들어간 글을 둔다 (12/13 시안).
 * 메모보다 길어서 소스 탭 카드만으로는 다 읽을 수 없다.
 */
import Link from "@/components/intent-link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkHighlight } from "@/lib/remark-highlight";
import { limitHighlights } from "@/lib/term-marker";
import type { AnchorHTMLAttributes } from "react";
import { DocLayout } from "@/components/doc-layout";
import { PageContainer } from "@/components/page-container";
import { T } from "@/components/lang";
import { Arrow } from "@/components/ui";
import { PublishAt } from "@/components/private-data";
import { VisibilityToggle } from "@/components/visibility-toggle";
import { ShareButton } from "@/components/share";
import { ResearchMark } from "@/components/lab-research-card";
import { PostVideoFigure } from "@/components/post-figure";
import type { PostVideo } from "@/lib/post-video";
import { allowedPostLink } from "@/lib/md-links";
import { fmtDate } from "@/lib/format";
import { readMinutes, type LabResearch, type ResearchImage } from "@/lib/lab-research";
import type { LabTopic } from "@/lib/lab";
import { ev } from "@/lib/track";

const kstDay = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

// 본문 링크는 글 본문과 같은 기준 — 이 사이트·GitHub만 링크로 남긴다 (lib/md-links.ts). 출처는 아래 목록이 맡는다
const md = {
  a: ({ node: _node, href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { node?: unknown }) =>
    allowedPostLink(href) ? (
      <a {...rest} href={href} className="text-accent underline decoration-line-strong underline-offset-2">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: () => null,
  h1: ({ children }) => <p className="m-0 font-bold text-ink">{children}</p>,
  h3: ({ children }) => <h3 className="m-0 mt-2 text-md font-bold text-ink">{children}</h3>,
  p: ({ children }) => <p className="m-0 text-md leading-[1.75] text-ink-soft">{children}</p>,
  ul: ({ children, className }) => <ul className={`m-0 flex list-disc flex-col gap-1.5 pl-5 text-md leading-[1.7] text-ink-soft marker:text-muted ${className ?? ""}`}>{children}</ul>,
  ol: ({ children }) => <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-md leading-[1.7] text-ink-soft marker:text-muted">{children}</ol>,
  strong: ({ children }) => <strong className="font-bold text-ink">{children}</strong>,
} as Components;

const REMARK = [[remarkGfm, { singleTilde: false }], remarkHighlight] as never;

/** `## 소제목`으로 나눈 섹션 — 차례의 칸이 된다. 첫 소제목 앞 문단은 머리말로 둔다 */
function splitSections(body: string): { lead: string; sections: { id: string; label: string; text: string }[] } {
  const parts = body.split(/^##\s+/m);
  const lead = parts[0].trim();
  const sections = parts.slice(1).map((p, i) => {
    const nl = p.indexOf("\n");
    return { id: `s${i + 1}`, label: (nl < 0 ? p : p.slice(0, nl)).trim(), text: nl < 0 ? "" : p.slice(nl + 1).trim() };
  });
  return { lead, sections };
}

/** 문단(빈 줄로 나뉜 덩어리)마다 끊어 그 뒤에 그림을 끼운다 — 글 본문 그림과 같은 자리 규칙 (section·after) */
function Paragraphs({ text, images, en }: { text: string; images: ResearchImage[]; en: boolean }) {
  if (!images.length)
    return (
      <ReactMarkdown remarkPlugins={REMARK} components={md}>
        {text}
      </ReactMarkdown>
    );
  const paras = text.split(/\n{2,}/).filter((p) => p.trim());
  const at = (i: number) => images.filter((v) => Math.min(v.after, paras.length - 1) === i);
  return (
    <>
      {paras.map((p, i) => (
        <div key={i} className="contents">
          <ReactMarkdown remarkPlugins={REMARK} components={md}>
            {p}
          </ReactMarkdown>
          {at(i).map((v) => (
            <PostVideoFigure key={v.src} video={v as unknown as PostVideo} en={en} />
          ))}
        </div>
      ))}
    </>
  );
}

function Body({ body, images, en }: { body: string; images: ResearchImage[]; en: boolean }) {
  const { lead, sections } = splitSections(body);
  return (
    <>
      {lead && (
        <div className="flex flex-col gap-3">
          <ReactMarkdown remarkPlugins={REMARK} components={md}>
            {lead}
          </ReactMarkdown>
        </div>
      )}
      {sections.map((s) => (
        <section key={s.id} id={s.id} className="flex scroll-mt-24 flex-col gap-3">
          <h2 className="m-0 text-lg font-bold">{s.label}</h2>
          <Paragraphs text={limitHighlights(s.text)} images={images.filter((v) => v.section === s.id)} en={en} />
        </section>
      ))}
    </>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function LabResearchView({
  topic,
  r,
  topicHref,
  log,
  hidden = false,
  until,
}: {
  topic: LabTopic;
  r: LabResearch;
  topicHref: string;
  /** 이 리서치를 쓴 랩로그 */
  log?: { href: string; title: string; titleEn?: string };
  /** 관리자 화면 — 아직 공개되지 않았다. until은 이 리서치를 쓴 글이 공개되는 시각 */
  hidden?: boolean;
  until?: string;
}) {
  const tocKo = [...splitSections(r.body).sections.map(({ id, label }) => ({ id, label })), ...(r.sources.length ? [{ id: "sources", label: "출처" }] : [])];
  const enSplit = r.bodyEn ? splitSections(r.bodyEn).sections : [];
  // 차례는 한국어 본문의 섹션 수를 따른다 — 영어판 섹션 수가 다르면 차례도 한국어로 둔다
  const tocEn = enSplit.length === tocKo.length - (r.sources.length ? 1 : 0) ? [...enSplit.map(({ id, label }) => ({ id, label })), ...(r.sources.length ? [{ id: "sources", label: "Sources" }] : [])] : tocKo;
  const minutes = readMinutes(r);
  const aside = (
    <div className="flex flex-col gap-2.5 border-t border-line pt-5">
      <h2 className="m-0 text-sm font-bold text-ink">
        <T ko="이 리서치가 들어간 글" en="Lab log using this" />
      </h2>
      {log ? (
        <Link href={log.href} {...ev("research-log", log.href, false)} className="hit relative font-sans text-sm leading-relaxed text-ink-soft transition-colors duration-150 hover:text-ink">
          <T ko={log.title} en={log.titleEn ?? log.title} />
          <Arrow />
        </Link>
      ) : (
        <p className="m-0 font-sans text-sm leading-relaxed text-muted">
          <T ko="아직 글에 들어가지 않았습니다." en="Not in a lab log yet." />
        </p>
      )}
    </div>
  );
  const head = (en: boolean) => (
    <header className="flex flex-col gap-3">
      <span className="flex flex-wrap items-center gap-2 font-sans text-xs text-muted">
        <Link href={topicHref} {...ev("research-topic", topicHref, false)} className="hit relative font-bold text-accent">
          {en ? (topic.nameEn ?? topic.name) : topic.name}
        </Link>
        <span aria-hidden>·</span>
        <span className="inline-flex items-center gap-1">
          <ResearchMark size={13} />
          {en ? "Research" : "리서치"}
        </span>
        {hidden && until && <PublishAt at={until} />}
        {/* 앱으로 설치하면 주소창이 없다 — 공개 전 리서치(관리자 화면)에는 두지 않는다. 숨김 상태는 눈 아이콘이 보여 주고, 누르면 공개·숨김을 바꾼다 */}
        <span className="relative top-[0.5px] -mr-[7px] ml-auto flex items-center gap-0.5 hit-pair">
          {!hidden && <ShareButton path={`/lab/${topic.slug}/r/${r.id}`} />}
          <VisibilityToggle kind="research" id={`${topic.slug}/${r.id}`} hidden={hidden} name={{ ko: r.title, en: r.titleEn }} />
        </span>
      </span>
      <h1 className="m-0 text-xl font-bold leading-snug tracking-[-.01em]">{en ? (r.titleEn ?? r.title) : r.title}</h1>
      <span className="font-mono text-xs tabular-nums text-muted">
        {fmtDate(kstDay(r.at), en ? "en" : "ko")} · {en ? `${r.sources.length} source${r.sources.length === 1 ? "" : "s"} · ${minutes} min` : `출처 ${r.sources.length}곳 · ${minutes}분`}
      </span>
      {(en ? (r.questionEn ?? r.question) : r.question) && (
        <div className="mt-2 flex flex-col gap-1.5 rounded-md border border-line bg-panel p-4">
          <span className="font-sans text-xs font-bold text-ink">{en ? "Where it started" : "출발한 생각"}</span>
          <p className="m-0 font-sans text-sm leading-relaxed text-ink-soft">{en ? (r.questionEn ?? r.question) : r.question}</p>
        </div>
      )}
    </header>
  );
  const sources = (en: boolean) =>
    r.sources.length > 0 && (
      <section id="sources" className="flex scroll-mt-24 flex-col gap-3">
        <h2 className="m-0 text-lg font-bold">{en ? "Sources" : "출처"}</h2>
        <ol className="m-0 flex list-none flex-col p-0">
          {r.sources.map((s, i) => (
            <li key={s.url} className="border-b border-line last:border-b-0">
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="group flex min-h-[44px] items-center gap-3 py-2">
                <span className="w-5 flex-none font-mono text-xs tabular-nums text-muted">{i + 1}</span>
                <span className="flex min-w-0 flex-col">
                  <span className="font-sans text-sm text-ink transition-colors duration-150 group-hover:text-accent">{en ? (s.nameEn ?? s.name) : s.name}</span>
                  <span className="break-all font-mono text-2xs text-muted">{hostOf(s.url)}</span>
                </span>
                <span className="ml-auto flex-none text-muted">
                  <Arrow bare dir="out" />
                </span>
              </a>
            </li>
          ))}
        </ol>
      </section>
    );
  return (
    <PageContainer>
      <T
        ko={
          <DocLayout toc={tocKo} tocLabel="차례" aside={aside}>
            {head(false)}
            <Body body={r.body} images={r.images} en={false} />
            {sources(false)}
          </DocLayout>
        }
        en={
          <DocLayout toc={tocEn} tocLabel="Contents" aside={aside}>
            {head(true)}
            <div lang="en" className="contents">
              <Body body={r.bodyEn ?? r.body} images={r.images} en />
            </div>
            {sources(true)}
          </DocLayout>
        }
      />
    </PageContainer>
  );
}
