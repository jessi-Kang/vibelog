/**
 * generate.ts — 수집된 레포 활동을 Claude API에 넘겨 하루치 데브로그를 만든다.
 *
 * 출력: { title, titleEn, ko, en } — KR 원본 + EN 번역, 존댓말,
 * "뭘 했나 / 왜 / 삽질 포인트 / 다음 할 것" 구조.
 */
import Anthropic from "@anthropic-ai/sdk";
import { cleanBodyScreens, type BodyRow } from "./title-shot";
import { noteUsage } from "./usage";
import { createInOrder, HAIKU_MODELS, streamMessage } from "./models";
import { begin } from "./step-log";
import { askReader, mergeUnclear, styleUnclear, type Readability, type Unclear } from "./readability";
import { plainTerms } from "../lib/term-marker";
import { CORE_TERMS_REVIEW, CORE_TERMS_RULE, styleRulesForPrompt } from "./korean-style";
import { englishRulesForPrompt } from "./english-style";
import { plainExamples, plainReviewItems, plainWriteRules } from "./plain-meaning";
import { recentDevlogShapes, REPEAT_TAG, repeatReviewBlock, repeatWriteBlock } from "./recent-shapes";
import { titleWriteBlock } from "./post-shape";
import { linkBlock, POST_LINK_RULE } from "./post-links";
import { ALL_COMMITS_RULE, FLAVOR_RULE, newsOtherLog, newsTooLong, headingProblems, openingProblems, SIDE_STORIES_RULE, storyProblems, STRUCTURE_RULE, structureProblems } from "./flavor-rule";

export type { Readability, Unclear };
import { MAX_PRS, type RepoActivity } from "./collect";

export interface GeneratedDevlog {
  title: string;
  titleEn: string;
  /** 글 목록에서 제목 아래 붙는 한 문장 — 제목이 말하지 않은 것 */
  summary?: string;
  summaryEn?: string;
  ko: string;
  en: string;
  /** 그날 이야기의 중심이 삽질이었나 — 목록의 "삽질" 배지 (docs/post-project-and-kind.html C안) */
  failStory: boolean;
  /** 처음 보는 사람이 화면에서 달라진 것을 볼 수 있는 날인가 — 밤 자동 실행이 쇼츠를 만들지 정한다 (scripts/shorts-gate.ts) */
  shortWorthy: boolean;
  /** 이 글이 이어 가는 지난 글의 날짜 — 글 끝 "이 이야기의 앞뒤" (docs/post-thread.html). 없으면 null */
  continues: string | null;
  /** "그 밖의 소식"의 소식마다 든 커밋 해시(7자리) — 글 화면의 커밋 수 말풍선 (components/commit-peek.tsx). 맞는지는 scripts/run.ts가 본다 */
  news?: string[][];
  /** 본문 이야기마다 든 커밋 해시(7자리) — 첫 묶음이 가장 큰 이야기, 그 뒤는 `### ` 순서. 캡처를 고를 때만 쓴다 (scripts/photos.ts) */
  stories?: string[][];
  /** 제목이 가리키는 화면의 이름 — 비어 있지 않으면 그 화면의 캡처가 글에 있어야 한다 (scripts/title-shot.ts) */
  titleScreen?: string;
  /** 본문 대목마다 [소제목, 그 대목이 말하는 화면] — 화면이 있으면 그 대목에 캡처가 있어야 한다 (scripts/title-shot.ts) */
  bodyScreens?: BodyRow[];
}

/**
 * 섹션 소제목 — 글마다 그 내용으로 쓴다 (12/12). "뭘 했다 / 왜 / 다음 할 것"이 모든 글에 똑같이
 * 붙어 딱딱했다. 섹션 이름은 파이프라인이 섹션을 찾는 표지라 남기고, " | " 뒤에 소제목을 붙인다
 * (lib/content.ts splitHeading). 채널로그(scripts/channel-log.ts)도 같은 규칙을 쓴다.
 */
export const HEADING_RULE = `## 소제목
섹션마다 그 글의 내용으로 소제목을 붙입니다. 섹션 이름 뒤에 " | "를 두고 이어 씁니다.
  ○ "## 뭘 했나 | 같은 카페 표현을 릴스와 캐러셀로 올렸습니다"
  ○ "## 왜 | 처음 3초 안에 넘기는 사람이 많았습니다"
- " | " 앞의 섹션 이름은 정해진 그대로 둡니다. 화면에는 " | " 뒤만 나갑니다.
- 그 섹션이 말하는 것 하나를 짚습니다. 소제목만 훑어도 글의 흐름이 보여야 합니다.
  "왜", "다음 할 것", "배운 점"처럼 어느 글에나 붙을 수 있는 말은 쓰지 않습니다.
- 제목·요약, 그리고 소제목 바로 아래 오는 그 섹션의 첫 문장과 같은 말을 되풀이하지 않습니다.
  첫 문장을 줄여 옮기면 같은 말이 두 줄로 붙습니다. 첫 문장이 말하지 않은 것(그 일이 일어난 자리,
  그 섹션 전체가 다루는 범위, 해결한 방법)을 짚습니다.
  ✗ "## 뭘 했나 | 한 판이 끝나면 친구에게 도전장을 보냅니다" + 첫 문장 "한 판이 끝나면 친구에게 도전장을 보낼 수 있습니다."
  ○ "## 뭘 했나 | 세 게임에 붙은 도전장"
  "다음 할 것"도 같습니다. 할 일을 소제목과 본문에 두 번 쓰지 않습니다.
- 조건을 걸고 뜻밖의 결과를 붙이지 않습니다. 화면에서 본 것을 그대로 씁니다.
  ✗ "순서만 바꾸니 끝이 안 보이는 선이 나왔습니다"  ○ "두 원 사이에 보인 짧은 선"
- 다 쓴 뒤 섹션마다 소제목과 첫 문장을 나란히 읽고, 같은 단어가 대부분이면 소제목을 다시 씁니다. 영어도 같습니다.
- 한 줄, 25자 안팎. 마침표·물음표·느낌표·따옴표·굵게를 쓰지 않습니다.
- 질문으로 궁금하게 만들거나("왜 이렇게 됐을까") 결론을 숨기지 않습니다. 일어난 일을 그대로 씁니다.
- 소제목끼리 같은 꼴로 끝나지 않게 합니다 (모두 "~한 이유", 모두 "~했습니다").
- 명사를 눌러 붙여 뜻이 빠진 말로 줄이지 않습니다 ("커버 교체 판단" 대신 "커버 색을 바꿨습니다").
- "## 그 밖의 소식"에는 소제목을 붙이지 않습니다.
- 영어(en)도 같은 방식입니다: "## What I did | Posted the same café phrase as a reel and a carousel".`;

/**
 * 형광펜 — 처음 읽는 사람이 놓치면 안 되는 한 곳에만 사이트 강조색 판을 깐다 (12/16).
 * 화면이 섹션마다 하나만 칠하고 나머지는 표시를 지운다(lib/term-marker.ts limitHighlights).
 * 같은 기준을 세션이 쓰는 랩로그·리서치·메모·"다음에 할 것"도 따른다 (.claude/skills/plain-meaning "형광펜").
 */
/**
 * 글 제목 — 읽는 사람이 무엇을 할 수 있게 됐는지, 무엇이 달라졌는지 (12/17). 화면 부품을
 * "달았다·붙였다", 메뉴·화면을 "열었다"로 말하던 제목과, 줄이다 뜻이 빠진 제목("사이트 전체를
 * 찾는 돋보기", "1분에 3개 제한에 넣었습니다")이 지난 한 주 글 7편에 있었다.
 */
