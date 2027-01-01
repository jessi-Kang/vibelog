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
  en: "Hi, I'm Jessi, a vibe coder who enjoys vibe coding. This is a record of the things I'm building. The posts here are written by a [[pipeline]], with the [[record]] I leave as the material. Only this introduction is the exception. I hope you'll enjoy it with me.",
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
    source: { ko: "게시물과 작업 기록", en: "Posts and work notes" },
    parts: { ko: "캡션 · 형식 · 만든 의도 · AI에 넣은 프롬프트", en: "Caption · format · intent · prompts given to the AI" },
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
        ko: "바이브 코딩으로 이것저것 만들다 보면 만드는 과정이 커밋과 게시물, AI 채팅에 남긴 메모로 흩어지게 됩니다. 직접 기록해 보려고도 했지만 하루 이틀 쓰다가 안 쓰게 되더라고요.",
        en: "When I build things with vibe coding, the story of how they got made ends up scattered across commits, posts and notes in AI chats. I tried keeping a journal myself, but I'd write for a day or two and then stop.",
      },
      {
        ko: "그래서 기록하는 일을 AI에 맡겨 보는 실험을 시작했습니다. ==저는 평소처럼 만들기만 하고, 그러면서 남긴 기록을 AI로 읽고 제작기를 쓰도록 했습니다.== 처음으로 기록한 프로젝트는 이 사이트예요. 그래서 Vibelog를 만드는 과정부터 글로 올리기 시작했습니다.",
        en: "So I started an experiment: hand the journal to AI. ==I just build as usual, and AI turns the records I leave along the way into a build log.== The first project I recorded was this site, so the first posts are about making Vibelog.",
      },
    ],
  },
  {
    label: "how",
    title: { ko: "어떻게 돌아가나", en: "How it works" },
    body: [
      {
        ko: "기록은 프로젝트와 채널, 실험실에서 모읍니다. 프로젝트에서는 코드를 만들면서 남긴 커밋을, 채널에서는 AI와 같이 운영하는 SNS의 게시물과 그것을 만들면서 남긴 작업 기록을 읽습니다. 둘 중 어디에도 들어가지 않는 이야기는 실험실에 주제별로 모으고 있어요. 지금은 AI랑 일하면서, 놀면서 알게 된 것들을 짧은 메모로 남기고, 더 알아볼 것이 있으면 리서치도 해서 함께 올립니다.",
        en: "The records come from projects, channels and the lab. For projects, that's the commits I leave while writing code. For channels, it's the posts on the social accounts I run with AI, plus the work notes from making them. Anything that doesn't fit either goes to the lab, sorted by topic. Right now that's short notes on what I've learned working and playing with AI, with some research when there's more to find out.",
      },
      {
        ko: "이 기록으로 한국어와 영어 글을 씁니다. ==[[devlog]]는 매일 새벽 4시에 하루 동안 모인 커밋으로 쓰고, [[channellog]]와 [[lablog]]는 게시물이나 메모가 한 이야기로 묶일 때 씁니다.== 개수만 채워서 쓰면 서로 관계없는 이야기가 글 하나에 섞이거든요. 채널로그에는 올린 지 일주일이 지난 게시물의 반응이 평소와 어떻게 달랐는지도 적습니다.",
        en: "Those records become posts in Korean and English. ==The [[devlog]] is written every day at 4am from that day's commits, and the [[channellog]] and [[lablog]] are written once the posts or notes tell one story.== If I only went by the number of notes, unrelated things would end up in the same post. Channel logs also cover how a post did in its first week compared with the usual.",
      },
      {
        ko: "화면에서 달라진 것이 있는 날에는 데브로그를 [[shorts]]로도 만듭니다. 내용은 제 목소리로 만든 AI 보이스로 읽고, 실제 사이트를 캡처한 이미지와 움직이는 그림을 함께 보여줍니다. 아직 공개하지 않은 프로젝트는 화면을 보여줄 수 없으니 그림만 넣고요. 보여줄 것이 없는 날까지 영상으로 만들지 않으려고 같은 프로젝트의 쇼츠는 일주일에 최대 1개까지만 만듭니다.",
        en: "On days when something changed on screen, the devlog also becomes a [[shorts]]. An AI version of my voice reads it over captures of the real site and animated drawings. Projects that aren't public yet only get drawings, since I can't show their screens. I also keep it to one short a week per project, so I don't make videos on days with nothing to show.",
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
        ko: "데브로그는 제가 미리 읽어 보지 않고 올라갑니다. 그래서 올리기 전에 처음 읽는 사람이 이해하기 어려운 문장을 AI로 찾아서 한 번 고쳐 쓰고, 비밀 키나 연락처처럼 공개하면 안 되는 내용이 들어 있으면 그날은 올리지 않도록 했습니다. 그래도 어색한 글이 올라갈 때가 있어서, 그런 글은 나중에 다시 고치고 있어요.",
        en: "Devlogs go up before I've read them. So before that happens, AI looks for sentences a first-time reader would get stuck on and rewrites them once. If a post contains something that shouldn't be public, like a secret key or contact details, it doesn't go up that day. Awkward posts still get through sometimes, and I go back and fix those later.",
      },
      {
        ko: "새 프로젝트를 추가할 때는 [[repo]]에 [[topic]] 하나만 붙이면 1시간 안에 카드가 생깁니다. 첫 글은 레포에 올라온 기획서나 코드를 읽고 쓰는 소개 글이에요. 그다음부터는 왜 그렇게 했는지까지 적은 커밋이 5개 이상 모이면 데브로그를 씁니다.",
        en: "To add a new project, I put one [[topic]] on its [[repo]], and a card appears within an hour. The first post is an introduction based on the plan or code in the repo. After that, a devlog is written once there are at least five commits that explain why.",
      },
    ],
  },
  {
    label: "next",
    title: { ko: "뭘 하고 싶나", en: "Where it's going" },
    body: [
      {
        ko: "무엇을 더 할지는 이것저것 시험해 보면서 정하고 있습니다. AI로 글을 쓰다 보니 같은 표현이 반복되는 일이 많아서, 읽기 편한 글이 되도록 쓰는 방법을 계속 고치고 있어요. 쇼츠도 어떤 화면을 보여줘야 이해하기 쉬운지 바꿔 가면서 만들어 보고 있습니다.",
        en: "I'm figuring out what to do next by trying things. AI writing tends to repeat the same phrases, so I keep changing how the posts are written to make them easier to read. I'm also trying different visuals in the shorts to see what makes them easier to follow.",
      },
      {
        ko: "새 프로젝트를 시작하거나 새 채널을 열면 그 과정도 여기에 기록하려고 합니다.",
        en: "When I start a new project or open a new channel, I plan to record that here too.",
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
