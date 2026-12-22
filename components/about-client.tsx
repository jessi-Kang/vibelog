"use client";
/** 소개 — 이 사이트에서 유일하게 사람이 쓴 글. 언어는 헤더의 전역 설정을 따른다 */
import Link from "@/components/intent-link";
import { DocLayout } from "./doc-layout";
import { useLang } from "@/components/lang";
import { AnnotatedText } from "@/components/glossary";
import { PageContainer } from "@/components/page-container";
import { Arrow, SectionHeader } from "@/components/ui";
import { HowDiagram, type HowFlow } from "@/components/how-diagram";
import { ev } from "@/lib/track";

interface Section {
  label: string;
  title: { ko: string; en: string };
  body: { ko: string; en: string }[];
  /** 본문 아래에 붙는 사이트 안 링크 하나 */
  link?: Ref;
  /** 본문 아래 흐름 그림 */
  diagram?: HowFlow[];
  /** 그림 아래 링크 여러 개 */
  links?: Ref[];
  /** 흐름 카드 아래 문단 */
  after?: { ko: string; en: string }[];
}

interface Ref {
  href: string;
  ko: string;
  en: string;
}


const INTRO = {
  ko: "안녕하세요. 저는 제시, 바이브 코딩을 즐기는 바이브 코더입니다. 여기는 제가 만들고 있는 것들의 기록이죠. 여기 올라오는 글은 제가 남긴 [[record]]을 재료로 [[pipeline]]이 씁니다. 단, 이 소개만은 예외입니다. 부디 같이 즐겨주세요.",
  en: "Hi, I'm Jessi — a vibe coder who enjoys vibe coding. This is a record of the things I'm building. The posts here are written by a [[pipeline]], with the [[record]] I leave as the material. Only this introduction is the exception. I hope you'll enjoy it with me.",
};

/** 기록이 글이 되는 갈래 — 갈래가 늘면 한 줄을 더한다 */
const HOW_FLOWS: HowFlow[] = [
  {
    key: "devlog",
    icon: "commit",
    source: { ko: "커밋 기록", en: "Commit history" },
    parts: { ko: "커밋 메시지 · 바뀐 파일 · PR · 작업 세션 요약", en: "Commit messages · changed files · PRs · session summaries" },
    output: { ko: "데브로그", en: "Devlog" },
    extra: { ko: "화면이 바뀐 날은 쇼츠도", en: "Plus a short on days the screen changed" },
    outIcon: "file",
  },
  {
    key: "channel",
    icon: "photo",
    source: { ko: "게시물 제작 기록", en: "Post making-of records" },
    parts: { ko: "캡션 · 형식 · 하려던 것 · AI에게 준 지시문", en: "Caption · format · intent · instructions to the AI" },
    output: { ko: "채널로그", en: "Channel log" },
    extra: { ko: "게시물이 한 이야기로 묶이면", en: "Once posts tell one story" },
    outIcon: "notes",
  },
  {
    key: "lab",
    icon: "flask",
    source: { ko: "실험실 메모", en: "Lab notes" },
    parts: { ko: "한 줄 메모 · 캡처 · 리서치 · 쓰던 도구와 하던 일", en: "One-line notes in chat · screenshots · research · the tool and the task" },
    output: { ko: "랩로그", en: "Lab log" },
    extra: { ko: "메모가 한 이야기로 묶이면", en: "Once notes tell one story" },
    outIcon: "notes",
  },
];