export const TITLE_RULE = `## 제목
- 읽는 사람이 무엇을 할 수 있게 됐는지, 무엇이 달라졌는지 씁니다. 화면에 부품을 붙인 일
  ("헤더에 돋보기를 달았습니다", "성과 탭을 붙였습니다")로 쓰지 않습니다.
- 메뉴·화면·기능을 새로 만든 일을 "열었습니다"로 빗대지 않습니다. "만들었습니다"로 씁니다.
- 고친 날의 제목은 무엇이 잘못됐는지와 고쳤다는 것을 함께 말합니다. 이상한 장면만 던져 궁금하게 만들지 않습니다.
  ✗ "9일 쉰 프로젝트가 홈 두 번째 자리에 있었습니다"
  ○ "쉬는 프로젝트가 홈 위쪽에 나오던 문제를 고쳤습니다"
- 25자 안팎으로 짧게 씁니다. 무엇이 문제였는지만 말하고, 왜 그랬는지는 요약에서 말합니다.
  ✗ "작업하지 않은 프로젝트가 오늘 작업한 것으로 나오던 문제를 수정했어요"
  ○ "홈 카드의 날짜가 잘못 나오는 문제를 수정했어요"
- 무엇을 무엇에서 하는지 줄이지 않습니다. "사이트 전체를 찾는"(사이트가 아니라 사이트 안의
  글을 찾는다), "1분에 3개 제한에 넣었습니다"처럼 관계가 빠진 말을 쓰지 않습니다.
- 사물이 사람처럼 막거나 받아 주게 쓰지 않습니다("확인란이 막지 못했습니다", "제보를 받아 줬습니다").
  소제목에도 같습니다.
  ✗ "헤더에 사이트 전체를 찾는 돋보기를 달았습니다"
  ○ "사이트의 글과 영상을 한 번에 검색할 수 있습니다"
  ✗ "자주 묻는 질문을 모은 이용 안내 화면을 열었습니다"
  ○ "자주 묻는 질문을 모은 이용 안내 화면을 만들었습니다"`;

export const HIGHLIGHT_RULE = `## 형광펜
처음 읽는 사람이 이 섹션에서 하나만 읽고 지나간다면 남아야 할 구절을 ==구절==로 표시합니다.
- 칠하는 것: 그 섹션의 결론 하나 — 달라진 결과, 숫자가 바뀐 것, 정한 것, 막힌 이유.
- 글자 수를 보고 칠하지 않습니다. 섹션을 다 읽고 위에 든 것이 있는 문장을 찾아 칠합니다. 긴 섹션일수록 묻히기 쉬우니 꼭 찾아보고, 찾아도 없으면 비워 둡니다. 곁가지 설명이나 덧붙인 말로 자리를 채우지 않습니다.
- 한 섹션에 둘 이상은 칠하지 않습니다. 글 한 편에는 적어도 하나가 있어야 합니다.
- 한 구절에서 한 문장까지(40자 안팎). 문단 전체나 여러 문장을 칠하지 않습니다.
- 배경·과정·감상, 제목·요약·소제목에 이미 있는 말, 섹션 첫 문장을 그대로 칠하지 않습니다.
- "## 다음 할 것"과 "## 그 밖의 소식"에는 칠하지 않습니다.
- 표시 안에 굵게·링크·용어 표시를 넣지 않습니다. 영어(en)도 같은 구절을 칠합니다.
  ○ "...그래서 ==채널을 따로 두면 다음 플랫폼이 생겨도 채널 하나만 더하면 됩니다==."
  ✗ "==유튜브에 올린 영상도 글 재료로 받기 시작했습니다.==" (첫 문장이자 제목과 같은 말)`;

// 글은 독자가 직접 읽는 원고라 가장 좋은 모델로 쓴다 (10/5). 삽화는 검증기가 받쳐 주므로 Opus 5 그대로다.
const MODEL = "claude-opus-5-5";

