"use client";
/**
 * 용어 주석 — 본문은 그대로 두고, 어려운 말에만 표시를 단다.
 *
 * 이 사이트는 커밋·레포·데브로그 같은 말 위에 서 있는데, 그 말을 모르면
 * 홈의 "오늘 커밋 21"부터 안 읽힌다. 그렇다고 문장을 쉽게 고치면 글이
 * 설명서가 된다 — 그래서 문장은 두고 주석만 붙인다.
 *
 * 열리는 모양은 글 본문의 용어 말풍선(components/term-tip.tsx)과 같다 — 소개 페이지만
 * 문단 아래에 설명 칸을 펼치던 때는 같은 점선 밑줄이 페이지마다 다르게 열렸다 (12/12).
 * 새 용어(채널로그·랩로그 같은 갈래 이름)를 사이트 글에 쓰면 이 표에도 같이 넣는다.
 *
 * 본문에 `[[commit]]`처럼 열쇠말을 박아 두면 그 자리에 표시가 그려진다.
 * 보이는 단어는 언어별로 아래 표에서 가져온다 — 문장은 KO/EN 따로 쓰고
 * 주석은 한 곳에서 관리한다.
 */
import { HighlightText } from "@/components/highlight-text";
import type { ReactNode } from "react";
import { TermTip } from "./term-tip";
import { useLang, type Lang } from "./lang";

interface Entry {
  term: string;
  note: string;
}

const GLOSSARY: Record<string, Record<Lang, Entry>> = {
  commit: {
    ko: {
      term: "커밋",
      note: '작업을 한 덩어리 끝낼 때마다 남기는 저장 기록입니다. 많은 날은 하루에 백 번 넘게 남깁니다. 홈의 "오늘 커밋 21"은 오늘 21번 저장했다는 뜻이고, 그 아래 격자는 저장한 시각을 시간대별 칸에 나눠 보여 줍니다.',
    },
    en: {
      term: "commits",
      note: 'A commit is a save point left after each finished chunk of work. Some days there are more than a hundred. "21 commits today" on the home page means twenty-one save points today, and the grid below sorts them by hour.',
    },
  },
  record: {
    ko: {
      term: "기록",
      note: "만들면서 남기는 것들입니다. 프로젝트의 커밋, SNS 채널에 올린 게시물, 실험실에 남긴 메모가 여기에 들어갑니다.",
    },
    en: {
      term: "records",
      note: "What I leave behind while making things: commits in projects, posts on social channels, and notes in the lab.",
    },
  },
  pipeline: {
    ko: {
      term: "파이프라인",
      note: "사람이 누르지 않아도 정해진 순서대로 돌아가는 자동 작업 묶음입니다. 여기서는 커밋과 게시물, 메모를 읽어 글을 쓰고 영상까지 만들어 올리는 과정 전체를 말합니다.",
    },
    en: {
      term: "pipeline",
      note: "A chain of steps that runs itself, in order, without anyone pressing a button. Here it means the whole automatic run: read the commits, posts and notes, write the post, make the video, publish.",
    },
  },
  devlog: {
    ko: {
      term: "데브로그",
      note: "만드는 과정을 적은 글입니다. 개발(dev)과 기록(log)을 붙인 말이고, 이 사이트에는 커밋이 모인 날의 다음 새벽 4시에 프로젝트마다 한 편씩 올라옵니다.",
    },
    en: {
      term: "devlog",
      note: "A build log (dev + log): a post about how something is being made. One goes up at 4am for each project after a day with enough commits.",
    },
  },
  lablog: {
    ko: {
      term: "랩로그",
      note: "프로젝트도 채널도 아닌 기록을 주제별로 모아 쓰는 글입니다. 쓰던 도구와 하던 일을 붙인 짧은 메모가 한 주제에 쌓이다가 같은 도구, 같은 일로 이야기가 묶이면 글 한 편으로 씁니다.",
    },
    en: {
      term: "lab logs",
      note: "Posts written from records that are neither a project nor a channel, sorted by topic. Short notes, each tagged with the tool and the task, pile up in a topic, and once they share one tool or one task they become one post.",
    },
  },
  channellog: {
    ko: {
      term: "채널로그",
      note: "GitHub 없이 운영하는 SNS 채널의 제작기입니다. 게시물을 올릴 때마다 캡션과 형식, 만들 때 하려던 것을 기록으로 받아 두었다가, 게시물과 작업 기록이 한 이야기로 묶이면 글 한 편으로 씁니다.",
    },
    en: {
      term: "channel logs",
      note: "The making-of for social channels I run without GitHub. Each post sends a record (caption, format, what I meant to do), and once the posts and work notes tell one story, they become one post.",
    },
  },
  shorts: {
    ko: {
      term: "쇼츠",
      note: "1분 안쪽의 세로 영상입니다. 화면에서 달라진 것이 있는 날, 그날 데브로그를 대본으로 줄이고 제 목소리를 입혀 실제 사이트 화면과 함께 만듭니다.",
    },
    en: {
      term: "short",
      note: "A vertical video, usually under a minute. On days when something changed on screen, that day's devlog becomes a script, gets my voice, and is cut together with recordings of the real site.",
    },
  },
  repo: {
    ko: {
      term: "레포",
      note: "프로젝트 하나가 통째로 들어 있는 저장소(repository)입니다. 만든 파일과 그동안 남긴 커밋이 모두 여기 있습니다.",
    },
    en: {
      term: "repo",
      note: "Short for repository: the folder that holds one whole project, with its files and every commit made to it.",
    },
  },
  topic: {
    ko: {
      term: "topic",
      note: "레포에 붙이는 이름표입니다. 이 사이트는 vibelog 이름표가 붙은 레포만 찾아 읽어서, 새 프로젝트를 등록할 때는 이름표 하나만 붙이면 됩니다.",
    },
    en: {
      term: "topic",
      note: "A label on a repo. This site only reads repos labelled vibelog, so registering a new project means adding that one label.",
    },
  },
};

/**
 * 본문 한 문단. `[[key]]`를 말풍선 용어로, `==구절==`을 형광펜으로 바꿔 그린다. 표시가 없으면 평범한 문단이다.
 */
export function AnnotatedText({ text, className }: { text: string; className?: string }): ReactNode {
  const { lang } = useLang();
  const annotate = (s: string) => s.split(/\[\[(\w+)\]\]/g).map((part, i) => {
    if (i % 2 === 0) return part;
    const entry = GLOSSARY[part]?.[lang];
    if (!entry) return part;
    return (
      <TermTip key={`${part}-${i}`} note={entry.note}>
        {entry.term}
      </TermTip>
    );
  });

  return (
    <p className={className}>
      <HighlightText text={text} render={annotate} />
    </p>
  );
}