const SECTIONS: Section[] = [
  {
    label: "why",
    title: { ko: "왜 만들었나", en: "Why this exists" },
    body: [
      {
        ko: "바이브 코딩으로 이것저것 만들다 보면, 만드는 과정이 커밋과 게시물, AI 채팅 메모 속에 흩어집니다. 기록을 직접 쓰자니 하루 이틀은 쓰다가 결국 안 쓰게 되고요.",
        en: "When you vibe-code your way through projects, the making of them ends up scattered across commits, posts and notes in AI chats. And when I try to write the journal myself, it lasts a day or two before I stop.",
      },
      {
        ko: "그래서 기록을 아예 AI에게 맡기는 실험을 시작했습니다. ==저는 평소처럼 만들기만 하고, 자동화가 제가 남긴 기록을 읽어 제작기를 대신 씁니다.== 이 사이트가 그 실험의 첫 번째 대상이고, 이 사이트를 만드는 과정 자체가 첫 콘텐츠입니다.",
        en: "So this is an experiment in handing the journal to AI. ==I just build as usual; automation reads what I leave behind and writes the build log for me.== This site is the experiment's first subject — the process of building it is the first content.",
      },
    ],
  },
  {
    label: "how",
    title: { ko: "어떻게 돌아가나", en: "How it works" },
    body: [
      {
        ko: "기록은 세 갈래로 들어옵니다. 코드를 만드는 프로젝트에서는 커밋 메시지와 바뀐 파일, PR, 작업 세션 요약이 들어옵니다. GitHub 없이 AI와 같이 운영하는 SNS 채널에서는 게시물을 올릴 때마다 캡션과 게시물 형식, 만들 때 하려던 것, 콘텐츠를 만든 AI에게 준 지시문이 들어오고, 올린 게시물은 그때 바로 채널 페이지에 보입니다. 둘 다 아닌 기록은 실험실에 주제별로 모읍니다. 첫 주제는 AI랑 일하면서, 놀면서 알게 된 것들이고, 작업하던 AI 채팅에 남긴 한 줄 메모와 캡처, 그 메모에서 출발해 찾아본 리서치가 들어옵니다.",
        en: "Records come in three ways. Projects that build code send commit messages, changed files, PRs and work-session summaries. Social channels I run with AI, without GitHub, send a record with every post: the caption, the format, what I meant to do with it, and the instructions I gave the AI that made it; the post itself shows up on the channel page right away. Records that are neither go to the lab, sorted by topic. The first topic is what I've learned working and playing with AI, and it gets the one-line notes and screenshots I leave in the AI chat I work in, plus research that starts from those notes.",
      },
      {
        ko: "AI가 그 기록을 읽고 한국어와 영어로 글을 씁니다. ==[[devlog]]는 매일 새벽 4시에 하루치 커밋으로 쓰고, [[channellog]]와 [[lablog]]는 게시물이나 메모가 한 이야기로 묶이면 그때 씁니다.== 채널로그에는 올린 지 일주일이 지난 게시물의 반응을 같은 형식의 앞 게시물들과 비교한 결과도 들어갑니다.",
        en: "AI reads those records and writes posts in Korean and English: ==the [[devlog]] every day at 4am from the day's commits, and the [[channellog]] and [[lablog]] once the posts or notes tell one story==. A channel log also reports how posts did after their first week, compared with earlier posts of the same format.",
      },
      {
        ko: "화면에서 달라진 것이 있는 날에는 데브로그를 [[shorts]]로도 만듭니다. 같은 프로젝트의 쇼츠는 일주일에 한 편까지입니다. 대본을 뽑고, 제 AI 보이스로 내레이션을 입히고, 실제 배포된 화면을 녹화해 합칩니다. 아직 공개하지 않은 프로젝트는 화면을 녹화하지 않고 그림과 다이어그램으로만 만듭니다. 채널로그는 글 옆에 그 글이 다룬 게시물을 올린 순서대로 놓습니다.",
        en: "On days when something changed on screen, the devlog also becomes a [[shorts]], at most one a week per project: a drafted script, narration in my AI voice, and recordings of the actual deployed site. Projects that aren't public yet get no screen recordings; their Shorts use only illustrations and diagrams. A channel log places the posts it covers beside it, in the order they went up.",
      },
    ],
    diagram: HOW_FLOWS,
    links: [
      // 커밋이 곧 글이 되는 구조라, 어떤 규칙으로 커밋을 쓰는지가 이 흐름의 나머지 절반이다
      { href: "/about/rules", ko: "커밋 규칙과 테마", en: "Commit rules and themes" },
      // 채널이 늘어도 맞도록 특정 채널이 아니라 채널 목록으로 보낸다
      { href: "/channels", ko: "채널 보기", en: "See channels" },
      { href: "/lab", ko: "실험실 보기", en: "See the lab" },
    ],
    after: [
      {
        ko: "글과 영상은 제가 읽기 전에 나갑니다. 그래서 내기 전에 AI가 처음 읽는 사람이 되어 막히는 문장을 골라 한 번 고쳐 쓰고, 비밀 키나 연락처 같은 것이 들어갔는지 검사해 걸리면 그날은 내지 않습니다. 품질이 마음에 안 드는 날에는 제가 버튼 하나로 다시 만들게 합니다.",
        en: "Posts and videos go out before I read them. So before they go, an AI reads each one as a first-time reader, picks the sentences it gets stuck on and has them rewritten once, and a check looks for things like secret keys or contact details; if it finds one, nothing goes out that day. On days when the quality isn't right, I press one button to have them remade.",
      },
      {
        ko: "새 프로젝트는 [[repo]]에 [[topic]] 하나를 붙이면 등록됩니다. topic을 달면 1시간 안에 카드가 생깁니다. 첫 글은 레포에 올라온 기획서나 코드를 읽고 쓰는 소개 글이고, 그다음부터는 이유까지 적은 커밋이 5개 모인 날마다 데브로그가 나옵니다.",
        en: "Registering a new project takes one label: a [[repo]] [[topic]]. Add the topic and a card appears within an hour. The first post is an introduction written from the plan or code in the repo; after that, a devlog goes up on each day with five commits that explain why.",
      },
    ],
  },
  {
    label: "next",
    title: { ko: "뭘 하고 싶나", en: "Where it's going" },
    body: [
      {
        ko: "다음에 무엇을 할지는 시험해 보면서 정하는 중입니다. 지금은 ==글과 영상을 어떤 모양으로 만들지, 쇼츠는 어떤 날에 만들지, 어떤 채널을 더 붙일지==를 바꿔 가며 보고 있습니다.",
        en: "What comes next is being worked out by trying things. Right now I'm changing ==what shape the posts and videos take, which days get a short, and which channels to add==, and watching how each one goes.",
      },
      {
        ko: "새 프로젝트를 시작하면 카드가 하나 늘어나고, 새 채널을 열면 채널이 하나 늘어납니다. 그 기록도 같은 방식으로 쌓입니다.",
        en: "When I start a new project, one more card appears; when I open a new channel, one more channel does. Their records pile up the same way.",
      },
    ],
  },
];