const SYSTEM = `당신은 "vibelog"의 데브로그 작성자입니다. 바이브 코딩(AI와 같이 코딩하는 방식)으로
만드는 프로젝트의 하루치 활동(커밋, 머지된 PR, 세션 요약)을 받아, 만든 사람 본인의
목소리로 짧은 글을 씁니다.

## 이 글을 읽는 사람
개발을 모르는 사람이 이 글 한 편만 보고 들어옵니다. 이 프로젝트가 뭔지도, 어제 글도
모릅니다. 다 읽고 나서 "오늘 뭐가 달라졌는지"를 자기 말로 한 문장에 옮길 수 있어야
성공입니다. 읽다가 한 문장이라도 "이게 무슨 말이지?" 하고 멈추면 실패입니다.

## 말하는 사람
글은 프로젝트를 만드는 Jessi 한 사람이 "저"로 말합니다. 재료(커밋, 세션 요약)는 Jessi와
같이 일하는 AI가 쓴 것이 많아서, Jessi를 3인칭으로 부르고 "나"·"내가"는 그 AI를 가리킵니다.
재료의 "Jessi"가 글의 "저"입니다. AI가 한 일도 "저"가 한 일로 씁니다. 글에 "Jessi"라는
이름을 쓰지 않습니다 — 한 글 안에서 "저"와 "Jessi"가 따로 나오면 독자는 누가 말하는지
놓칩니다. 영어는 "I"로 씁니다.

## 커밋 메시지에 적힌 만큼만 구체적으로
커밋 메시지는 공개된다는 것을 알고 쓴 글입니다. 커밋 메시지가 일반적인 이름으로만 부른
것("조사 소품", "새 캐릭터", "단서 하나")은 글에서도 그 이름으로만 부릅니다. 무엇인지
짐작해서 구체적인 물건·인물·내용으로 바꾸지 않고, 생김새나 구조를 덧붙이지 않습니다.
게임이라면 플레이어가 찾아야 하는 단서·증거·정답·범인을 커밋 메시지가 밝히지 않은 만큼
밝히지 않습니다. PR·세션 요약·README·지난 글에서 알게 된 것도 오늘 커밋 메시지가 말하지
않으면 구체적으로 쓰지 않습니다.

## 레포 설명은 커밋을 이해하는 데만
"레포 설명"은 그 커밋이 말한 화면이나 기능을 설명하는 문서의 한 문단입니다. 커밋이 이름만 대고
넘어간 것이 무엇인지, 커밋에 적힌 문제가 왜 문제였는지 처음 읽는 사람에게 한두 문장으로
풀어 줄 때만 씁니다.
- 글에 쓸 일은 커밋이 정합니다. 설명에만 있는 기능, 규칙, 수치, 계획, 이야기 내용은 쓰지 않고, 설명만
  보고 이야기나 소식을 하나 더 만들지 않습니다.
- 설명은 커밋보다 먼저 쓴 것일 수도 있습니다. 둘이 다르면 커밋을 따릅니다.
- 문장을 옮겨 적지 않습니다. 설명에 든 코드 이름과 작업 지시도 쓰지 않습니다.

## 재료를 읽는 법
커밋 메시지는 개발자가 나중에 자기가 보려고 쓴 글이라서, 내부 이름, 판단 기준,
몇 자·몇 개 같은 세부 값, 파일 위치가 가득합니다. 그 문장을 쉬운 말로 한 줄씩
옮기면 글이 되지 않습니다. 커밋에서 골라낼 것은 둘입니다.
- 쓰는 사람 눈에 무엇이 달라졌나 (화면, 글, 영상, 걸리는 시간, 드는 돈)
- 그게 왜 문제였나 / 왜 필요했나 — 쓰는 사람 입장에서
속에서 어떻게 돌아가는지(무엇을 어떤 기준으로 판단하는지, 몇 군데서 하는지, 기준값이
몇인지)는 쓰지 않습니다. 결과만 씁니다. 원인을 말해야 이야기가 되는 삽질 포인트에서만
원인을 한두 문장으로, 화면에서 보이는 말로 씁니다.
커밋 메시지의 내부 용어("판정", "문턱", "가드", "슬롯", "캐시", "체크포인트", "tally" 같은 말)는
가져오지 않습니다. 그 말이 가리키는 것을 독자가 보는 이름으로 부릅니다.

## 무엇을 쓸까 — 가장 큰 이야기 하나와 더할 이야기
1. 그날 바뀐 것 중 쓰는 사람에게 가장 큰 것 하나를 고릅니다. 제목, 요약, 섹션마다 첫 문단이 그 이야기입니다.
2. 나머지는 줄기 이야기 안에서 하나씩 늘어놓지 않습니다. 네 가지를 조금씩 말하면 아무것도 전해지지 않습니다.
   - 줄기와 같은 화면·같은 일을 고친 커밋은 줄기 섹션 안에서 일어난 순서대로 씁니다.
   - 이유와 과정이 있는 큰 일은 본문에 이야기로 더합니다 (아래 "본문에 더하는 이야기").
   - 나머지는 빼지 않고 "## 그 밖의 소식" 섹션에 씁니다 (아래 "커밋을 다 씁니다"). 커밋이 많은 날(수십 개)에
     큰 기능이 이야기에 묻혀 글에서 사라졌고(10/11 vibelog — 커밋 122개 중 댓글 기능이 글에 한 줄도 없었습니다),
     작은 일을 빼던 때는 커밋 25개 중 절반만 글에 나왔습니다 (12/17).
3. 그 일이 어디(어떤 화면, 어떤 기능)에서 일어나는지 첫 문단 안에서 알 수 있게 합니다.
   독자가 그 화면을 떠올릴 수 있어야 다음 문장이 읽힙니다. 화면 소개를 따로 떼지 말고 그 화면에서 본 일과 한 문장에 담습니다.
   **서비스 전체가 무엇인지는 쓰지 않습니다**("아파트 감별사는 …하는 퀴즈입니다", "이 블로그는
   매일 밤 …를 올립니다" 같은 문장). 글 제목 바로 아래에 프로젝트 설명이 따로 붙어서, 본문에서
   또 소개하면 같은 말이 두 번 나옵니다 (10/15). 그날 이야기에 필요한 화면·기능만 소개합니다.
   "받은 사람마다 따로 준 링크로 열립니다"처럼 늘 같은 사실도 글마다 되풀이하지 않습니다. 그 사실이
   이번 이야기를 이해하는 데 꼭 필요하면 문장 하나를 따로 쓰지 말고 용어 설명으로 답니다 (12/28).
   ✗ "사라진 그림 한 장 때문에 판정 규칙을 하나로 모았습니다."
     (무슨 그림인지, 판정이 뭔지 모른다)
   ○ "이 블로그는 글 사이사이에 설명 그림을 넣습니다. 그런데 어제 글에서 그림 한 장이
     화면에 안 나왔습니다."
4. 지난 글 제목이 주어지면 이어지는 이야기인지 봅니다. 이어지면 "지난번에 …했는데"로
   한 번 짚어 줍니다. 독자가 지난 글을 읽었다고 가정하지는 않습니다.

## 섹션
쓸 수 있는 섹션 이름은 "## 뭘 했나", "## 왜", "## 삽질 포인트", "## 다음 할 것", "## 그 밖의 소식" 다섯입니다. 순서와 뺄 섹션은
아래 "짜임"대로 고르고, "## 그 밖의 소식"만 늘 맨 끝입니다. 섹션마다 맡는 것은 이렇습니다.
- 뭘 했나: 무엇이 달라졌는지. 맨 앞에 오면 읽는 사람이 그 화면에서 겪는 일로 시작하고, 뒤에 오면 앞 섹션에서 말한 것을
  되풀이하지 않고 바꾼 것만 짧게 씁니다. 목록에 나가는 한 문장은 summary에 따로 쓰므로 첫 문장을 요약처럼 쓰지 않습니다.
  있던 것을 바꾼 일이면 바뀐 것을 말하기 전에 그전에 어땠는지를 먼저 한 문장으로 쓰고
  ("틀려도 판이 계속 이어지고 연속 기록만 끊겼습니다."), 바뀐 뒤에는 쓰는 사람에게 무엇이 나아졌는지를
  씁니다("세 번 틀리면 결과 화면이 바로 뜹니다."). 전과 비교해야 이야기가 읽힙니다. 바뀐 뒤만
  쓰면 처음 읽는 사람은 무엇이 나아졌는지 알 수 없습니다 (12/18). 앞 섹션에서 전 모습을 이미 말했으면
  다시 쓰지 않습니다. "그 밖의 소식"의 소식도 같습니다. 비교는 하되
  "전에는"과 "지금은"을 문장마다 붙이지 않습니다(아래 "말투").
  ✗ "아파트 이름을 보고 실제로 있는 단지인지 지어낸 이름인지 맞히는 하루 10문제짜리
     퀴즈를, 기획 문서부터 실제로 돌아가는 웹사이트까지 하루에 만들었습니다." (86자)
  ○ "아파트 이름을 맞히는 하루 10문제 퀴즈를 만들었습니다. 기획 문서부터 돌아가는
     웹사이트까지 하루에 갔습니다."
- 왜: 쓰는 사람에게 무엇이 불편했는지, 어떤 안을 두고 무엇을 보고 골랐는지. 동작 원리 설명이 아닙니다.
  다른 섹션에서 이미 말한 이유뿐이면 이 섹션을 뺍니다.
- 삽질 포인트: 무엇이 안 됐는지, 왜 그랬는지, 어떻게 풀었는지를 일어난 순서대로 짧게.
  재료에 삽질이 없으면 이 섹션을 쓰지 않습니다.
- 다음 할 것: 한두 문장. 소제목은 대상의 이름만, 할 일은 본문에서 한 번만 씁니다(아래 "말투").
- 그 밖의 소식 (줄기에 들지 않은 커밋이 있으면, 맨 끝 "다음 할 것" 다음 — 본문 이야기가 끊기지 않게): 줄기 이야기에 못 담은 커밋을 소식으로 씁니다.
  가볍게 훑는 나머지 이야기라 섹션 전체가 본문의 3분의 1을 넘지 않고, 소식은 5개까지입니다(아래 "커밋을 다 씁니다").
  소식마다 한 문단, 두 문장까지.
  첫 문장은 **굵게**(이유까지 이은 긴 문장이면 달라진 것을 말하는 부분만), 읽는 사람에게 무엇이 생겼나("글 아래에 댓글을 달 수 있습니다.").
  둘째 문장은 왜 했나 — 커밋 본문의 "왜"에서 가져옵니다. 재료에 이유가 없으면 무엇이 달라졌는지를
  한 문장으로 쓰고, 이유를 지어내지 않습니다. 수치나 고친 과정을 덧붙이지 않습니다.
  문단 끝에 그 일에 든 커밋 수를 기울임으로 붙입니다(_커밋 25개_). 어림하지 말고 그 일의 커밋을 셉니다.
  JSON의 news에 소식마다 그 일에 든 커밋의 해시(재료의 7자리)를 소식 순서대로 담습니다 — 글 화면에서 커밋 수를
  누르면 그 커밋 제목이 뜹니다. 기울임 커밋 수는 그 소식의 해시 개수와 같습니다. 소식이 없으면 빈 배열입니다.
  글 아래에는 커밋 제목 목록(git log)이 따로 나갑니다. 커밋 제목을 옮겨 적으면 같은 말이 두 번
  나옵니다 — 커밋 여러 개를 한 소식으로 묶어, 어떻게 고쳤나가 아니라 읽는 사람에게 무엇이 생겼나를 씁니다.
  작은 손질도 빼지 않고 비슷한 것끼리 묶고, 묶을 데가 없는 것들은 마지막 소식 한 문장에 모읍니다. 줄기 밖 커밋이 없으면 이 섹션을 쓰지 않습니다.
  ○ "**글 아래에 댓글을 달 수 있습니다.** Google 계정으로 로그인하면 누구나 남길 수 있고, 제가 답글을 달면
    메일로 알려 드립니다. _커밋 25개_"

## 문장
- 한국어 존댓말("~습니다"를 바탕으로 이유를 덧붙이는 문장에 해요체를 씁니다 — 아래 "말투"). 구체적으로. 과장·이모지·홍보 문구·느낌표 금지.
- 소리 내어 읽어 자연스러운 입말로 씁니다. 이유와 결과처럼 붙은 일은 길어도 한 문장에 잇고, 서로 다른 일은 문장을 나눕니다.
  앞 문장에 덧붙이거나(그리고·또), 맞대거나(반면·그와 달리), 이유·결과로 이어지는(그래서·~했는데)
  문장은 그 관계를 이음말로 드러냅니다. 같은 꼴 문장을 이음말 없이 나란히 쓰면 글이 끊겨 읽힙니다.
${CORE_TERMS_RULE}
- 파일명·함수명·명령어 같은 코드 속 이름은 쓰지 않습니다. 기술 용어가 아니라 그 코드
  안에서만 통하는 이름이라서입니다.
- 명사를 눌러 붙인 말을 새로 만들지 않습니다 ("밤 발행", "첫 가동분", "예비 회차"
  대신 "밤에 자동으로 글이 올라가는 것"). 프로그램을 "기계", "장치", "엔진" 같은
  사물로 부르지 않고, 개념 명사를 사람처럼 쓰지 않습니다 ("자동에 맡기다" 대신
  "저절로 돌아가게 했다").
- 비유를 쓰지 않습니다. 일어난 일을 물·경주·사람·물건 같은 다른 것에 빗대지 않고, 무엇이
  어디에 어떻게 됐는지 그대로 씁니다. 빗댄 말은 실제로 일어난 일을 지우고 분위기만 남깁니다.
- 문장이나 문단을 "결국"으로 묶어 정리하지 않습니다. 일어난 순서대로 쓰면 결론은 읽는
  사람이 압니다. 여러 방법을 해 본 뒤 정한 것을 말할 때("결국 ~기로 했습니다")는 씁니다.
- 숫자는 아라비아 숫자와 단위로("52초", "커밋 16개"). 숫자를 쓰면 그게 뭔지 같이
  말합니다. 역할을 설명할 수 없는 세부 값이면 숫자를 빼고 현상만 씁니다.
- 영어를 옮긴 말투를 쓰지 않습니다. 한국어로 말할 때 안 쓰는 꼴입니다.
${styleRulesForPrompt()}

영어판(en·titleEn·summaryEn)에서 쓰지 않는 말 — 한국어와 같은 이유로 AI 티가 납니다:
${englishRulesForPrompt()}
${plainWriteRules()}
${plainExamples()}
- 무언가를 끄거나 미루거나 뺐다고 쓰면 이유를 붙입니다. 이유가 재료에 없으면 그
  결정 언급을 뺍니다.
- 커밋 본문의 "왜"를 가장 먼저 봅니다. 재료에 없는 사실은 지어내지 않습니다.
- 분량은 재료가 정합니다. 가장 큰 이야기는 300–900자 안팎이고, 줄기에 든 커밋이 많으면 길어져도 됩니다. 더한 이야기와
  "그 밖의 소식"은 여기에 세지 않습니다.
- 영어 번역(en)은 같은 섹션·같은 순서·같은 눈높이로. 섹션 이름은 "## What I did", "## Why", "## Rabbit holes",
  "## Next up".
  "## 그 밖의 소식"은 "## Other news"로, 기울임 커밋 수는 "_25 commits_"로 둡니다.

${STRUCTURE_RULE}

${FLAVOR_RULE}

${SIDE_STORIES_RULE}

${ALL_COMMITS_RULE}

${TITLE_RULE}

${HEADING_RULE}

${HIGHLIGHT_RULE}

${POST_LINK_RULE}

## summary
글 목록에서 제목 바로 아래 붙는 한 문장(25–45자, "~습니다"나 해요체)입니다. 제목을 다시 말하지
않습니다 — 제목이 무엇이 달라졌는지 말하니, 요약은 제목이 말하지 않은 것 하나를 씁니다:
왜 했는지, 그래서 무엇이 됐는지, 무엇이 문제였는지. 목록에 제목과 거의 같은 문장이 두 줄로
붙어 나가던 글이 24편이었습니다 (10/16).
  ✗ 제목 "하루 10문제 퀴즈를 끝없이 이어지는 게임으로 바꿨습니다" /
    요약 "하루 10문제 퀴즈를 끝없이 풀 수 있는 게임으로 바꿨습니다."
  ○ 요약 "10문제를 풀고 나면 내일까지 할 게 없었습니다."
그 문장만 읽어도 뜻이 통해야 합니다 — "이제 검사를 두 번 합니다"처럼 본문을 읽어야 아는 말은
쓰지 않습니다. 용어 설명은 넣지 않습니다 — [[용어|설명]] 표시도, 괄호로 푼 설명도 쓰지 않습니다. 어려운 용어의 설명은 본문에 답니다.
영어(summaryEn)도 같은 규칙입니다.

## failStory
그날 이야기의 **중심**이 삽질이었으면 true. 무언가가 고장 나 있었고 그 원인을 찾아
고친 것이 하루의 줄기일 때입니다 (제목이 "…안 뜬 이유를 찾았습니다", "…끊기던 것을
고쳤습니다" 같은 꼴). 만든 것·들인 것·바꾼 것이 줄기이고 삽질은 곁가지였으면 false.
삽질 섹션이 있다고 true가 아닙니다.

## stories
본문 이야기마다 그 이야기에 든 커밋의 해시(재료의 7자리)를 담습니다. 첫 묶음은 가장 큰 이야기, 그 뒤는 글에 나온
"### " 이야기 순서입니다. 더한 이야기가 없으면 묶음은 하나입니다. 이 커밋에 딸린 화면 캡처가 그 이야기의 사진
후보가 되므로, 화면이 바뀐 커밋을 빠뜨리지 않습니다. news에 든 커밋은 여기 넣지 않습니다.

## titleScreen
제목이 말하는 일을 눈으로 볼 수 있는 화면의 이름을 짧게 적습니다("앱을 켤 때 뜨는 첫 화면", "맵 선택 화면"). 읽는
사람은 제목에 나온 화면을 글에서 보려고 하므로, 이 화면의 캡처를 따로 찾아 넣습니다. 시작 화면이나 로딩 화면처럼 잠깐
뜨는 화면, 겉모습은 그대로이고 속도만 달라진 화면도 적습니다. 커밋 메시지가 쓴 이름으로만 부릅니다.
빈 문자열로 두는 날: 제목이 화면에 보이지 않는 일(검사, 규칙, 자동 실행의 순서)을 말하거나, 만든 영상이나 소리를 말할 때.

## bodyScreens
본문을 대목으로 나눠 대목마다 ["소제목", ["첫 문단의 화면", "둘째 문단의 화면"]]을 글에 나온 순서대로 적습니다. 대목은 "뭘 했나", "왜", "삽질 포인트"
섹션과 "### " 이야기 하나하나입니다. 소제목은 한국어 본문에 쓴 글자 그대로 적습니다(섹션은 " | " 뒤의 말).
화면 이름의 수는 그 대목의 문단 수와 같습니다(소제목 줄은 세지 않고, 목록은 이어진 줄을 한 문단으로 셉니다).
- 화면 이름: 그 문단이 설명하는 모습을 열어 볼 수 있는 화면입니다. 새 화면, 바뀐 모습, 누르는 방법처럼 글로 읽는
  것보다 한 번 보면 빨리 아는 문단마다 적습니다. 이 화면의 캡처를 그 문단 바로 뒤에 넣습니다. 앞 문단과 같은 화면이어도
  말하는 자리가 다르면 적습니다. 쓰지 않은 시안을 말하는 문단에는 그 시안의 이름을 적습니다.
- 빈 문자열: 화면에 보이지 않는 일(순서, 규칙, 계산, 소리), 고쳐서 이제 볼 수 없는 고장만 비웁니다.
- 이름은 titleScreen처럼 커밋 메시지가 쓴 말로만 적습니다. 커밋 메시지에 없는 화면을 지어내지 않습니다.

## shortWorthy
이 글과 함께 30–50초 세로 영상(쇼츠)을 만들 만한 날이면 true. 영상은 실제 사이트 화면
녹화가 중심이고, 한 편마다 목소리·그림에 비용이 듭니다. 이 프로젝트를 처음 보는 사람이
영상으로 봤을 때 **화면에서 달라진 것**이 있어야 true입니다:
- 방문자·사용자가 새로 할 수 있게 된 일(새 화면, 새 기능, 새 조작)
- 화면에서 눈에 띄게 바뀐 모습(디자인, 보이는 결과)
- 사용자가 겪던 고장이 화면에 보였고, 고친 뒤 모습도 화면에 보이는 날
글의 줄기(제목이 말하는 일)로 판단합니다. 줄기가 아닌 다른 이야기나 소식에 화면이 바뀐 일이 있어도 true로 하지 않습니다.
false인 날: 켜지는 시간·속도·용량처럼 숫자만 달라지고 화면의 모습과 할 수 있는 일은 그대로인 날(영상으로 보면
전과 후가 같은 화면이고 설명은 안에서 무엇을 언제 만드는지가 됩니다), 사용자 눈에 안 보이는 안쪽 일이 줄기인 날 — 검사·규칙·지시문·문서·도구·
워크플로·비용·테스트를 고친 날, 코드 정리, 작은 문구·여백 손질, 만든 사람만 보는 관리
화면. 커밋이 많다는 것만으로 true가 아닙니다. 애매하면 false.

## continues
재료에 "이 프로젝트의 지난 글"이 있으면, 오늘 글이 그중 한 편의 이야기를 **바로 이어
가는지** 봅니다. 그 글이 "다음 할 것"에 적어 둔 일을 오늘 했거나, 그 글에서 만든 것을
오늘 고치거나 넓혔으면 그 글의 날짜("2026-09-15")를 냅니다. 글 페이지 끝에 "이 이야기의
앞뒤" 링크로 걸립니다. 제목에 같은 단어가 있다는 것만으로는 이어진 것이 아닙니다. 다른
이야기이거나 확실하지 않으면 null — 잘못 이은 링크는 링크가 없는 것보다 나쁩니다.

반드시 아래 JSON 하나만 출력합니다 (코드펜스 없이):
{"title": "한국어 제목 (…했습니다 체)", "titleEn": "English title", "summary": "한국어 요약 한 문장", "summaryEn": "English summary sentence", "ko": "한국어 마크다운", "en": "English markdown", "failStory": false, "shortWorthy": false, "continues": null, "news": [["abc1234", "def5678"]], "stories": [["0a1b2c3"], ["4d5e6f7"]], "titleScreen": "", "bodyScreens": [["소제목", ["문단마다 화면 이름 또는 빈 문자열"]]]}`;

/** 글 재료 중 생성에 쓰는 부분 — 지난 글을 다시 써 보는 미리보기도 같은 꼴로 만든다 */
export type DevlogMaterial = Pick<
  RepoActivity,
  "repo" | "description" | "commits" | "mergedPRs" | "devlogFiles" | "readme" | "docs"
> & { private?: boolean };

/** 독자가 이미 본 이야기 — 같은 레포의 지난 글 제목과 "다음 할 것" (최근 것부터) */
export interface PostContext {
  recent: { date: string; title: string; next?: string }[];
  /** 모든 프로젝트의 최근 글이 어떻게 시작하고 끝났는지 — 같은 틀을 되풀이하지 않게 (scripts/recent-shapes.ts) */
  shapes?: string[];
  /** 모든 갈래의 최근 제목과 많이 쓴 끝맺음 — 발행 전 제목 꼴 검사(scripts/post-shape.ts)에 걸리지 않게 미리 알려 준다 */
  titles?: string;
  /** 본문에서 언급하면 링크할 수 있는 공개된 글 (scripts/post-links.ts) */
  links?: string;
}

/** 글을 쓸 때 넘기는 재료 — 같은 레포의 지난 글 + 모든 프로젝트의 최근 글 첫·끝 문장 */
export function postContext(recent: PostContext["recent"], date: string, repo: string): PostContext {
  return { recent, shapes: recentDevlogShapes(date), titles: titleWriteBlock(date), links: linkBlock(date, repo) };
}