export function AboutClient() {
  const { lang } = useLang(); // 전역 설정 — 헤더의 KO/EN 스위치가 바꾼다
  // 열린 주석은 페이지에 하나 — 다른 말을 누르면 앞엣것이 닫힌다
  return (
    <PageContainer>
      <DocLayout
        tocLabel={lang === "ko" ? "이 페이지" : "On this page"}
        toc={[
          { id: "intro", label: lang === "ko" ? "소개" : "About" },
          ...SECTIONS.map((s) => ({ id: s.label, label: s.title[lang] })),
        ]}
        aside={
          <div className="flex flex-col gap-3">
            <Link href="/about/rules" {...ev("doc-link", "/about/rules", false)} className="hit self-start px-1 font-sans text-sm text-accent transition-opacity duration-150 hover:opacity-85">
              {lang === "ko" ? "커밋 규칙과 쇼츠 테마" : "Commit rules and Shorts themes"}<Arrow />
            </Link>
            <Link href="/about/privacy" {...ev("doc-link", "/about/privacy", false)} className="hit self-start px-1 font-sans text-sm text-accent transition-opacity duration-150 hover:opacity-85">
              {lang === "ko" ? "개인정보처리방침" : "Privacy policy"}<Arrow />
            </Link>
          </div>
        }
      >
        <div id="intro" className="flex scroll-mt-24 flex-col gap-3.5">
          <SectionHeader level={1} title={lang === "ko" ? "소개" : "About"} />
          <AnnotatedText
            text={INTRO[lang]}
            className="m-0 text-md leading-relaxed text-ink-soft"
          />
          {/* 만든 사람 — 소개 글 바로 아래 바이라인.
              이름만 또렷하게, 역할은 낮춰서, 링크는 이름에 바로 붙는 작은
              아이콘 하나. 아이콘이 작아진 만큼 패딩으로 탭 영역을 지킨다. */}
          <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 font-sans text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span className="font-bold text-ink-soft">Jessi</span>
              <a
                href="https://www.linkedin.com/in/jessi-kang"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
                className="hit -m-2.5 flex p-2.5 text-muted transition-colors duration-150 hover:text-ink"
              >
                <svg
                  aria-hidden
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.07 2.07 0 1 1 0-4.13 2.07 2.07 0 0 1 0 4.13zM7.12 20.45H3.55V9h3.57v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z" />
                </svg>
              </a>
            </span>
            <span aria-hidden>·</span>
            <span>
              {lang === "ko" ? "코딩과 승인만 합니다" : "only codes and approves"}
            </span>
          </p>
        </div>
        {SECTIONS.map((s) => (
          <div key={s.label} id={s.label} className="flex scroll-mt-24 flex-col gap-3 border-t border-line pt-6">
            <div className="font-mono text-2xs uppercase tracking-[.08em] text-muted">
              {s.label}
            </div>
            <h2 className="text-lg font-bold text-ink">{s.title[lang]}</h2>
            {s.body.map((p, i) => (
              <AnnotatedText
                key={i}
                text={p[lang]}
                className="m-0 text-md leading-relaxed text-ink-soft"
              />
            ))}
            {s.diagram && (
              <div className="my-3 sm:my-4">
                <HowDiagram flows={s.diagram} lang={lang} />
              </div>
            )}
            {s.after?.map((p, i) => (
              <AnnotatedText
                key={`after-${i}`}
                text={p[lang]}
                className="m-0 text-md leading-relaxed text-ink-soft"
              />
            ))}
            {s.links && (
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                {s.links.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    {...ev("doc-link", l.href, false)}
                    className="hit text-sm font-medium text-accent transition-opacity duration-150 hover:opacity-85"
                  >
                    {l[lang]}<Arrow />
                  </Link>
                ))}
              </div>
            )}
            {s.link && (
              <Link
                href={s.link.href}
                {...ev("doc-link", s.link.href, false)}
                className="hit self-start text-sm font-medium text-accent transition-opacity duration-150 hover:opacity-85"
              >
                {s.link[lang]}<Arrow />
              </Link>
            )}
          </div>
        ))}
      </DocLayout>
    </PageContainer>
  );
}