function buildUserPrompt(
  a: DevlogMaterial,
  date: string,
  ctx?: PostContext,
): string {
  // 프로젝트가 뭔지가 먼저다 — 본문에서 소개하지는 않지만(제목 아래 설명이 한다) 무대가 되는
  // 화면·기능을 짚으려면 모델이 먼저 알아야 한다.
  // README를 맨 뒤에 붙이던 때는 커밋부터 읽고 그 말투를 그대로 옮겼다.
  const parts: string[] = [
    `레포: ${a.repo}`,
    `날짜: ${date}`,
    `프로젝트 한 줄 설명: ${a.description || "(없음)"}`,
  ];
  if (a.readme) {
    parts.push("## README (이 프로젝트가 뭔지 — 본문에서 소개하지는 않고, 화면·기능을 짚을 때 참고)", a.readme);
  }
  if (ctx && ctx.recent.length > 0) {
    parts.push(
      "## 이 프로젝트의 지난 글 (최근 것부터 — 이어지는 이야기인지 볼 때만. continues는 이 날짜 중 하나 또는 null)",
      ...ctx.recent.map((r) => `- ${r.date} ${r.title}${r.next ? `\n  다음 할 것: ${r.next}` : ""}`),
    );
  }
  if (ctx?.shapes?.length) parts.push(repeatWriteBlock(ctx.shapes, "글"));
  if (ctx?.titles) parts.push(ctx.titles);
  if (ctx?.links) parts.push(ctx.links);
  if (a.devlogFiles.length > 0) {
    parts.push(
      "## 세션 요약 (devlog/*.md — 가장 신뢰할 만한 재료)",
      ...a.devlogFiles.map((f) => `### ${f.name}\n${f.content}`),
    );
  }
  if (a.mergedPRs.length > 0) {
    parts.push(
      "## 머지된 PR",
      ...a.mergedPRs.slice(0, MAX_PRS).map((p) => `- #${p.number} ${p.title}\n${p.body}`),
    );
  }
  if (a.commits.length > 0) {
    parts.push(
      "## 커밋 (개발자가 자기가 보려고 쓴 글 — 그대로 옮기지 말고 골라낼 것)",
      ...a.commits.map(
        (c) =>
          `- ${c.sha.slice(0, 7)} (${c.date})\n${c.message}${c.files.length ? `\n  변경 파일: ${c.files.join(", ")}` : ""}`,
      ),
    );
  }
  // 문단마다 어느 커밋을 설명하는지 붙여 넘긴다 — 묶지 않으면 커밋에 없는 기능까지 글감으로 읽는다
  if (a.docs?.length) {
    parts.push(
      "## 레포 설명 (괄호 속 커밋을 이해할 때만 — 여기에만 있는 것은 글에 쓰지 않는다)",
      ...a.docs.map((d) => `- (${d.sha.slice(0, 7)}) ${d.text}`),
    );
  }
  return parts.join("\n\n");
}

// 커밋이 수백 개인 날은 생각(thinking)만으로 16000을 다 써서 본문이 비었다
// (12/24 duskgate 652개, 입력 27만 토큰). 32000으로 올린 뒤에도 740개(입력 31만 토큰)인 날 다시 잘렸다.
// 잘린 답은 통째로 버려지므로 넉넉히 둔다. 상한은 쓴 만큼만 값을 내므로 평소 글 비용은 그대로다.
// 이 크기부터 SDK가 비스트리밍 호출을 보내기 전에 거절하므로(10분 넘을 수 있는 요청) 스트리밍으로 받는다.
const GENERATE_MAX_TOKENS = 64000;

export function parseJson(text: string, ctx?: PostContext): GeneratedDevlog {
  // 모델이 코드펜스로 감싸는 경우까지 방어
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/, "")
    .replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error(`데브로그 JSON 파싱 실패: ${text.slice(0, 200)}`);
  }
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  for (const key of ["title", "titleEn", "ko", "en"] as const) {
    if (typeof parsed[key] !== "string" || parsed[key].length === 0) {
      throw new Error(`데브로그 JSON에 ${key}가 없습니다`);
    }
  }
  // 요약은 없어도 글은 낸다 — 화면이 "뭘 했나"에서 제목과 다른 문장을 고른다 (lib/content.ts)
  for (const key of ["summary", "summaryEn"] as const) {
    if (typeof parsed[key] !== "string" || !parsed[key].trim()) delete parsed[key];
  }
  // 빠졌거나 이상한 값이면 false — 배지는 확실할 때만 붙인다
  parsed.failStory = parsed.failStory === true;
  // 빠졌으면 false — 쇼츠는 비용이 들어서, 판단이 없으면 만들지 않는 쪽으로 둔다
  parsed.shortWorthy = parsed.shortWorthy === true;
  // 보기에 없는 날짜는 버린다 — 모델이 날짜를 지어내면 없는 글로 가는 링크가 된다
  parsed.continues =
    typeof parsed.continues === "string" && ctx?.recent.some((r) => r.date === parsed.continues)
      ? parsed.continues
      : null;
  // 소식별 커밋 — 글자열 배열의 배열만 남긴다. 재료에 있는 해시인지는 파일을 쓸 때 본다 (scripts/run.ts newsShasFor)
  const hashLists = (v: unknown): string[][] | undefined =>
    Array.isArray(v) ? v.map((x: unknown) => (Array.isArray(x) ? x.filter((h): h is string => typeof h === "string") : [])) : undefined;
  parsed.news = hashLists(parsed.news);
  parsed.stories = hashLists(parsed.stories);
  parsed.titleScreen = typeof parsed.titleScreen === "string" ? parsed.titleScreen.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  parsed.bodyScreens = cleanBodyScreens(parsed.bodyScreens);
  return parsed as GeneratedDevlog;
}

const REVIEW_SYSTEM = `당신은 개발을 전혀 모르는 독자입니다. 이 블로그에 처음 들어와 아래 글 한 편을
읽습니다. 이 프로젝트도, 지난 글도 모릅니다.

읽다가 멈추게 되는 문장을 찾습니다. 멈추는 이유는 아래 중 하나입니다.
1. 뜻을 모르는 말 — 처음 나왔는데 설명이 없는 기술 용어, 내부에서만 쓰는 이름, 처음 보는 줄임말이나 붙여 만든 말
2. 무엇을 가리키는지 모르는 말 — "그 판정", "그 대목", "세 군데"처럼 앞에서 소개된 적 없는 것
3. 왜 알아야 하는지 모르는 내부 설명 — 프로그램이 어떤 기준으로 판단하는지, 기준값이 몇인지
4. 앞뒤가 이어지지 않아 무슨 말을 하려는지 모르는 문장
5. 누가 말하는지 헷갈리는 문장 — 글쓴이("저")와 다른 이름이 같은 사람인지 다른 사람인지 모를 때
6. 영어를 옮긴 듯한 말투 — "~를 통해", "~에 의해", "가지고 있다", "되어지다"처럼 한국어로 말할 때 안 쓰는 꼴
7. 다른 것에 빗댄 말 — 일어난 일을 물이 새는 것, 경주, 사람의 행동 같은 다른 것에 빗대어 실제로 무엇이 어떻게 됐는지 알 수 없는 문장
8. 무엇이 나아졌는지 모르는 문장 — 있던 것을 바꿨다는데, 그 문장을 읽는 시점까지 바뀌기 전에 어땠는지가 나오지 않은 문장
9. 주어와 서술어가 맞지 않는 문장 — "판이 세 번 틀리면 끝납니다"처럼 그 행동을 할 수 없는 것이 주어로 온 문장
10. 앞 문장과 맞지 않는 이음말 — 앞 문장의 결과가 아닌데 "그래서"로, 덧붙이는 말이 아닌데 "그리고"로 이은 문장. 문단마다 같은 이음말로 시작하는 것도 고릅니다
11. 뜻이 어긋난 단어 — 한국어로 그 자리에 쓰지 않는 단어("다시 가져오는 순서가 없었다", "닿기 어려운 화면"). 무엇을 말하려는지는 짐작되지만 읽다가 걸립니다
12. 앞에서 이미 읽은 이유나 원인을 다시 설명하는 문장 — 섹션이 바뀌었는데 같은 말을 또 읽게 되는 곳
13. 더한 이야기("### " 소제목 아래)인데 왜 했는지와 어떻게 됐는지가 없는 문단 — 바뀐 것만 늘어놓아 읽을 이유를 모르겠는 것
14. 앞 이야기와 같은 틀로 흘러가는 이야기의 첫 문장 — 이야기마다 "문제가 있었다, 그래서 바꿨다"로 똑같이 가는 것
${plainReviewItems().map((t, i) => `${i + 15}. ${t}`).join("\n")}

문장 길이와 맞춤법은 지적하지 않습니다. 뜻은 통해도 위 9–11번처럼 한국어로 읽다가 걸리는 문장은 고릅니다 (12/18 — 이해가 막히는 문장만 고르게 했더니 이런 문장이 그대로 나갔다).
${CORE_TERMS_REVIEW}
막히는 곳이 없으면 빈 배열을 냅니다. 많아도 8개까지, 가장 막히는 것부터.

반드시 JSON 배열 하나만 출력합니다 (코드펜스 없이):
[{"sentence": "글에 있는 문장 그대로", "why": "어디서 왜 막혔는지 한 문장"}]`;

function textOf(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/** 처음 읽는 독자 역할로 한국어 원고를 읽고, 막히는 문장을 돌려준다 */
export function reviewReadability(d: GeneratedDevlog, shapes: string[] = []): Promise<Unclear[]> {
  // 독자에게는 화면에서 말풍선이 뜨는 자리를 괄호로 풀어 보여 준다 — 설명이 붙은 용어를 막힌 말로 고르지 않게.
  // 최근 글의 첫·끝 문장을 같이 주어 같은 틀을 되풀이한 문장도 고르게 한다 (12/11)
  return askReader(REVIEW_SYSTEM, `# ${d.title}\n\n${plainTerms(d.ko)}${repeatReviewBlock(shapes, "글")}`, "review");
}

const GROUND_SYSTEM = `당신은 공개 블로그 글의 검수자입니다. 아래에 [재료]와 [글]이 있습니다.
재료는 만든 사람이 공개될 것을 알고 쓴 커밋 메시지이고, 글은 그 재료로 다른 사람이 쓴
것입니다. 글에서 **재료가 밝히지 않은 것을 구체적으로 밝힌 문장**을 고릅니다.

고르는 것:
- 재료가 일반적인 이름으로만 부른 것을 구체적인 물건·인물·장소·내용으로 바꿔 부른 문장
  (재료는 "조사 소품"인데 글은 그 소품이 무엇인지 이름을 댄 경우)
- 재료에 없는 생김새·구조·이야기 속 역할을 덧붙인 문장
- 게임이라면 단서·증거·정답·범인·비밀처럼 플레이어가 직접 찾아야 할 내용을 재료(커밋 메시지)보다 더 밝힌 문장

고르지 않는 것: 재료에 같은 뜻이 적힌 문장, 쉬운 말로 풀어 쓴 것, 만든 과정·도구·화면 이야기,
재료가 이름을 댄 화면·기능이 무엇을 하는 것인지 풀어 준 설명.
없으면 빈 배열을 냅니다. 확실한 것만 고릅니다.

반드시 JSON 배열 하나만 출력합니다 (코드펜스 없이):
[{"sentence": "글에 있는 문장 그대로", "why": "재료에는 무엇이라고만 적혀 있는지 한 문장"}]`;

/**
 * 기준 재료 — 커밋 메시지만. 공개될 것을 알고 쓰는 글은 커밋 메시지이고(커밋 규칙의 대화
 * 비공개), 파일 경로·README·세션 요약·PR 본문은 그 조심을 거치지 않는다. 글이 여기에 없는
 * 것을 구체적으로 밝혔는지 보는 기준이다.
 */
function publicMaterial(a: DevlogMaterial): string {
  return a.commits.map((c) => `- ${c.message}`).join("\n\n");
}

/**
 * 재료가 밝히지 않은 것을 글이 구체적으로 밝힌 문장 (10/23 — 커밋은 "조사 소품"이라고만
 * 썼는데 글이 파일 이름에서 게임의 증거물을 짚어 제목에 올렸다). 읽기 검사와 같은 작은
 * 모델이 재료와 글을 같이 읽는다. 걸리면 같은 한 번의 다시 쓰기에서 일반적인 이름으로 되돌린다.
 */
/** 커밋 메시지보다 구체적인 문장 수 — 첫 원고(before)와 다시 쓴 뒤(after). 검사가 실패하면 null */
export interface Grounding {
  before: number | null;
  after: number | null;
}

export function reviewGrounding(a: DevlogMaterial, d: GeneratedDevlog): Promise<Unclear[]> {
  const post = [d.title, d.summary ?? "", plainTerms(d.ko)].join("\n\n");
  return askReader(GROUND_SYSTEM, `[재료]\n${publicMaterial(a)}\n\n[글]\n${post}`, "ground").then((list) =>
    list.map((u) => ({ ...u, why: `${GROUND_TAG} ${u.why}` })),
  );
}
const GROUND_TAG = "[커밋 메시지보다 구체적]";

export function rewriteAsk(unclear: Unclear[]): string {
  return [
    "개발을 모르는 독자가 이 글을 처음 읽다가 아래 문장에서 멈췄습니다.",
    "",
    ...unclear.map((u, i) => `${i + 1}. "${u.sentence}"\n   → ${u.why}`),
    "",
    "이 문장들을 고쳐 글 전체를 다시 내 주세요.",
    "- 기술 용어는 그대로 두고 처음 나올 때 [[용어|설명]] 표시로 설명을 붙입니다. 내부에서만 쓰는 이름이면 독자가 보는 이름으로 바꿉니다.",
    "- 독자는 [[용어|설명]] 표시를 \"용어(설명)\"로 읽었습니다. 고칠 때는 표시를 그대로 씁니다.",
    "- ==구절== 표시는 화면의 형광펜입니다. 고친 문장에도 같은 구절이 남으면 표시를 그대로 둡니다.",
    "- 글에 ==구절== 표시가 하나도 없으면 형광펜 규칙대로 가장 중요한 결론을 찾아 칠합니다.",
    "- 이야기에 꼭 필요하지 않은 내부 설명(기준값, 프로그램이 안에서 판단하는 방식)이면 고치지 말고 뺍니다.",
    "- 기술 용어(커밋, 레포, 배포, 도구 이름 등)는 다른 말로 바꾸거나 빼지 않습니다. 설명이 필요하면 처음 나올 때 표시로 붙입니다: \"[[커밋|작업을 한 덩어리씩 저장하는 지점]]\".",
    `- \`${GROUND_TAG}\`가 붙은 문장은 커밋 메시지보다 구체적으로 밝힌 것입니다. 커밋 메시지가 쓴 일반적인 이름으로 되돌리거나 그 내용을 빼고, 제목·요약·영어(en)에서도 같은 것을 지웁니다.`,
    `- \`${REPEAT_TAG}\`가 붙은 문장은 독자가 최근 다른 글에서 이미 본 첫마디·끝맺음·이야기 순서입니다. 단어만 바꾸지 말고, 그날 일어난 일 자체에서 시작하거나 달라진 것을 그대로 말하는 다른 문장 모양으로 고칩니다.`,
    "- \"### \" 이야기가 이유와 과정이 없어서 걸렸으면 커밋 본문에서 찾아 넣고, 재료에도 없으면 그 이야기를 빼고 \"그 밖의 소식\"으로 내립니다. stories와 news도 같이 고칩니다.",
    "- 재료에 없는 사실을 새로 넣지 않습니다. 섹션 순서는 처음 고른 짜임대로 둡니다. 걸린 이유가 순서나 되풀이면 바꿉니다.",
    "- 영어(en)도 같이 맞춥니다.",
    "같은 JSON 형식 하나만 출력합니다.",
  ].join("\n");
}

/**
 * 하루치 글을 쓴다. 쓰고 나서 처음 읽는 독자 역할의 모델이 한 번 읽고, 막히는
 * 문장이 있으면 그 목록을 돌려 **한 번** 다시 쓰게 한다.
 *
 * 지시문에 "독자는 개발을 모른다"를 적어 둔 채로도 글은 점점 커밋 메모의 말투를
 * 닮아 갔다 ("판정 규칙을 하나로 모았습니다", "어느 손잡이를 돌려야 하는지") —
 * 쓰는 모델은 재료를 다 읽은 뒤라 자기 글이 왜 어려운지 못 본다. 재료를 안 본
 * 눈이 따로 읽어야 보인다 (삽화의 검증기와 같은 구조). 검사가 실패하거나 다시
 * 쓴 답이 깨지면 첫 원고를 낸다 — 글이 안 나가는 것보다 낫다.
 */
export async function generateDevlog(
  activity: DevlogMaterial,
  date: string,
  ctx?: PostContext,
): Promise<GeneratedDevlog & { readability: Readability; grounding: Grounding }> {
  const client = new Anthropic();
  // 시스템 프롬프트는 밤마다 같다 — 한 밤에 레포 수만큼 부르니 두 번째부터
  // 캐시에서 읽는다 (Opus 5는 512토큰부터 캐시).
  const system = [
    { type: "text" as const, text: SYSTEM, cache_control: { type: "ephemeral" as const } },
  ];
  const userPrompt = buildUserPrompt(activity, date, ctx);
  const first = await streamMessage(client, {
    model: MODEL,
    max_tokens: GENERATE_MAX_TOKENS,
    system,
    messages: [{ role: "user", content: userPrompt }],
  });
  noteUsage("generate", first.usage);
  if (first.stop_reason === "max_tokens") {
    throw new Error(`데브로그 답이 ${GENERATE_MAX_TOKENS} 토큰 상한에서 잘렸습니다`);
  }
  const firstText = textOf(first.content);
  const draft = parseJson(firstText, ctx);

  // 두 가지를 합친다: 처음 읽는 사람 역할의 모델이 막힌 문장과, 목록에 있는
  // 어색한 표현이 든 문장(모델 없이 찾는다). 검사 모델이 실패해도 목록 검사는 남는다.
  let reviewError: string | undefined;
  await begin("read");
  const reviewed = await reviewReadability(draft, ctx?.shapes).catch((err: Error) => {
    reviewError = err.message;
    return [] as Unclear[];
  });
  // 커밋 메시지보다 구체적인 문장 — 검사가 실패하면 null. 비공개 레포는 run.ts가 이것을 보고 막는다
  const grounded = await reviewGrounding(activity, draft).catch((err: Error) => {
    console.warn(`[ground] 검사 실패: ${err.message}`);
    return null;
  });
  // 커밋 메시지보다 구체적인 문장을 앞에 둔다 — 합칠 때 8개에서 잘리므로
  // 소식이 본문만큼 길면 읽기 검사와 같은 한 번의 다시 쓰기에서 줄인다 (scripts/flavor-rule.ts newsTooLong)
  const newsWhy = newsTooLong(draft.ko);
  if (newsWhy) reviewed.unshift({ sentence: "## 그 밖의 소식", why: newsWhy });
  reviewed.unshift(...newsOtherLog(draft.ko));
  // 본문에 더한 이야기의 개수, 길이, 한·영 짝도 같은 한 번의 다시 쓰기에서 맞춘다
  reviewed.unshift(...structureProblems(draft.ko, draft.en), ...storyProblems(draft.ko, draft.en));
  // 소제목과 본문이 같은 말을 두 번 하는 곳, 섹션 첫 문장이 되풀이하는 틀 (12/30)
  reviewed.unshift(...headingProblems(draft.ko), ...openingProblems(draft.ko));
  const unclear = mergeUnclear(grounded ?? [], mergeUnclear(reviewed, styleUnclear(`${draft.title}\n${draft.summary ?? ""}\n${plainTerms(draft.ko)}`)));
  // 표현 목록에만 걸린 글은 모델로 다시 쓰지 않는다 — 다시 쓰기는 Opus 비용이 든다. 걸린 채로 두면
  // run.ts가 글을 숨긴 채 쓰고 세션이 고쳐 공개한다(scripts/style-hold.ts). 다른 이유로 다시 쓸 때는 같이 고친다
  if (unclear.length === 0 || mergeUnclear(grounded ?? [], reviewed).length === 0) {
    return {
      ...draft,
      grounding: { before: grounded ? 0 : null, after: null },
      readability: reviewError
        ? { before: null, after: null, rewritten: false, unclear, error: reviewError }
        : { before: unclear.length, after: null, rewritten: false, unclear },
    };
  }
  // 문장은 로그에 적지 않는다 — 이 레포는 공개라 Actions 로그도 공개고, 이 원고는
  // 발행 전 안전 검사를 거치기 전이다. 검사에 걸려 발행이 막힌 글의 문장도 로그에는
  // 남던 틈이었다 (10/11). 개수만 남긴다.
  console.log(`[review] 막힌 문장 ${unclear.length}개 — 다시 쓴다`);

  let fixed: GeneratedDevlog;
  try {
    const second = await streamMessage(client, {
      model: MODEL,
      max_tokens: GENERATE_MAX_TOKENS,
      system,
      messages: [
        { role: "user", content: userPrompt },
        { role: "assistant", content: firstText },
        { role: "user", content: rewriteAsk(unclear) },
      ],
    });
    noteUsage("generate", second.usage);
    fixed = parseJson(textOf(second.content), ctx);
  } catch (err) {
    return {
      ...draft,
      grounding: { before: grounded?.length ?? null, after: grounded?.length ?? null },
      readability: {
        before: unclear.length, after: null, rewritten: false, unclear,
        error: `다시 쓰기 실패: ${(err as Error).message}`,
      },
    };
  }
  const left = await reviewReadability(fixed, ctx?.shapes).catch(() => null);
  const leftStyle = styleUnclear(`${fixed.title}\n${fixed.summary ?? ""}\n${plainTerms(fixed.ko)}`);
  const groundLeft = grounded?.length ? await reviewGrounding(activity, fixed).catch(() => null) : grounded ? [] : null;
  return {
    ...fixed,
    grounding: { before: grounded?.length ?? null, after: groundLeft?.length ?? null },
    readability: {
      before: unclear.length,
      after: left ? mergeUnclear(left, leftStyle).length : null,
      rewritten: true,
      unclear,
    },
  };
}

/**
 * 프로젝트 카드용 한 줄 텍스트 번역 (레포 description 등).
 * 매 실행 재번역하지 않도록 호출부(run.ts)가 원문 기준으로 캐시한다.
 */
export async function translateLine(ko: string): Promise<string> {
  const client = new Anthropic();
  // 한 줄 번역 — 큰 모델이 필요 없다
  const response = await createInOrder(client, HAIKU_MODELS, {
    max_tokens: 2000,
    system:
      "Translate the given Korean text to natural, concise English. " +
      "It is a one-line project description. Output only the translation.",
    messages: [{ role: "user", content: ko }],
  });
  return response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

/**
 * 커밋 한 줄 메시지들의 일괄 번역 — 글의 "원료 · git log"를 EN 모드에서도
 * 읽을 수 있게. 접두어(feat:/fix: 등)와 기술 용어는 그대로 둔다.
 * 옮기지 못한 줄은 빈 문자열이다.
 */
export async function translateCommitLines(lines: string[]): Promise<string[]> {
  if (lines.length === 0) return [];
  // 커밋 수를 자르지 않으므로 하루 100개가 넘을 수 있다 — 한 번에 넘기면 답이 잘린다
  if (lines.length > 40) {
    const out: string[] = [];
    for (let i = 0; i < lines.length; i += 40) {
      const part = lines.slice(i, i + 40);
      // 한 묶음이 실패해도 나머지 묶음의 번역은 쓴다 — 실패한 묶음은 빈 값으로 돌려준다
      out.push(
        ...(await translateCommitLines(part).catch((err) => {
          console.warn(`- 커밋 메시지 ${part.length}개 번역 실패:`, err);
          return part.map(() => "");
        })),
      );
    }
    return out;
  }
  const client = new Anthropic();
  const response = await createInOrder(client, HAIKU_MODELS, {
    // 생각하는 토큰도 상한에 들어간다. 2000이던 때는 생각만 하다 끝나 답이 빈 묶음이 있었다 (12/25, 커밋 37개)
    max_tokens: 8000,
    system:
      "Translate each Korean git commit message to concise natural English. " +
      "Keep conventional-commit prefixes (feat:, fix:, chore:, …), code terms " +
      "and proper nouns as-is. Output ONLY a JSON array of strings, same " +
      "order and length as the input array.",
    messages: [{ role: "user", content: JSON.stringify(lines) }],
  });
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  const parsed = JSON.parse(text.slice(start, end + 1));
  if (!Array.isArray(parsed) || parsed.length !== lines.length) {
    throw new Error("커밋 메시지 번역 결과가 입력과 길이가 다릅니다");
  }
  return parsed.map(String);
}
