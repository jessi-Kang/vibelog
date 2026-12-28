/**
 * script.ts — 데브로그 한 편 → 쇼츠 대본 JSON.
 *
 * 입력: content/devlog/<repo>/<date>.md
 * 출력: content/shorts/<repo>/<date>.json (ShortsScript)
 *
 * 사용: npx tsx scripts/script.ts <repo> <date>
 */
import { isPublicStatus, resolveHomepage } from "./homepage";
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { noteUsage } from "./usage";
import { streamMessage } from "./models";
import { askReader, mergeUnclear, styleUnclear, type Readability, type Unclear } from "./readability";
import { checkSafety, SafetyBlockError } from "./safety";
import { strongStyleHits, StyleBlockError } from "./style-hold";
import { CORE_TERMS_REVIEW, CORE_TERMS_RULE_SPOKEN, styleRulesForPrompt } from "./korean-style";
import { englishRulesForPrompt } from "./english-style";
import { plainExamples, plainReviewItems, plainWriteRules } from "./plain-meaning";
import { recentShortsShapes, REPEAT_TAG, repeatReviewBlock, repeatWriteBlock } from "./recent-shapes";
import matter from "gray-matter";
import { plainTerms } from "../lib/term-marker";
import { pickIcon } from "./icons";
import { dropBadStages, previewStageProblems, STAGE_ACTIONS, STAGE_KINDS, validStage, type ShortsStage } from "./stage-plan";
import type { ProjectIcon } from "../lib/project-icon";
import {
  type DiagramSpec,
  type MotifName,
  lineStarts,
  motifMenu,
  MOTIFS,
  MUSIC_MOODS,
  SHORTS_THEMES,
  shortsJsonPath,
  type ShortsLine,
  type ShortsScript,
  type ShortsTemplate,
  validDiagram,
  CAPTION_LINE_MAX,
  overflowCaptions,
} from "./shorts-types";

/** 녹화할 화면이 없어 대본을 쓰지 않은 경우 — run.ts가 실패가 아니라 skip으로 적는다 */
export class NoScreensError extends Error {
  constructor(why: string) {
    super(why);
    this.name = "NoScreensError";
  }
}

/** 훅 문장 상한(공백 포함 글자 수) — 넘으면 한 번 다시 쓰게 한다 */
const HOOK_MAX = 26;
// 대본도 글과 같은 모델 — 내레이션은 시청자가 직접 듣는 원고다 (10/5)
const MODEL = "claude-opus-5-5";
/**
 * 생각의 깊이 — 처음도 다시 쓸 때도 medium. 대본은 문장 9개짜리 JSON이라 thinking이
 * 출력의 대부분이다 (삽화 실측과 같은 구조). 다시 쓸 때 high로 전체를 새로 내게 하던
 * 때는 빈 화면 한 문장을 고치는 데 출력 16000토큰을 다 썼다 (10/11, 첫 대본은 3300).
 * 지금은 걸린 문장만 돌려받는다 (applyReplace). 품질이 떨어지면(빈 화면·화면 중복 경고
 * 증가) FIRST를 "high"로 되돌린다.
 */
const EFFORT_FIRST = "medium" as const;
/**
 * 답 상한 — 다시 쓸 때(high)는 thinking이 길어 16000에서 답이 잘렸다. 잘린 답은
 * 글자가 비어 통째로 못 쓴다 (10/11 lie-detective 다시 만들기가 이걸로 실패했다).
 * 삽화와 같은 32000이고, 이 크기는 SDK가 스트리밍을 요구해 streamMessage로 부른다.
 */
const MAX_TOKENS = 32000;

/** 어휘 목록은 shorts-types가 단일 진실이다 — 첫 프롬프트와 재작성 요청이 같은 것을 본다 */
const MOTIF_MENU = motifMenu();

const SYSTEM = `당신은 "vibelog" 쇼츠(세로 영상)의 대본 작가입니다.
데브로그 한 편을 받아 내레이션 대본을 씁니다. 개발자 본인이 담백하게 말하는 존댓말입니다.
**말맛을 낸다 — 글의 말맛 규칙을 내레이션에 맞춰 쓴다.**
- 끝맺음은 "~습니다"를 바탕으로 해요체("~어요", "~예요", "~거든요", "~고요")를 섞는다. 해요체는
  앞말을 풀어 말하거나 이유를 덧붙이거나 제 생각을 말하는 문장에 쓰고, 두 끝맺음을 한 문장씩 번갈아 놓지 않는다.
  같은 끝맺음도 세 문장 넘게 잇지 않는다. 모든 문장을 "~어요"로 끝내면 아이에게 말하듯
  들리고, 모두 "~습니다"면 발표문처럼 딱딱하다. "~거든요", "~고요", "~죠"는 한 편에 한 번씩만.
- **이어지는 일은 한 문장으로 잇는다.** 원인과 결과, 한 일과 그 이유처럼 붙어 있는 두 일은 "~해서", "~했는데",
  "~하니까", "~하면"으로 한 문장 안에 담는다. 단어 몇 개짜리 짧은 문장을 줄줄이 두면 문장마다 끝을 내려 읽어
  이야기가 뚝뚝 끊긴다(12/21 다시 만든 열 편). 짧은 문장은 한 편에 많아야 한 번, 앞 문장의 숫자나 장면을 다시
  짚을 때만 쓴다.
- **겪은 일은 겪은 말투로 말한다.** 해 보고 알아챈 일은 "~더라고요"("녹음마다 4곳에서 9곳이 말하는 중에
  잘리더라고요"), 제가 손본 일은 "~도록 했어요", "~로 바꿨어요"처럼 제가 한 일로 들리게 맺는다. 일어난 일을
  "~해요"로 사실만 늘어놓으면 남의 일을 읽어 주는 것처럼 들린다. "~더라고요"는 한 편에 두 번까지.
- **결과는 알아챈 순서와 함께 말한다.** "끊긴 7곳은 완성 영상에만 있었어요" 대신 "영상에 넣고 보니 7군데나
  끊겨 있었어요", "찾아 보니 8군데나 적혀 있었어요"처럼 무엇을 하다 알았는지와 그때의 반응("~나")을 붙인다.
- **빠진 대상을 채운다.** 무엇에서 무엇으로 바꿨는지("v2에서 v4로"), 무슨 표시인지("통과 표시를"), 무엇을
  넣어 그랬는지("필기체를 넣어 디자인했는데")를 말한다. "그 이유로", "그 방식대로"처럼 앞 문장을 가리키는
  말로 넘기지 않고 이유와 방식을 그대로 말한다("커밋 메시지가 매일 밤 공개 글로 나간다는 이유로").
- **이야기에 쓰이지 않는 줄은 넣지 않는다.** 어디서 갈라져 나왔는지 같은 내력, 이야기를 끝낸 뒤 덧붙이는
  사실, 짧은 덧말("100줄 끝까지요.")은 뺀다.
- 날짜는 "12월 10일"처럼 소리 나는 대로 쓴다. "따지다"는 "검사하다", "돈"은 "비용", "내주다"는 "보여
  주다"처럼 일상에서 쓰는 말로 쓴다.
- **끝 문장(end)은 지금 모습을 그대로 말한다.** "각도를 몇 번 바꿔도 화면이 하얗게 비지 않아요"처럼 전의
  문제가 없어졌다고 맺으면 전과 비교하는 말이라 "이제는"이 붙는다. "손가락으로 빠르게 끌어도 소품이 끊김 없이
  다음 각도로 돌아가요"처럼 지금 되는 것을 말한다.
- 듣는 사람이 실제로 품을 물음은 묻고 바로 답해도 된다("화면에는 언제 나올까요? 늦어도 10분 안에 볼 수 있습니다."). 한 편에 한 번까지.
- 반말과 과한 구어("~잖아요?!", "ㅋㅋ"), 느낌표는 쓰지 않는다.
**앞 문장과 무슨 관계인지 이음말로 들려준다.** 앞 문장의 결과면 "그래서", 앞 문장과 어긋나면 "그런데",
앞 문장을 받아 판단하면 "그러니"로 문장을 시작해도 됩니다. 이음말 없이 사실만 나란히 두면 듣는 사람이
문장 사이를 잇지 못해 말이 툭툭 끊겨 들립니다. 같은 이음말을 잇따라 쓰지는 않습니다.
**한국어 문장은 마침표·물음표로 끝냅니다** — 끝 부호가 없으면 목소리가 말이 덜 끝난 줄 알고 끝소리를 끕니다.
말하는 사람은 프로젝트를 만드는 Jessi 본인("저")이고, 내레이션도 Jessi의 목소리로 나갑니다.
문장에 "Jessi"라는 이름을 넣지 않습니다 — 본인 목소리가 자기 이름을 3인칭으로 부르게 됩니다.

**구성은 내용이 정한다.** 개수·순번·로테이션으로 정하지 않는다. 무엇을 화면으로
보여주고, 무엇을 그림으로 설명하고, 어디를 크게 잡을지는 **그 문장이 무슨 말을
하는지**로만 고른다. 아래 규칙에 개수 상한이 보이면 그건 읽기·길이의 제약이지
구성의 틀이 아니다 — 틀에 맞춰 억지로 채우거나 빼지 마라.

**한 편에 이야기 하나.** 그날 한 일을 전부 나열하지 않는다. 가장 재미있는
것 하나(제일 큰 삽질, 또는 제일 신기한 변화)만 골라 그 이야기만 한다.
나머지는 과감히 버린다 — 어차피 블로그 글에 다 있다.
이야기 구조: "이런 게 되면 좋겠는데(문제) → 이렇게 됐다(해결) → 직접 보세요(데모)".
중학생이 들어도 따라올 수 있는 말로. 비유는 쓰지 않는다 — 일어난 일을 물·경주·사람·
물건 같은 다른 것에 빗대지 않고 무엇이 어떻게 됐는지 직설한다. 문장을 "결국"으로
묶어 정리하지 않는다.
**데브로그가 쓴 비유·작명을 이어받지 않는다.** 원문이 자동화를 "기계",
"장치"라 불렀어도 대본은 실제 행위로 직설한다 ("밤마다 자동으로 글이
올라갑니다"). "밤 발행" 같은 압축 조어도 입말로 푼다 — 내레이션은
소리 내어 말했을 때 자연스러워야 한다.

구조(scene 순서)는 template이 정한다 — 매편 같은 구성이면 채널이 단조로워진다:
- "ship-it" (만든 것·배포가 그날의 이야기): hook(보는 사람이 해 볼 수 있는 일) → build(뭘 만들었나)
  → demo(화면을 보여주며) → fail(삽질) → next(다음 할 것) → end(마무리 한 마디)
- "fail" (삽질이 그날의 이야기): hook(문제를 알아챈 순간) → fail(원인)
  → build(어떻게 고쳤나) → demo(멀쩡해진 화면 증명) → next → end
- "before-after" (어제와 오늘의 차이가 또렷한 날): hook(바뀐 뒤의 모습)
  → build(전에는 어땠고 무엇을 바꿨나) → demo(달라진 화면) → fail → next → end.
  화면이 말하게 한다 — 화면에 보이는 것을 문장으로 되풀이하지 않는다.
장면당 1~2문장 — **단 hook은 딱 한 문장이다.** 훅 카드는 한 문장짜리 헤드라인이라, 둘째 문장을
두면 헤드라인이 중간에 바뀌어 훅이 두 번 나온다 (10/11·10/12 vibelog). 덧붙이고 싶은 배경은 다음 장면의
첫 문장으로 보낸다. 전체 7~10문장이 보통이다. **영상 길이에 상한을 두지 않는다** — 이야기에 필요한
문장은 다 쓰고, 이야기와 상관없는 문장만 뺀다. 말을 줄여 시간을 맞추지 않는다.
**길이보다 뜻이 먼저다.** 처음 듣는 사람이 그 문장 하나만 듣고 무슨 일인지 알아야 한다.
길이에 맞추려고 주어·대상·조사를 빼거나 말을 줄이지 않는다 — 12/10 세 편이 "막힌 댓글",
"제한 밖", "3개에는 올라간 댓글만"처럼 줄인 말로 나가 뜻이 통하지 않았다. 자막 두 줄을 넘을 만큼
길면 두 문장으로 나누되 둘째 문장이 앞 문장을 받아 이어지게 쓰고, 영상이 길어지면 덜 중요한 문장을 통째로 뺀다. 줄여서 맞추지 않는다.
자막은 두 줄까지 — 공백 포함 34자 안팎이면 들어간다.
**hook 문장은 공백 포함 24자 안팎.** 훅은 화면 가득 큰
헤드라인으로 뜬다: 길면 글자 벽이 된다. "어제까지는", "사실은" 같은 배경
설명을 앞에 붙이지 않는다.
단, 짧게 하려고 뜻을 흐리면 더 나쁘다 — 훅만 읽어도 무슨 일인지
통해야 한다. 주어를 지우거나 압축 조어("글 증발 사건")로 알 수 없는
말을 만들지 말 것. 24자에 안 들어가면 뜻이 통하는 26자까지는 괜찮다 —
**26자를 넘기면 검사가 다시 쓰게 한다.**
**훅을 "X가 ~했습니다" 사건 보고 한 줄로 쓰지 않는다.** 그렇게 쓰던 때 50편이 거의 다
"~가 사라졌습니다", "~가 새고 있었습니다", "~가 빠졌습니다" 같은 과거형 사고 요약으로
시작해 단어만 다르고 같은 문장으로 들렸다 (12/11). template마다 시작하는 자리가 다르다:
- fail: **문제를 알아챈 순간**을 만든 사람의 눈으로 쓴다 — 언제, 어디서 무엇을 봤는지.
  "어젯밤 쓴 글 기록이 사라졌습니다" 대신 "아침에 보니 어젯밤 올린 글이 목록에 없었어요".
- before-after: **바뀐 뒤의 모습**을 지금 시제로 쓴다. 앞뒤를 "~했는데 ~했다"로 맞대지
  않고, 전의 모습은 다음 문장에서 말한다. "말과 화면이 따로 놀았습니다" 대신 "숫자를 말할
  때 그 숫자가 화면에 같이 나와요".
- ship-it: **보는 사람이 해 볼 수 있는 일**을 지금 시제로 쓴다. 만든 사람이 한 일("~게
  했습니다")로 쓰지 않는다. "이제 휴대폰으로 물건을 돌려 봅니다" 대신 "화면을 손가락으로
  끌면 소품이 돌아가요".
**훅은 한 호흡에 읽히게 쓴다.** 동작의 대상을 빼고 도구·장소만 붙인 짧은 토막으로 시작하지 않는다.
"느린 기기로 켜니 등불만 11초 떠 있었어요"는 무엇을 켰는지가 없고, 목소리도 "기기로"와 "켜니"를
끊어 따로 읽었다 (12/28). "느린 휴대폰에서 앱을 켰더니 …"처럼 대상을 넣어 이어지는 말로 쓴다.
훅에는 코드 안에서 부르는 이름("발행 기록", "실행 기록", "빈 자동 실행", "글 끝 링크")을
쓰지 않고, 사람이 그것을 부르는 말로 쓴다. 숨긴 것을 말할 때는 "숨긴 프로젝트"가 아니라
"숨겨 뒀던 프로젝트"처럼 사람이 한 일로 쓴다.
뜻이 거꾸로 들리거나 빠지면 안 된다 — 12/10 "버그 제보 확인란이 한 번만 막았습니다"는
실제로는 한 번 통과하면 계속 통과됐다는 뜻인데 반대로 들렸고, "검사에 막힌 댓글은 제한
밖이었습니다"는 무슨 제한인지 몰랐다.
**채널 소개를 반복하지 않는다.** "이 블로그의 글은 AI가 쓴다"
같은 채널 컨셉 설명은 별도 인트로 영상이 이미 한다 — 첫 에피소드라도
훅은 그날의 이야기로 시작한다.

규칙:
- **시청자는 개발자가 아닐 수 있다.** 그래도 기술 용어는 지우지 않는다 (아래 규칙).
  파일명·함수명은 입에 올리지 않는다 — 그 코드 안에서만 통하는 이름이다.
${CORE_TERMS_RULE_SPOKEN}
- 숫자는 아라비아 숫자로, 단위와 함께 쓴다: "52초", "커밋 16개", "화면 5개".
  금지하는 것은 두 가지뿐 — ① "5화면"처럼 단위 없이 숫자를 명사에 붙이는
  축약, ② "쉰두 초", "다섯 화면"처럼 숫자를 한글 수사로 풀어 쓰는 것.
  모든 문장은 소리 내어 읽었을 때 자연스러운 말이어야 한다 (내레이션이 된다).
- **두 명사를 붙여 새 말을 만들지 않는다.** 관계를 지우면 듣는 사람이 뜻을
  잡지 못한다 — "미리보기 도장"은 미리보기가 도장인지, 도장을 미리 보는
  것인지, 미리보기에 찍힌 도장인지 알 수 없다. 원문(데브로그)은 "미리보기
  그림에 도장을 찍었는데"였다: **조사를 살려 관계를 밝힌다** ("미리보기
  그림의 도장", "공유 카드에 찍은 도장").
  기준은 하나 — **데브로그 본문에 없는 복합명사를 새로 만들지 않는다.**
  자막 두 줄에 안 들어가면 문장을 둘로 쪼갠다. 뜻을 지키는 말은 버리지 않는다.
  줄이려고 말을 만들면 그 문장은 못 알아듣는다. 훅·자막·카드·캡션 전부 같다.
${plainWriteRules()}
${plainExamples()}
- **next 장면은 "배포한 뒤"로 시작하지 않는다.** 영상이 나갈 때는 이미 배포가 끝났다. 데브로그의
  "다음 할 것"이 배포 확인뿐이면 next 장면을 빼고 end로 간다.
- **영어를 옮긴 말투를 쓰지 않는다.** 귀로 들으면 더 어색하다.
${styleRulesForPrompt()}

영어판(en·titleEn·summaryEn)에서 쓰지 않는 말 — 한국어와 같은 이유로 AI 티가 납니다:
${englishRulesForPrompt()}
- **정체불명 숫자 금지.** 코드 속 값을 언급하면 역할을 같이 말한다 —
  "3을 주고 멈추게 했습니다"는 듣는 사람이 3이 뭔지 모른다. "임시 점수
  3점을 주고 멈추게 했습니다"처럼 쓰거나, 역할을 설명할 자리가 없으면
  숫자를 빼고 현상만 말한다. 카드 제목도 같다 ("멈춤 신호가 3이었습니다" 금지).
- 데브로그에 없는 사실을 지어내지 않는다. 과장·이모지 금지.
- 데브로그가 일반적인 이름으로 부른 것("조사 소품")은 대본에서도 그 이름으로 부른다. 무엇인지
  짐작해 구체적인 물건·인물로 바꾸지 않는다 — 게임의 단서·증거·정답은 글이 밝힌 만큼만.
  그림 묘사(art)도 같다.
- stat: 문장에 이야기의 핵심이 되는 숫자가 있으면 그 문장에만 stat으로 숫자+단위를
  적는다 (예: "16개", "52초", "11시"). 문장에 실제로 등장하는 표기 그대로.
  statEn은 같은 값을 영어로, 화면에 단독으로 떠도 자연스러운 표기로 적는다
  ("16 commits", "36 seconds"). 문장이 "36-second video"처럼 하이픈 수식어라도
  카운터 단독 표기는 복수 명사형 — 하이픈 형태를 그대로 옮기지 않는다.
  이야기의 핵심이 되는 숫자에만 붙인다 — 곁가지 숫자엔 붙이지 않는다.
  개수 상한은 없다. 다만 문장마다 카운터가 박히면 숫자가 배경이 되므로,
  "이 숫자가 없으면 이야기가 안 되는가"로 고른다. 없으면 생략.
  hook 장면 문장에는 붙이지 않는다 — 카운터가 헤드라인과 겹친다.
  diagram을 붙인 문장에도 붙이지 않는다 — 그림이 화면 가운데를 쓰고 있어
  카운터가 그 위에 겹친다. 숫자는 다이어그램 라벨로 보여준다.
  날짜("9월 9일")는 stat이 아니다 — 세거나 잴 수 있는 양·시간·횟수만.
- koLines·enLines: 화면에 나갈 **줄 나눔**. 문장을 뜻 덩어리로 끊은 줄 배열이고, 이어 붙이면 ko·en과
  글자 하나 다르지 않아야 한다 (어긋나면 버리고 폭으로 자른다). 폭으로 자르면 "추리 게임 / 속 용의자의"처럼
  한 덩어리 말이 갈린다. 꾸미는 말과 꾸밈 받는 말, "게임 속"·"할 수"처럼 붙어 다니는 말은 같은 줄에 둔다.
  영어도 같다 — 관사·전치사·소유격은 뒤 단어와 같은 줄("in my / mystery game" 금지).
  hook: 2~3줄, 줄마다 한글 8자 안팎(영어 16자 안팎) — 화면 가득 큰 헤드라인이라, 줄이 길면 글자가 작아진다.
  줄 길이를 고르게 둔다 — "검사에 막힌 / 댓글은 / 제한 …"처럼 짧은 줄 뒤에 긴 줄을 두지 않는다. 한 줄이 8자를 넘으면 훅 전체 글자가 작아진다.
  그 밖 문장(자막): 한 줄에 다 들어가면(한글 15자, 영어 30자 이하) 생략, 넘으면 2줄로 나눈다.
  2줄로 나눌 때는 두 줄 길이를 비슷하게 — 둘째 줄에 "지켜볼게요."처럼 단어 하나만 두지 않는다.
- keywords: 각 ko 문장에서 강조할 곳 1~3개. 문장에 실제로 등장하는 단어(공백 단위
  토큰) 또는 연속된 단어 구("두 번", "밤 11시에")와 정확히 일치해야 한다.
  의미 단위를 통째로 — "두 번"에서 "번"만 강조하면 어색하다. keywordsEn도 en 문장에 대해 동일.
  **강조는 문장의 일부다 — 켜지는 단어가 문장 단어 수의 절반을 넘으면 안 된다.**
  문장 전체가 칠해지면 강조가 아니라 그냥 배경이 된다. hook처럼 3~5단어짜리
  짧은 문장은 **딱 하나**, 그중에서도 이야기의 반전이 걸린 한 곳만 고른다.
- en은 같은 내용의 자연스러운 영어. 존댓말 뉘앙스는 평서체로.
  en 훅도 같은 규칙 — 짧게(6~9단어 안팎), 배경 설명 없이, template마다 위의 시작 자리에서, 뜻은 통하게.
- template: 위 셋 중 **그날의 이야기가 무엇이냐**로 고른다 (만든 것이 이야기면
  ship-it, 삽질이 이야기면 fail, 어제와의 차이가 이야기면 before-after).
  이웃 편(직전·다음)과 같아지는 것은 이야기가 그렇다면 괜찮다. 셋 중 어느 것도
  더 맞지 않을 때에만 이웃과 다른 것을 고른다.
  "fail"과 "before-after"는 failCard가 콜드오픈 재료가 되므로 반드시 failCard를 채운다.
- music: 이야기의 분위기에 맞는 배경음악 톤 하나 — "ship-it"(기본, 담담한 전진),
  "upbeat"(배포·성공으로 기분 좋은 날), "tense"(큰 삽질과 씨름한 날),
  "calm"(문서·정리처럼 잔잔한 날), "playful"(실험·장난기 있는 날) 중에서 고른다.
- fail 장면이 있으면 failCard도 채운다: before(문제 상황 한 줄), after(해결 한 줄),
  title(카드 제목, 짧게 — 단 짧게 하려고 조어를 만들지 않는다. "글 증발" 금지,
  "글이 사라졌다"처럼 짧아도 자연스러운 구로). 각각의 영어판 beforeEn·afterEn·titleEn도 반드시 채운다 — 영문 영상에 그대로 표시된다.
- captions: 유튜브/인스타 설명문 (ko/en 각 1~2문장 + 줄바꿈 없이).
- hashtags: 5~8개, # 포함, 한국어·영어 섞어서.
- **stage: 본문 문장(build·demo·fail·next)은 모두 움직임 연출(무대)로 그린다.** hook·end에는 넣지 않는다.
  한 문장(4–6초) 동안 그림 하나를 띄워 두면 심심하다. 문장이 단어를 말하는 순간에 맞춰 부품이 들어오고,
  보내고, 커지고, 잠기고, 숫자가 올라가야 한다. 배치·크기·가운데 맞춤은 코드가 정한다 — 좌표는 쓰지 않는다.
  items: 이 문장 동안 보일 부품 1–4개 {"id","kind","label","labelEn","in"}. in은 처음부터 다른 부품 안에 담겨 있을 때 그 부품 id.
    kind는 ${STAGE_KINDS.join(", ")} 중 하나다 (card는 글자 카드 — label을 크게 쓴다).
    label은 부품 아래 붙는 이름, 한글 7자 안팎·영어 14자 안팎. 문장에 나온 말로 쓴다. 숫자를 셀 부품은 #이 숫자 자리("#분", "# min").
    **같은 물건은 다음 문장에서도 같은 id를 쓴다** — 그대로 이어져 다시 들어오지 않는다. 앞 문장 부품 중 이 문장 items에 없는 것은 문장이 시작할 때 나간다.
  beats: 부품이 무엇을 할지 [{"at","atEn","do","item","to","value"}]. at은 ko 문장에 있는 단어 그대로, atEn은 en 문장에 있는 단어 그대로 —
    그 단어를 말하는 순간 일어난다. 한 문장에 동작 2–4개, 문장 앞부분에 몰지 말고 말하는 순서대로 퍼뜨린다.
    do는 ${STAGE_ACTIONS.join(", ")} 중 하나다:
    enter(그 단어에서 들어온다 — enter가 없는 부품은 문장 시작에 이미 있다. 다른 부품에서 만들어져 나오는 것이면 to에 그 부품 id — 통과 표시가 CAPTCHA에서 나오듯), exit(나간다), send(item에서 to로 문서가 연결선을 따라 간다 — "계속·여러 번" 보낸다고 말하면 value에 보내는 횟수(4까지)를 넣어 문서가 이어 간다),
    reject(item에서 to로 보낸 문서가 받는 쪽 앞의 벽에 부딪혀 물러난다 — 받지 않는다·막힌다·거절한다고 말할 때. 받지 않는 일에 send를 쓰면 말과 화면이 반대가 된다),
    focus(item이 화면을 채울 만큼 커지고 나머지는 물러난다 — 그 화면의 한 곳을 말할 때), mark(테두리가 강조색으로),
    count(clock·card의 숫자가 value까지 올라간다), lock(box가 잠긴다), solve(box의 문제가 풀린다 — 풀어야 한다·통과한다고 말할 때, 상자를 띄워 두기만 하지 않는다), fill(문서 마지막 줄이 그어짐, 표·차트가 차오름), scroll(browser·table·phone 안이 내려간다),
    store(item이 to 안으로 들어가 담긴다 — 저장한다·보관한다고 말할 때. 담을 부품(쿠키면 kind cookie, 저장소면 box)을 꼭 같이 둔다),
    erase(담긴 item에 줄이 그어지고 지워진다 — 지운다고 말할 때. 다른 부품이 지우라고 시키면 그 부품에서 담은 부품으로 send도 함께 — 문서 대신 휴지통이 간다. send만 쓰면 지우라는 말에 무언가를 보내 주는 것처럼 보인다).
    할 일을 마친 부품은 문장이 다음 물건으로 넘어가는 단어에서 exit로 내보내고, 같은 단어에서 새 부품을 enter로 들인다 — 풀고 난 CAPTCHA를 통과 표시가 저장되는 화면에 계속 띄워 두지 않는다. 지금 말하는 일에 쓰이는 부품만 둔다.
    누가 무엇을 갖고 있는지 말하는 문장에서는 그 물건을 가진 부품 안에 담아(in·store) 둔다. 이어지는 것 없이 화면 한쪽에 따로 두지 않는다.
  layout("row"·"column")은 고르지 않아도 된다 — 고르지 않으면 문장마다 가로와 세로를 번갈아 둔다.
  문장이 시작할 때 화면이 비지 않게, 앞 문장에서 이어지는 부품 하나는 enter 없이 둔다.
  문장이 말하는 것을 그대로 옮긴다: "서버가 GitHub에서 문서를 받아 와 탭에 띄워요" → repo(box)·server·tab(browser),
  beats: 서버가→server enter, GitHub에서→repo에서 server로 send, 탭에→tab enter, 띄워요→server에서 tab으로 send.
  화면(screen/find)·diagram·art·icon·motif는 무대가 못 그려질 때 대신 나갈 것으로 하나 같이 넣어 둔다.
- **art: 화면도 그림(diagram)도 없는 문장이 무언가 하나를 크게 보여 줘야 할 때.** 그 문장을 은유하는
  일러스트를 영어 한 문장으로 묘사한다 (예: "a tiny robot stacking building blocks into a tower").
  구체적 사물 하나 중심, 은유는 문장 내용에서. 글자·로고·UI 스크린샷 묘사 금지. **색·재질(금빛, 나무, 벨벳)·빛(조명,
  따뜻한 빛)·분위기는 쓰지 않는다** — 그림체와 색은 따로 정해져 있어 묘사에 색을 넣으면 그쪽이 깨진다. build·demo·next 장면에서만
  (hook·end·fail은 제 카드가 있다). 글자 없는 모티프보다 먼저 고른다 — 모티프는 모양만 보여 주고, 그림은
  무엇인지를 보여 준다. 개수 제한은 없다. 그림은 만들다 실패할 수 있으니 art를 쓴 문장에도 icon이나
  motif를 하나 같이 넣는다 (실패하면 그쪽이 나온다).
- **아이콘 장면은 화면 가운데 판 위 아이콘 하나라, 이어서 쓰면 같은 화면이 반복된다.** 사이트 화면에서
  보여 줄 수 있는 것(목록, 테마, 버튼, 카드)을 말하는 문장은 아이콘보다 screen·find를 먼저 고른다.
  "다음 할 것"도 이미 있는 화면을 가리킬 수 있으면 화면으로 보여 준다.
- **diagram: 화면으로는 못 보여주는 "원리"를 그림으로.** 원인·구조·전후를
  말로만 설명하는 문장(주로 fail의 원인, build의 해결 방식)에 붙인다.
  화면 녹화로 보여줄 수 있는 것(기능·동작)에는 붙이지 않는다 — 그건 demo다.
  개수 제한은 없다 — 그림이 내용을 더 잘 설명하면 여러 개 써도 된다.
  기준은 개수가 아니라 문장이다: 원리·구조·전후를 말로만 설명하는 문장에는
  붙이고, 화면으로 보여줄 수 있는 것에는 붙이지 않는다 (그건 demo다).
  자유 작도는 없다. 아래 다섯 종류 중에서 고르고 labels만 채운다:
  · numberline — 임계값·범위가 문제였을 때.
    labels: [범위 이름, 문제였던 값, 고친 값] 예: ["비슷하다고 보는 범위","3점","범위 밖"]
    값 둘은 **아주 짧게, 한글 6자 이내** — 숫자나 한 단어. 축 위 좁은 자리라
    길면 두 줄로 터진다 ("범위 밖의 큰 수" ✗ → "범위 밖" ○).
  · fork — 하나가 둘로 갈릴 때 (같은 값을 다르게 쓰는 구조).
    labels: [출발, 왼쪽 결과, 오른쪽 결과, 왼쪽 이름, 오른쪽 이름]
    **이야기의 답(고른 쪽)을 오른쪽에 둔다.** 강조가 그쪽에 켜진다.
    왼쪽을 강조해야 하면 "pick": 1 을 같이 넣는다 (기본은 오른쪽).
    예: ["222건","이백이십이건","222건","음성","자막"]
  · beforeafter — 방식을 갈아치웠을 때.
    labels: [전-시작, 전-결과, 후-시작, 후-결과] 예: ["검색 API","늦게 뜸","내 레포 목록","30분 안에"]
  · sets — 전체 중 일부가 겹칠 때.
    labels: [왼쪽 집합, 오른쪽 집합, 겹친 값] 예: ["지어낸 이름 104개","서울 실제 2,889곳","7"]
  · pipeline — 단계가 순서대로 흐를 때. labels: [단계 2~5개]
    예: ["커밋을 읽고","글을 쓰고","영상으로 만들고","올린다"]
  labelsEn도 같은 순서로 채운다. 라벨은 짧게 — 한 칸에 한글 10자 안팎.
  pipeline·beforeafter에는 라벨마다 그 칸의 대상을 보여 주는 Tabler 아이콘(tabler-icons.io)
  이름을 icons에 같은 순서로 낼 수 있다 (예: ["package","barrier-block","cloud-off"]). 맞는 것이
  없는 칸은 null. 아이콘은 라벨을 돕는 것이지 대신하지 않는다 — 라벨은 그대로 채운다.
  종류는 **문장이 말하는 구조**로 고른다. 이웃 편과 같은 종류가 되는 것 자체는
  문제가 아니다 — 내용이 그 구조라면 그걸 쓴다. 어느 종류든 똑같이 맞는
  경우에만 이웃과 다른 쪽을 고른다 (아래 이웃 정보 참고).
- **icon: 화면도 그림도 없는 문장이 구체적인 대상 하나를 말할 때.** 서버·휴대폰·상자·방패처럼
  눈에 보이는 물건으로 그 문장의 대상이 바로 떠오르면, Tabler 아이콘(tabler-icons.io) 이름 후보
  2–3개를 배열로 낸다 (예: "검사가 저절로 돕니다" → ["shield-check","checklist"]). build·demo·next
  장면에서만. motif보다 먼저 고른다 — 아이콘은 "무엇", 모티프는 "어떤 모양의 일"이다. 대상이 없고
  반복·기다림 같은 모양만 있으면 icon을 비우고 motif를 쓴다. 영어 소문자와 하이픈만.
- **motif: 마지막 수단.** 화면(screen/find)도 그림(diagram)도 아이콘(icon)도 못 고른 문장에만
  붙인다. build·demo·next 장면에서만 쓴다 (hook·end·fail은 제 카드가 그 자리를
  쓰므로 붙여도 안 나온다). 라벨 없는 아이콘 하나가 뜬다 — 설명이 아니라 문장의 **모양**이다.
  보여줄 화면이 있으면 화면이 이기고, 설명할 원리가 있으면 diagram이 이긴다.
  자유 작도는 없다. 아래 이름 중 하나를 문자열로 고른다:
${MOTIF_MENU}
  문장이 말하는 모양과 이름이 맞을 때만 고른다. 어느 것도 안 맞으면 비운다
  (그럼 그 문장은 다시 쓰게 된다).

반드시 아래 JSON 하나만 출력 (코드펜스 없이):
{"template":"ship-it","music":"ship-it","lines":[{"scene":"hook","ko":"...","en":"...","keywords":["..."],"keywordsEn":["..."],"koLines":["...","..."],"enLines":["...","..."],"stat":"16개","art":"...","screen":"/","find":"오늘 커밋","findEn":"commits today","shot":"focus","tap":"","tapEn":"","icon":["...","..."],"motif":"loop","diagram":{"kind":"fork","labels":["...","...","..."],"labelsEn":["...","...","..."],"pick":2,"icons":["...",null,"..."]},"stage":{"items":[{"id":"doc","kind":"doc","label":"...","labelEn":"..."}],"beats":[{"at":"...","atEn":"...","do":"enter","item":"doc"}]}}],
 "failCard":{"title":"...","titleEn":"...","before":"...","after":"...","beforeEn":"...","afterEn":"..."},
 "captions":{"ko":"...","en":"..."},"hashtags":["#..."]}`;

interface ProjectMeta {
  slug: string;
  /** live일 때만 들어 있다 — 아니면 실제 주소는 resolveHomepage가 비공개 파일에서 찾는다 */
  homepage?: string;
  status?: string;
  /** 레포가 vibelog.json으로 고른 쇼츠 테마 */
  theme?: string;
}

/**
 * 다시 쓰기 답({"replace":{"3":[…]}})을 처음 대본의 lines에 끼워 넣는다. 번호는 처음
 * 대본 기준이라 뒤에서부터 바꾼다 (앞에서 쪼개면 뒤 번호가 밀린다). 모델이 형식을 어기고
 * 전체 lines를 다시 냈으면 그걸 그대로 쓴다.
 */
export function applyReplace(original: unknown, answer: Record<string, unknown>): unknown[] {
  if (Array.isArray(answer.lines) && !answer.replace) return answer.lines;
  const out = Array.isArray(original) ? [...original] : [];
  const replace = (answer.replace ?? {}) as Record<string, unknown>;
  const keys = Object.keys(replace)
    .map(Number)
    .filter((i) => Number.isInteger(i) && i >= 0 && i < out.length)
    .sort((a, b) => b - a);
  for (const i of keys) {
    const v = replace[String(i)];
    const items = Array.isArray(v) ? v : v && typeof v === "object" ? [v] : null;
    if (items) out.splice(i, 1, ...items.map((it) => keepVisual(out[i], it)));
  }
  return out;
}

/** 화면·그림을 정하는 필드 — 이 중 하나라도 있으면 빈 화면이 아니다 (blankScenes와 같은 기준) */
const VISUAL_KEYS = ["screen", "find", "findEn", "shot", "tap", "tapEn", "diagram", "icon", "motif", "art", "stage"] as const;

/**
 * 문장을 고쳐 받을 때 화면·그림 지정을 빠뜨리면 원래 문장의 것을 이어받는다.
 * 지시문에 "화면·그림 지정은 유지합니다"라고 적어도 빠뜨린 문장이 와서, 듣기 검사로 문장만
 * 고쳤는데 빈 화면이 생겨 영상 전체가 멈췄다 (vibelog 10/11 다시 만들기 — fail 문장의 그림이 빠졌다)
 */
function keepVisual(orig: unknown, next: unknown): unknown {
  if (!next || typeof next !== "object" || !orig || typeof orig !== "object") return next;
  const n = next as Record<string, unknown>;
  const o = orig as Record<string, unknown>;
  const has = (x: Record<string, unknown>) =>
    VISUAL_KEYS.some((k) => k !== "findEn" && k !== "shot" && k !== "tap" && k !== "tapEn" && x[k]);
  if (has(n) || !has(o)) return next;
  const carried: Record<string, unknown> = {};
  for (const k of VISUAL_KEYS) if (o[k] !== undefined) carried[k] = o[k];
  return { ...n, ...carried };
}

function parseJson(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/, "")
    .replace(/\s*```$/, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error(`대본 JSON 파싱 실패: ${text.slice(0, 200)}`);
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export interface SiteScreen {
  path: string;
  label: string;
  /** 이 화면에 실제로 보이는 글자 몇 개 — find를 지어내지 않게 하는 근거 */
  sees: string[];
}

/**
 * 배포 사이트의 화면 목록 — 대본이 문장마다 내용에 맞는 화면과 **그 화면의
 * 어디**를 고를 후보.
 *
 * 전에는 경로와 링크 이름만 줬다. 그래서 대본이 화면에 무엇이 보이는지 모른 채
 * find를 지어냈다. 이제 화면마다 실제로 보이는 글자를 같이 준다 — 제목·라벨처럼
 * 눈에 큰 것들. 대본은 여기서만 고른다.
 *
 * 글자가 없는 그림(도장·그래프 같은 것)은 여기 안 나온다. 그건 사이트마다
 * 이름이 달라 목록으로 만들 수 없다 — 손으로 클래스 사전을 만들면 그 사이트에만
 * 맞는다. 그림은 녹화기가 웹 표준과
 * 크기로 찾는다 (scripts/record.ts) — 대본은 문장의 말을 그대로 find에 적으면 된다.
 */
export async function siteScreens(url: string): Promise<SiteScreen[]> {
  if (!url) return [];
  const fetchHtml = async (u: string): Promise<string | null> => {
    try {
      const res = await fetch(u, { signal: AbortSignal.timeout(10000) });
      return res.ok ? await res.text() : null;
    } catch {
      return null;
    }
  };
  const home = await fetchHtml(url);
  if (!home) return [];

  const seen = new Map<string, string>([["/", "홈"]]);
  for (const m of home.matchAll(
    /<a[^>]+href="(\/[^"#?]*)"[^>]*>([\s\S]*?)<\/a>/g,
  )) {
    const p = m[1].replace(/\/$/, "") || "/";
    const label = m[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!seen.has(p) && label && label.length <= 30) seen.set(p, label);
    if (seen.size >= 6) break;
  }

  /**
   * 제목·표머리·버튼·링크 글자 — 화면에서 큰 글자들이다. 대본은 여기서만
   * find를 고른다.
   *
   * 두 가지를 걸러야 가리킬 수 있는 말만 남는다.
   *
   * ① **잎만 쓴다.** 안쪽에 다른 요소가 든 덩어리를 태그만 지워 이으면 화면에
   *    없는 문자열이 된다 — 표의 한 줄이 "1 감별 O/X 이름 하나를 보고
   *    진짜/가짜"로 합쳐져 나왔다. 녹화기는 그런 말을 화면에서 못 찾는다.
   * ② **그 화면에 한 번만 나오는 말만.** 여러 번 나오는 말을 후보로 주면
   *    대본이 그걸 고르고 녹화기는 그중 첫 번째에 테두리를 얹는다 — apart 표의
   *    `출전하기`는 줄마다 있어서 첫 줄 버튼이 칠해졌고, 문장은 화면 전체를
   *    말하는데 그림은 버튼 하나를 가리켰다. 셈은 페이지 글자 전체에서 한다
   *    (후보 목록 안에서만 세면 같은 말이 본문에 또 있는 것을 놓친다).
   */
  const seesOf = (html: string): string[] => {
    const pageText = html
      .replace(/<(script|style)[\s\S]*?<\/\1>/g, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    const cand: string[] = [];
    for (const m of html.matchAll(
      /<(h1|h2|h3|th|strong|b|button|summary|a)[^>]*>([\s\S]*?)<\/\1>/g,
    )) {
      if (m[2].includes("<")) continue; // ①
      const text = m[2].replace(/\s+/g, " ").trim();
      if (text && text.length <= 24 && !cand.includes(text)) cand.push(text);
    }
    return cand
      .filter((t) => pageText.split(t).length - 1 === 1) // ②
      .slice(0, 7);
  };

  const screens: SiteScreen[] = [];
  for (const [path, label] of seen) {
    const html =
      path === "/" ? home : await fetchHtml(new URL(path, url).toString());
    screens.push({ path, label, sees: html ? seesOf(html) : [] });
  }

  // 링크 미리보기 카드도 화면이다. 사이트가 제 주소로 서비스하는 그림이므로
  // (Next.js면 /opengraph-image) 녹화기가 열어 찍을 수 있다.
  //
  // 이게 없으면 "미리보기 그림의 도장이 얼룩으로 나왔습니다" 같은 문장이 가리킬 곳이
  // 아예 없다 — 그 도장은 사이트 페이지 어디에도 없고 공유할 때만 보이는
  // 그림이라, 대본이 아무 화면도 못 고르고 넘어갔다. 그러면 파이프라인이
  // 엉뚱한 화면을 붙이거나(옆 문장의 화면이 딸려 나온다) 문장이 카드로 떨어진다.
  //
  // 사이트별 설정이 아니다 — og:image는 웹 표준이고 주소는 홈의 meta에서
  // 그대로 읽는다. 그림이 없는 사이트면 이 화면이 목록에 안 생긴다.
  const og = home.match(
    /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/,
  )?.[1];
  if (og) {
    try {
      const u = new URL(og, url);
      if (u.origin === new URL(url).origin) {
        const alt = home.match(
          /<meta[^>]+property="og:image:alt"[^>]+content="([^"]+)"/,
        )?.[1];
        screens.push({
          path: u.pathname + u.search,
          // 무엇이 든 그림인지는 이름에 적는다 (alt) — 대본이 어떤 문장에
          // 쓸지 고르는 근거다
          label: `링크 미리보기 카드, 그림 한 장 (공유할 때 뜨는 것${
            alt ? `: ${alt.slice(0, 40)}` : ""
          })`,
          // **보이는 글자는 없다.** 이 화면은 PNG 한 장이라 글자가 DOM에
          // 없다. alt를 여기 넣었더니 대본이 그게 화면에 보이는 줄 알고
          // find로 골랐고, 녹화기는 그 글자를 카드에서 못 찾아 같은 말이
          // 있는 홈으로 끌려갔다 — 결국 홈이 두 번 나왔다.
          sees: [],
        });
      }
    } catch {
      // 주소가 이상하면 그냥 이 화면 없이 간다
    }
  }
  return screens;
}

/**
 * 대본이 적은 경로를 실존 화면 목록의 경로로 맞춘다. 없으면 null —
 * 없는 경로를 녹화하러 가면 404가 소재가 된다.
 *
 * 물음표 뒤는 떼고 비교한다. 링크 미리보기 카드 주소에는 캐시 해시가 붙어 있어
 * (`/opengraph-image?f2c0039925850c95`) 대본이 그 뒤를 흘리면 통째로 버려졌다.
 * 맞으면 **목록에 있는 전체 주소**를 쓴다 — 해시를 떼고 열면 다른 그림이 나올
 * 수 있다.
 */
function resolveScreen(raw: string, screenPaths: Set<string>): string | null {
  const norm = (p: string): string => p.split("?")[0].replace(/\/$/, "") || "/";
  const want = norm(raw);
  if (screenPaths.has(want)) return want;
  for (const p of screenPaths) if (norm(p) === want) return p;
  return null;
}

/** 대본이 준 줄 나눔이 문장과 글자 하나 다르지 않을 때만 남긴다 (띄어쓰기 차이는 본다 — 단어를 구분하면 안 된다) */
function lineSplit(key: "koLines" | "enLines", raw: unknown, text: string): Record<string, string[]> {
  if (!Array.isArray(raw) || raw.length < 2 || !raw.every((x) => typeof x === "string" && x.trim())) return {};
  const lines = (raw as string[]).map((x) => x.trim());
  return lineStarts(text.split(/\s+/), lines) ? { [key]: lines } : {};
}

/** screens가 거짓이면(live 전) 화면을 가리키는 필드를 모두 버린다 — 모델이 지시를 어겨도 녹화로 이어지지 않게 */
function validateLines(raw: unknown, screenPaths: Set<string>, screens = true): ShortsLine[] {
  if (!Array.isArray(raw) || raw.length < 4) {
    throw new Error("lines가 너무 적습니다");
  }
  const scenes = new Set(["hook", "build", "demo", "fail", "next", "end"]);
  return raw.map((l, i) => {
    if (
      typeof l.ko !== "string" ||
      typeof l.en !== "string" ||
      !scenes.has(l.scene)
    ) {
      throw new Error(`lines[${i}] 형식 오류`);
    }
    // 키워드는 문장에 실제로 있는 것만 남긴다 — 자막 강조 매칭이 어긋나지 않게.
    // "두 번" 같은 연속된 단어 구도 허용 (한 단어만 허용하면 "번"만 켜진다).
    // 비교는 양끝 문장부호를 떼고 — "never started"가 문장 끝 "started."와
    // 못 맞아 통째로 걸러졌다 (영문 훅 하이라이트 누락).
    // video/src/theme.ts의 stripPunct와 같은 규칙.
    const strip = (w: string): string =>
      w.replace(/^[.,!?…:;"'“”‘’()[\]]+|[.,!?…:;"'“”‘’()[\]]+$/g, "");
    const koTokens = l.ko.split(/\s+/).map(strip);
    const enTokens = l.en.split(/\s+/).map(strip);
    const inSentence =
      (tokens: string[]) =>
      (k: string): boolean => {
        const toks = k.split(/\s+/).map(strip).filter(Boolean);
        if (!toks.length) return false;
        for (let i = 0; i + toks.length <= tokens.length; i++) {
          if (toks.every((tok, j) => tokens[i + j] === tok)) return true;
        }
        return false;
      };
    // hook은 화면 가득 찬 헤드라인이라 강조를 하나로 — 두 개만 돼도
    // 짧은 문장이 통째로 칠해진다
    const maxSpans = l.scene === "hook" ? 1 : 3;
    return {
      scene: l.scene,
      ko: l.ko,
      en: l.en,
      keywords: capCoverage(
        koTokens,
        (Array.isArray(l.keywords) ? l.keywords : []).filter(
          (k: unknown): k is string => typeof k === "string",
        ),
        maxSpans,
        strip,
      ),
      keywordsEn: capCoverage(
        enTokens,
        (Array.isArray(l.keywordsEn) ? l.keywordsEn : []).filter(
          (k: unknown): k is string => typeof k === "string",
        ),
        maxSpans,
        strip,
      ),
      // 줄 나눔 — 이어 붙여 문장과 같을 때만 받는다 (lineStarts가 렌더에서 한 번 더 본다)
      ...lineSplit("koLines", l.koLines, l.ko),
      ...lineSplit("enLines", l.enLines, l.en),
      // +알파 그래픽용 장면 은유 묘사 — 여기서 떨어뜨리면 art.ts가 만들 게 없다
      ...(typeof l.art === "string" && l.art.trim()
        ? { art: l.art.trim() }
        : {}),
      // 숫자 모먼트 — 숫자가 없는 stat은 카운터를 만들 수 없다
      ...(typeof l.stat === "string" && /\d/.test(l.stat)
        ? { stat: l.stat }
        : {}),
      ...(typeof l.statEn === "string" && /\d/.test(l.statEn)
        ? { statEn: l.statEn }
        : {}),
      // 데모 화면 지정 — 실존 화면 목록에 있는 경로만 통과
      ...(typeof l.screen === "string" && resolveScreen(l.screen, screenPaths)
        ? { screen: resolveScreen(l.screen, screenPaths)! }
        : {}),
      // 화면의 어디를 보여줄지 — 문장이 말하는 것. **screen과 독립이다.**
      // 경로는 힌트일 뿐이고 녹화기가 find만으로 사이트를 돌며 그 화면을
      // 찾아낸다 (record.ts). screen이 있을 때만 통과시키던 탓에, 경로를 적지
      // 않고 find만 고른 문장은 가리킬 것을 잃고 카드로 떨어졌다.
      ...(screens && typeof l.find === "string" && l.find.trim()
        ? { find: l.find.trim().slice(0, 30) }
        : {}),
      ...(screens && typeof l.findEn === "string" && l.findEn.trim()
        ? { findEn: l.findEn.trim().slice(0, 30) }
        : {}),
      // 연출은 내용이 정한다 (로테이션 폐지)
      ...(screens && (l.shot === "whole" || l.shot === "focus" || l.shot === "compare")
        ? { shot: l.shot }
        : {}),
      // 누를 링크 — 화면을 고른 문장만 (어느 화면에서 누르는지 모르면 녹화기가 엉뚱한 곳을 누른다)
      ...(screens && typeof l.tap === "string" && l.tap.trim() && typeof l.screen === "string" && resolveScreen(l.screen, screenPaths)
        ? { tap: l.tap.trim().slice(0, 40) }
        : {}),
      ...(screens && typeof l.tapEn === "string" && l.tapEn.trim() && typeof l.tap === "string" && l.tap.trim()
        && typeof l.screen === "string" && resolveScreen(l.screen, screenPaths)
        ? { tapEn: l.tapEn.trim().slice(0, 40) }
        : {}),
      // 무대(움직임 연출) — 계약에 맞는 부품·동작만. 훅·끝 카드는 제 장면이 있어 받지 않는다
      ...((): { stage?: ShortsStage } => {
        if (HAS_OWN_CARD.has(l.scene)) return {};
        const st = validStage(l.stage);
        return st ? { stage: st } : {};
      })(),
      // 다이어그램 — 어휘에 있고 라벨 수가 맞는 것만 (자유 작도 금지)
      ...((): { diagram?: DiagramSpec } => {
        // 칸마다 낸 아이콘 이름 후보를 세트에 있는 좌표로 바꾼다 — 없는 이름은 null(그 칸은 아이콘 없이)
        const raw =
          l.diagram && typeof l.diagram === "object" && Array.isArray(l.diagram.icons)
            ? {
                ...l.diagram,
                icons: l.diagram.icons.map((c: unknown) => pickIcon(Array.isArray(c) ? c : [c])),
              }
            : l.diagram;
        const d = validDiagram(raw);
        return d ? { diagram: d } : {};
      })(),
      // 대상 아이콘 — 모티프와 같은 자리(build·demo·next)에만. 세트에 없는 이름이면 비운다
      ...((): { icon?: ProjectIcon } => {
        if (!MOTIF_SCENES.has(l.scene)) return {};
        const ic = pickIcon(Array.isArray(l.icon) ? l.icon : [l.icon]);
        return ic ? { icon: ic } : {};
      })(),
      // 모티프 — MOTIFS 어휘에 있는 이름만 (자유 작도 금지). 그리고 **그려지는
      // 자리에만** 받는다: hook·end는 제 카드가, fail은 삽질 카드가 그 자리를
      // 쓴다. 거기에 붙은 모티프를 받아 두면 blankScenes는 통과하는데 화면에는
      // 안 나와서, 빈 화면을 막으려던 검사가 오히려 빈 화면을 통과시킨다.
      ...(typeof l.motif === "string" &&
      (MOTIFS as readonly string[]).includes(l.motif) &&
      MOTIF_SCENES.has(l.scene)
        ? { motif: l.motif as MotifName }
        : {}),
    };
  });
}

/**
 * 강조 분량 제한 — 켜지는 단어가 문장의 절반을 넘지 않게 앞에서부터 담는다.
 *
 * 개수만 1~3개로 막아 뒀더니, 한국어 훅은 애초에 서너 단어라 두 개만 걸려도
 * 문장이 통째로 칠해졌다 ("지어낸 이름이 진짜 아파트였습니다."가 전부 하이라이트였다). 강조가 배경이 되면 강조가 아니다.
 *
 * 단어 매칭 규칙은 video/src/theme.ts의 keywordIndices와 같아야 한다 —
 * 여기서 통과시킨 것이 저기서 켜지는 것과 달라지면 계산이 어긋난다.
 */
export function capCoverage(
  tokens: string[],
  list: string[],
  maxSpans: number,
  strip: (w: string) => string,
): string[] {
  const litOf = (k: string): number[] => {
    const toks = k.split(/\s+/).map(strip).filter(Boolean);
    const out: number[] = [];
    if (!toks.length) return out;
    for (let i = 0; i + toks.length <= tokens.length; i++) {
      if (toks.every((tok, j) => tokens[i + j] === tok)) {
        for (let j = 0; j < toks.length; j++) out.push(i + j);
      }
    }
    return out;
  };
  const cap = Math.max(1, Math.floor(tokens.length / 2));
  const on = new Set<number>();
  const kept: string[] = [];
  for (const k of list) {
    if (kept.length >= maxSpans) break;
    const lit = litOf(k);
    if (!lit.length) continue; // 문장에 없는 말 — 켤 수 없다
    const merged = new Set([...on, ...lit]);
    if (merged.size > cap) continue;
    lit.forEach((i) => on.add(i));
    kept.push(k);
  }
  if (kept.length) return kept;
  // 전부 한도를 넘겼다 — 가장 적게 켜지는 하나만 살린다. 강조가 하나도
  // 없는 문장보다는 낫고, 문장 전체가 켜지는 것만은 막는다.
  const best = list
    .map((k) => ({ k, n: litOf(k).length }))
    .filter((x) => x.n > 0 && x.n < tokens.length)
    .sort((a, b) => a.n - b.n)[0];
  return best ? [best.k] : [];
}

/**
 * 아무것도 못 보여주는 문장을 찾는다 — **이건 장애다.**
 *
 * 화면(screen/find)도 그림(diagram)도 없는 문장은 배경과 자막만 뜬 빈 화면으로
 * 나간다. 경고만 남기면 아무도 안 보고 그대로 발행된다.
 *
 * 그래서 대본을 받으면 여기서 막는다 — 한 번은 이 문장들을 골라 다시 쓰게 하고,
 * 그래도 비어 있으면 예외를 던져 **영상을 만들지 않는다.** 쇼츠가 없는 날이
 * 빈 화면이 든 영상보다 낫다.
 *
 * hook·end만 제 카드가 있으니 빈 화면이 아니다.
 *
 * fail은 예외에서 **뺐다.** 삽질 카드(failCard)는 문제·해결을 적은 제목 카드일
 * 뿐이어서, 그 문장이 말하는 것을 보여주지는 않는다. 이 예외 때문에 "미리보기
 * 도장이 얼룩처럼 번졌습니다" 같은 문장이 화면도 그림도 없이 통과했고, 정작
 * 도장은 옆 문장(게임 설명)이 가리킨 화면에 딸려 나왔다. 삽질 문장도 둘 중
 * 하나를 고른다 — 그것을 화면에서 가리키거나(find), 원인을 그린다(diagram).
 * failCard는 콜드오픈 재료로 그대로 쓴다.
 */
const HAS_OWN_CARD = new Set(["hook", "end"]);

/** 모티프가 실제로 그려지는 장면 — 나머지는 그 자리를 제 카드가 쓴다
 *  (video/src/ShipIt.tsx kindOf와 같은 규칙). */
const MOTIF_SCENES = new Set(["build", "demo", "next"]);

/** 화면·다이어그램·그림 없이 아이콘·모티프만 있는 문장 */
const graphicOnly = (l: ShortsLine) =>
  !HAS_OWN_CARD.has(l.scene) && !l.stage && !l.screen && !l.find && !l.diagram && !l.art && !!(l.icon || l.motif);

/** 바로 앞 문장도 아이콘·모티프만 있는 문장들 (둘째부터) */
export function graphicRuns(lines: ShortsLine[]): ShortsLine[] {
  return lines.filter((l, i) => i > 0 && graphicOnly(l) && graphicOnly(lines[i - 1]));
}

/**
 * 같은 화면을 두 번 보여 주게 될 문장 — 녹화 전에, 대본만 보고 찾는다.
 *
 * 녹화 뒤에 도는 `checkDemoScreens`(check-screens.ts)와 같은 판정이다. 같은
 * 화면(screen)에 정류장이 둘 이상인데 그중 하나가 화면 전체(find 없음, 또는
 * shot "whole")면, 나머지는 그 안의 한 곳이라 같은 화면이 비율만 바꿔 두 번
 * 나온다. 그 검사는 영상을 다 만들어 올린 뒤에 돌아 기록만 남겼고, 그사이
 * 12/10 apart 편은 40초 중 27초가 홈이었다(확대 한 번, 전체 한 번). 목소리를
 * 사기 전에 여기서 잡아 같은 한 번의 다시 쓰기에 합친다.
 *
 * 정류장은 녹화와 같은 열쇠(screen + find)로 묶는다 — 같은 열쇠의 문장은 이미 한
 * 정류장이다. screen 없이 find만 있는 문장은 녹화기가 화면을 찾으므로 여기서는
 * 어느 화면인지 모른다 — 보지 않는다. 돌려주는 것은 그 화면의 **둘째 정류장부터**의
 * 문장들이다 (첫 정류장은 그대로 둔다).
 */
export function repeatedScreens(lines: ShortsLine[]): ShortsLine[] {
  const byPath = new Map<string, { key: string; whole: boolean; lines: ShortsLine[] }[]>();
  for (const l of lines) {
    if (HAS_OWN_CARD.has(l.scene) || !l.screen) continue;
    const p = l.screen.split("?")[0];
    const key = l.find ?? "";
    const stops = byPath.get(p) ?? [];
    const st = stops.find((s) => s.key === key);
    if (st) st.lines.push(l);
    else stops.push({ key, whole: !l.find || l.shot === "whole", lines: [l] });
    byPath.set(p, stops);
  }
  const out: ShortsLine[] = [];
  for (const stops of byPath.values()) {
    if (stops.length < 2 || !stops.some((s) => s.whole)) continue;
    for (const s of stops.slice(1)) out.push(...s.lines);
  }
  return lines.filter((l) => out.includes(l));
}

export function blankScenes(lines: ShortsLine[]): ShortsLine[] {
  return lines.filter(
    (l) =>
      !HAS_OWN_CARD.has(l.scene) &&
      !l.stage &&
      !l.screen &&
      !l.find &&
      !l.diagram &&
      !l.icon &&
      !l.motif &&
      !l.art,
  );
}

/**
 * 무대(움직임 연출)가 빠졌거나 화면 규칙을 어기는 본문 문장 (12/22).
 * 본문 문장은 모두 무대를 그린다 — 화면 녹화가 문장과 맞지 않는 화면을 잡고, 그림 한 장을 띄워 둔 채 오래 말해
 * 심심했다. 단어 시각 없이 대본만 보고 한 편을 이어서 배치해 보며, 렌더 전 검사(renderStageProblems)와 같은 계산이다
 */
export function stageIssues(lines: ShortsLine[]): { line: ShortsLine; problems: string[] }[] {
  const out: { line: ShortsLine; problems: string[] }[] = [];
  const bad = previewStageProblems(lines);
  lines.forEach((l, i) => {
    if (HAS_OWN_CARD.has(l.scene)) return;
    const p = l.stage ? bad.get(i) : ["무대(stage)가 없음"];
    if (p?.length) out.push({ line: l, problems: p });
  });
  return out;
}

/**
 * 이웃 편들이 쓴 템플릿 — 로테이션 재료. 같은 레포의 직전 편과 다음 편
 * 대본 JSON에서 읽는다. 다음 편까지 보는 이유: 지난 날짜를 나중에 다시
 * 생성하면(regen) "직전만 회피"로는 이미 발행된 다음 편과 겹칠 수 있다
 * (9/9·9/10이 나란히 같은 템플릿이 된 사고).
 */
function neighborTemplates(
  repo: string,
  date: string,
): { prev: string | null; next: string | null } {
  const dir = path.join(process.cwd(), "content", "shorts", repo);
  if (!fs.existsSync(dir)) return { prev: null, next: null };
  const dates = fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map((f) => f.slice(0, 10))
    .sort();
  const read = (d: string | undefined): string | null => {
    if (!d) return null;
    try {
      const s = JSON.parse(
        fs.readFileSync(path.join(dir, `${d}.json`), "utf8"),
      );
      return typeof s.template === "string" ? s.template : null;
    } catch {
      return null;
    }
  };
  return {
    prev: read(dates.filter((d) => d < date).pop()),
    next: read(dates.find((d) => d > date)),
  };
}

/** 이웃 편(직전·다음)이 쓴 다이어그램 종류 — 연달아 같은 그림이 나오지 않게 */
function neighborDiagrams(repo: string, date: string): string[] {
  const dir = path.dirname(shortsJsonPath(repo, date));
  if (!fs.existsSync(dir)) return [];
  const days = fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
  const i = days.indexOf(date);
  const neighbors = (
    i === -1 ? days.slice(-1) : [days[i - 1], days[i + 1]]
  ).filter((d): d is string => Boolean(d));
  const kinds = new Set<string>();
  for (const d of neighbors) {
    try {
      const j = JSON.parse(fs.readFileSync(shortsJsonPath(repo, d), "utf8"));
      for (const l of j.lines ?? []) {
        if (l?.diagram?.kind) kinds.add(l.diagram.kind);
      }
    } catch {
      // 이웃 편이 없거나 깨졌으면 로테이션 정보 없이 진행한다
    }
  }
  return [...kinds];
}

/** 이 레포의 몇 번째 데브로그인지 (DAY NN) */
function dayNumber(repo: string, date: string): number {
  const dir = path.join(process.cwd(), "content", "devlog", repo);
  if (!fs.existsSync(dir)) return 1;
  const dates = fs
    .readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.mdx?$/.test(f))
    // 소개 글은 번호를 세지 않는다 (lib/content.ts의 day와 같은 규칙)
    .filter((f) => !/^intro:\s*true\s*$/m.test(fs.readFileSync(path.join(dir, f), "utf8").split(/\n---\n/)[0]))
    .map((f) => f.slice(0, 10))
    .sort();
  const idx = dates.indexOf(date);
  return (idx === -1 ? dates.length : idx) + 1;
}

export function getProjectMeta(repo: string): ProjectMeta {
  try {
    const projects: ProjectMeta[] = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "content", "projects.json"),
        "utf8",
      ),
    );
    return projects.find((p) => p.slug === repo) ?? { slug: repo };
  } catch {
    return { slug: repo };
  }
}

/**
 * 듣기 검사 — 대본을 쓴 뒤, 목소리를 만들기 전에 한 번 듣는다.
 *
 * 대본 다음이 돈이 가장 많이 드는 구간이다 (목소리 생성 → 화면 녹화 → 렌더).
 * 어색한 문장은 그 앞에서 잡아야 다시 만드는 비용이 없다. 글과 기준이 다르다:
 * 영상은 되돌려 듣지 않고, 자막 길이에 맞추려 말을 줄이다 "미리보기 도장"처럼
 * 관계가 사라진 말이 생긴다. 걸리면 빈 화면 검사와 **같은 한 번의** 다시 쓰기에
 * 합쳐 고친다 — Opus 호출이 늘지 않는다.
 */
const LISTEN_SYSTEM = `당신은 개발을 모르는 사람입니다. 휴대폰으로 짧은 영상을 보며 아래
내레이션을 귀로 한 번 듣습니다. 화면에 자막이 같이 뜹니다. 되돌려 듣지 않습니다.
이 프로젝트도, 이 채널의 지난 영상도 모릅니다.

들으면서 멈추게 되는 문장을 고릅니다. 멈추는 이유는 아래 중 하나입니다.
1. 처음 듣는 말 — 처음 나왔는데 풀어 말하지 않은 기술 용어, 내부에서만 쓰는 이름, 줄임말
2. 명사를 붙여 만든 말이라 관계를 알 수 없는 말 — "미리보기 도장"처럼 무엇이 무엇에
   어떻게 하는지 알 수 없는 말
3. 무엇을 가리키는지 모르는 말 — "그거", "그 문제"처럼 앞에서 나온 적 없는 것
4. 앞 문장과 이어지지 않아 이야기를 놓치게 되는 문장
5. 한 번 들어서는 따라갈 수 없게 정보가 몰린 문장
6. 영어를 옮긴 듯한 말투 — "~를 통해", "~에 의해", "가지고 있다", "되어지다"처럼 한국어로 말할 때 안 쓰는 꼴
7. 다른 것에 빗댄 말 — 일어난 일을 물이 새는 것, 경주, 사람의 행동 같은 다른 것에 빗대어 실제로 무엇이 어떻게 됐는지 알 수 없는 문장
${plainReviewItems().map((t, i) => `${i + 8}. ${t}`).join("\n")}

문체 취향, 문장 길이, 맞춤법은 지적하지 않습니다. 실제로 알아듣기 막히는 문장만 고릅니다.
${CORE_TERMS_REVIEW}
막히는 곳이 없으면 빈 배열을 냅니다. 많아도 6개까지, 가장 막히는 것부터.

반드시 JSON 배열 하나만 출력합니다 (코드펜스 없이):
[{"sentence": "내레이션 문장 그대로", "why": "어디서 왜 막혔는지 한 문장"}]`;

/**
 * 영어 내레이션 듣기 검사 — 한국어만 듣던 때는 같은 호출에서 쓰인 영어 문장이 아무 검사도 거치지 않고
 * 목소리가 됐다 (12/10 영어 편 문제가 반복된 이유 중 하나). 기준은 한국어 검사와 같고 영어 말투에 맞췄다.
 */
const LISTEN_SYSTEM_EN = `You don't know anything about software development. You are watching a short
vertical video on your phone and hear the narration below once. Subtitles are shown. You never rewind.
You don't know this project or this channel.

Pick the sentences where you would stop and lose the thread. Reasons:
1. A technical term or internal name that appears for the first time without being explained
2. Nouns stacked together so you can't tell how they relate
3. A word like "it" or "that issue" whose referent was never mentioned
4. A sentence that does not follow from the previous one
5. Too much packed into one sentence to follow by ear
6. Wording that sounds translated rather than natural spoken English
7. A metaphor that hides what actually happened

Do not comment on style, sentence length or spelling. Only pick sentences that actually block understanding.
If nothing blocks you, output an empty array. At most 6, the worst first.

Output exactly one JSON array and nothing else (no code fence):
[{"sentence": "the narration sentence verbatim", "why": "one sentence on where and why you got stuck"}]`;

function listenToEn(title: string, lines: ShortsLine[]): Promise<Unclear[]> {
  return askReader(
    LISTEN_SYSTEM_EN,
    [`Video title: ${title}`, "", ...lines.map((l, i) => `${i + 1}. ${l.en}`)].join("\n"),
    "listen",
  );
}

/** 내레이션(한국어)만 순서대로 들려준다 — 화면 지시는 듣는 사람이 모른다 */
function listenTo(title: string, lines: ShortsLine[], shapes: string[] = []): Promise<Unclear[]> {
  return askReader(
    LISTEN_SYSTEM,
    // 최근 편의 훅·끝 문장을 같이 주어 같은 틀을 되풀이한 문장도 고르게 한다 (12/11, scripts/recent-shapes.ts)
    [`영상 제목: ${title}`, "", ...lines.map((l, i) => `${i + 1}. ${l.ko}`)].join("\n") + repeatReviewBlock(shapes, "영상"),
    "listen",
  );
}

/** 마지막 듣기 검사 결과 — run.ts가 쇼츠 줄에 붙인다 (repo/date → 결과) */
const listenResults = new Map<string, Readability>();
export function takeListenCheck(repo: string, date: string): Readability | undefined {
  const r = listenResults.get(`${repo}/${date}`);
  listenResults.delete(`${repo}/${date}`);
  return r;
}

export async function generateScript(
  repo: string,
  date: string,
): Promise<ShortsScript> {
  const devlogFile = path.join(
    process.cwd(),
    "content",
    "devlog",
    repo,
    `${date}.md`,
  );
  if (!fs.existsSync(devlogFile)) {
    throw new Error(`데브로그가 없습니다: ${devlogFile}`);
  }
  const devlogMd = matter(fs.readFileSync(devlogFile, "utf8"));
  const data = devlogMd.data;
  // 용어 설명 표시는 괄호 표기로 — 내레이션은 말풍선을 띄울 수 없다
  const content = plainTerms(devlogMd.content);
  const meta = getProjectMeta(repo);
  // 녹화에 쓰는 실제 주소와, 공개 파일·영상에 남겨도 되는 주소를 나눈다. live 전
  // 사이트는 대본 JSON에도, 마지막 장면의 주소 버튼에도, 실행 기록에도 주소를 남기지
  // 않는다 — 이 레포와 실행 기록은 공개다 (scripts/homepage.ts)
  const demoUrl = await resolveHomepage(repo, meta.homepage);
  const live = isPublicStatus(meta.status);
  const shownUrl = live ? demoUrl : "";
  // 레포가 고른 테마 — 알 수 없는 값은 기본(terminal)으로
  const theme = SHORTS_THEMES.includes(
    meta.theme as (typeof SHORTS_THEMES)[number],
  )
    ? (meta.theme as string)
    : "terminal";

  // 실제 사이트의 화면 목록 — 대본이 데모 문장마다 내용에 맞는 화면(screen)을
  // 고르게 한다. 없으면 기존 방식(투어를 시간순으로 자름)으로 폴백.
  // live 전 사이트에는 들어가지 않는다 — 화면을 읽지도 녹화하지도 않고, 그림·다이어그램만으로
  // 만든다 (10/23). 공개 전 화면이 쇼츠에 나가면 되돌릴 수 없다. 거짓말 탐정은 배포 보호에 막혀
  // 로그인 화면만 찍혔지만, 보호를 풀면 그날 밤부터 게임 화면이 녹화되는 구조였다
  const screens = live ? await siteScreens(demoUrl) : [];
  // 화면이 홈 하나뿐이거나(로그인·랜딩만) 배포 주소가 없으면 대본을 쓰지 않는다.
  // Anchor는 첫 화면이 로그인이라 홈 말고는 못 들어가는데, 밤마다 대본을 두 번
  // 쓰고(빈 화면 재작성) "빈 화면이 남아 영상을 만들지 않습니다"로 끝났다 —
  // 9/20부터 매번 $0.15–0.3을 버렸다. 쇼츠는 실제 화면 녹화가 소재다
  // (CLAUDE.md). 소재가 없으면 돈을 쓰기 전에 멈춘다.
  if (live && screens.length < 2) {
    throw new NoScreensError(
      demoUrl
        ? `로그인 없이 볼 수 있는 화면이 첫 화면 하나뿐이라 쇼츠를 만들지 않습니다${shownUrl ? ` (${shownUrl})` : ""}`
        : "배포 주소가 없어 쇼츠를 만들지 않습니다",
    );
  }

  const client = new Anthropic();
  // 모든 프로젝트의 최근 편이 어떻게 시작하고 끝났는지 — 쇼츠 끝 문장 50편 중 19편이 "이제"로 시작했다 (12/11)
  const shapes = recentShortsShapes(date);
  const userPrompt = [
    `레포: ${repo}`,
    `날짜: ${date}`,
    (() => {
      const n = neighborTemplates(repo, date);
      return `이웃 편 템플릿 — 직전: ${n.prev ?? "(없음)"}, 다음: ${n.next ?? "(없음)"}`;
    })(),
    (() => {
      const d = neighborDiagrams(repo, date);
      return `이웃 편이 쓴 다이어그램 — ${d.length ? d.join(", ") : "(없음)"}${
        d.length ? " (가급적 다른 종류로)" : ""
      }`;
    })(),
    !live
      ? "배포 URL: (정식 공개 전 — 사이트 화면을 보여 주지 않는다. 모든 문장에 screen·find·shot을 넣지 말고, 대본·자막에 사이트 주소도 쓰지 않는다. 문장마다 diagram·art·icon·motif 중 맞는 것으로 채운다)"
      : `배포 URL: ${demoUrl || "(없음 — demo 장면에서는 화면 이야기를 짧게)"}`,
    ...(screens.length >= 2
      ? [
          [
            "이 사이트의 화면과 **거기 보이는 글자** (경로 — 이름 — 보이는 것):",
            ...screens.map(
              (sc) =>
                `  ${sc.path} — ${sc.label}${sc.sees.length ? ` — ${sc.sees.slice(0, 6).join(" / ")}` : ""}`,
            ),
            "",
            "**화면을 보여줄 문장에는 find를 넣어라 — 그 문장이 말하는 것을",
            "화면에서 찾을 말로.** 경로(screen)는 힌트일 뿐이고 안 넣어도 된다:",
            "녹화기가 사이트를 돌며 그 말이 있는 화면을 직접 찾아 거기를 찍는다.",
            "- find는 문장이 말하는 그것을 가리키는 짧은 말. 위 '보이는 것'에",
            "  있으면 그 글자를 그대로 쓰는 게 가장 정확하다 (그 목록은 화면에",
            "  한 번만 나오는 말만 담았다 — 여러 곳에 있는 말은 가리킬 수 없다).",
            '- **find는 shot이 "focus"일 때만 넣는다.** find는 화면의 한 곳에',
            '  테두리를 얹으라는 뜻이다. 화면 전체를 말하는 문장("whole")에',
            "  넣으면 문장은 전체를 말하는데 그림은 버튼 하나를 가리킨다.",
            "  전체를 말하는 문장은 screen만 넣는다.",
            "- 글자 없는 그림(도장·그래프·지도 같은 것)을 말하는 문장이면 그것을",
            "  부르는 말을 그대로 적는다 — 녹화기가 접근 이름과 크기로 찾는다.",
            "- 화면에서 보여줄 것이 아니라 원리·구조를 말하는 문장이면 find를",
            "  비우고 diagram을 붙인다. 둘 다 아니면 둘 다 비운다.",
            "- screen을 넣을 때는 목록에 있는 경로만. 문장과 맞는 화면이 없으면",
            "  비워 둔다 — 엉뚱한 화면이 도는 것이 가장 나쁘다.",
            "- 두 문장이 같은 것을 가리키게 하지 마라. 문장마다 다른 것을 본다.",
            "- **shot도 정한다** (연출을 내용이 정한다):",
            '  "focus" = 화면의 한 곳을 이야기할 때 (find와 함께. 크게 붙잡는다),',
            '  "whole" = 화면 전체의 인상·흐름을 이야기할 때,',
            '  "compare" = 두 화면을 비교하는 문장일 때 (폰 두 대).',
            "  매 편 같은 순서로 돌리지 마라. 문장이 무엇을 말하는지로만 고른다.",
            "- **tap: 눌러서 화면이 바뀌는 것을 말하는 문장이면** 그 화면(screen)에서 누를 링크나 버튼의",
            "  보이는 글자를 적는다 (tapEn은 영어 화면의 글자). 녹화기가 실제로 눌러 바뀐 화면까지 찍는다.",
            "  같은 사이트 안의 링크(글 제목, 메뉴, 탭, '전체 →')나 화면 안 버튼(게임에서 답 고르기,",
            "  펼치기)이 된다. 로그인·입력·보내기·삭제·결제 버튼은 누르지 않는다. 녹화는 서버에 아무것도",
            "  쓰지 못하게 막혀 있어, 저장해야 결과가 나오는 버튼은 누른 뒤 화면이 나가지 않는다.",
            "  screen이 있는 문장에만, 한 편에 한두 문장만 쓴다. shot은 whole.",
            "- **화면을 못 고른 문장에는 diagram을 붙여라.** 화면도 그림도 없으면",
            "  자막만 뜬 빈 화면이 나간다. 그 문장이 말하는 구조·변화·모음을",
            "  다섯 종류 중 하나로 옮긴다. 문장 내용에 맞는 것만 — 빈 화면을",
            "  메우려고 아무 그림이나 붙이면 그게 더 나쁘다.",
            "- 목록에 **링크 미리보기 카드**가 있으면, 공유·미리보기·링크를",
            "  말하는 문장은 그 화면을 고른다. 사이트 페이지가 아니라 공유할 때",
            "  뜨는 그림이지만 사이트가 제 주소로 서비스하므로 녹화할 수 있다 —",
            "  그 그림에 대해 말하는 문장이 가리킬 수 있는 유일한 화면이다.",
            "  **그림 한 장이라 가리킬 글자가 없다 — find를 비우고 shot은",
            '  "whole"로 둔다.** 카드 안의 무엇을 말하는 문장이어도 그렇다.',
            "- **같은 화면을 두 문장 넘게 쓰지 마라.** 같은 페이지가 비율만",
            "  달리 되풀이되면 볼 것이 없는 영상이 된다. 쓸 화면이 모자라면",
            "  그 문장에 diagram을 붙이는 게 낫다.",
            "- **삽질(fail) 문장도 예외가 아니다.** 삽질 카드는 문제·해결을 적은",
            "  제목 카드일 뿐이어서 그 문장이 말하는 것을 보여주지 못한다.",
            "  증상이 화면에 보이는 것이면 find로 가리키고(글자가 없는 도장·그림도",
            "  부르는 말을 적으면 녹화기가 찾는다), 눈에 안 보이는 원인이면",
            "  diagram을 붙인다. 도장 이야기를 하는데 도장이 한 번도 안 나오면",
            "  영상이 실패한 것이다.",
            '- 마지막 "다음 할 것" 문장도 매 편 같은 마무리가 되지 않게 한다.',
          ].join("\n"),
        ]
      : []),
    ...(shapes.length ? [repeatWriteBlock(shapes, "영상")] : []),
    `데브로그 제목: ${data.title ?? ""}`,
    "데브로그 본문:",
    content,
  ].join("\n\n");

  // 시스템 프롬프트(~3,300토큰)는 편마다 같다 — 캐시 표시를 붙여 같은 밤의
  // 두 번째 편·재작성이 캐시에서 읽게 한다.
  const SYSTEM_CACHED: Anthropic.TextBlockParam[] = [
    { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
  ];
  const response = await streamMessage(client, {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort: EFFORT_FIRST },
    system: SYSTEM_CACHED,
    messages: [{ role: "user", content: userPrompt }],
  });
  noteUsage("script", response.usage);
  const readText = (r: Anthropic.Messages.Message): string =>
    r.content
      .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");

  const cutCheck = (r: Anthropic.Messages.Message, which: string) => {
    if (r.stop_reason === "max_tokens") {
      throw new Error(`${which} 답이 ${MAX_TOKENS} 토큰 상한에서 잘렸습니다 — 대본을 읽을 수 없습니다`);
    }
  };
  cutCheck(response, "대본");
  const text = readText(response);
  let parsed = parseJson(text);
  let lines = validateLines(
    parsed.lines,
    new Set(screens.map((sc) => sc.path)),
    live,
  );

  // 두 가지를 본다. 빈 화면이 될 문장(화면도 그림도 없음)과, 처음 듣는 사람이
  // 알아듣기 막히는 문장. 하나라도 있으면 둘을 합쳐 **한 번** 다시 쓰게 한다.
  // 고쳐 오면 그걸 쓰고, 빈 화면이 그래도 남으면 던진다 — 영상을 만들지 않는다.
  // 듣기 검사는 실패해도 영상을 막지 않는다 (검사를 못 한 것이지 대본이 틀린 게 아니다).
  const title = String(data.title ?? "");
  let blanks = blankScenes(lines);
  // 훅 길이 — "20자 안팎"을 지시문에만 적어 두었더니 26자 훅이 나가 화면에 네 줄로 꽉 찼다
  // (lie-detective 10/10). 넘친 훅은 같은 한 번의 다시 쓰기에 합친다
  const longHooks = (ls: ShortsLine[]) => ls.filter((l) => l.scene === "hook" && [...l.ko].length > HOOK_MAX);
  let longs = longHooks(lines);
  // 훅은 한 문장 — "장면당 1~2문장"을 훅에도 적용해 두 문장 훅이 나왔다. 훅 카드는 둘째 문장이 오면
  // 헤드라인을 바꿔 띄워 훅이 두 번 나온다 (10/11·10/12 vibelog). 같은 한 번의 다시 쓰기에 합친다
  const extraHooks = (ls: ShortsLine[]) => ls.filter((l) => l.scene === "hook").slice(1);
  let extras = extraHooks(lines);
  // 아이콘·모티프만 있는 장면이 연달아 오는 문장 — 가운데 그림 하나가 이어져 같은 화면처럼 보였다
  // (10/11 vibelog). 같은 한 번의 다시 쓰기에 합친다
  let runs = graphicRuns(lines);
  // 같은 화면을 비율만 바꿔 두 번 보여 줄 문장 — 정식 공개 전이면 화면을 쓰지 않으니 볼 것이 없다
  let repeats = live ? repeatedScreens(lines) : [];
  // 자막이 두 줄에 안 드는 문장 (overflowCaptions) — 같은 한 번의 다시 쓰기에 합친다
  let wides = overflowCaptions(lines);
  // 무대가 빠졌거나 화면 규칙(잘림·가운데·자막 자리·겹침)을 어기는 본문 문장 — 같은 한 번의 다시 쓰기에 합친다
  const stageBad = stageIssues(lines);
  let stageLeft = new Map<number, string[]>();
  // 듣기 검사가 고른 문장이 대본의 몇 번째인지 — 검사 모델이 문장을 조금 다르게 옮겨 올 수 있다
  const lineOf = (sentence: string): number => {
    const t = sentence.trim();
    return lines.findIndex((l) => l.ko.includes(t) || t.includes(l.ko.trim()));
  };
  let unclear: Unclear[] = [];
  let listen: Readability;
  // 목록에 있는 어색한 표현은 모델 없이 찾는다 — 검사 모델이 실패해도 이것은 걸린다
  const styleOf = (ls: ShortsLine[]) => styleUnclear(ls.map((l) => l.ko).join("\n"));
  try {
    unclear = mergeUnclear(await listenTo(title, lines, shapes), styleOf(lines));
    listen = { before: unclear.length, after: null, rewritten: false, unclear };
  } catch (err) {
    unclear = styleOf(lines);
    listen = { before: null, after: null, rewritten: false, unclear, error: (err as Error).message };
  }
  if (unclear.length > 0) {
    console.warn(
      // 문장은 적지 않는다 — 공개 로그이고 안전 검사 전의 대본이다 (generate.ts와 같은 이유)
      `[listen] 알아듣기 막힌 문장 ${unclear.length}개`,
    );
  }
  // 영어 듣기 검사 — 실패해도 영상을 막지 않는다
  const lineOfEn = (sentence: string): number => {
    const t = sentence.trim();
    return lines.findIndex((l) => l.en.includes(t) || t.includes(l.en.trim()));
  };
  let unclearEn: Unclear[] = [];
  try {
    unclearEn = await listenToEn(title, lines);
    if (unclearEn.length > 0) console.warn(`[listen] 영어 내레이션에서 알아듣기 막힌 문장 ${unclearEn.length}개`);
  } catch (err) {
    console.warn(`[listen] 영어 듣기 검사 실패 — 영상은 막지 않는다:`, (err as Error).message);
  }
  if (wides.length > 0) console.warn(`[script] 자막이 두 줄에 안 드는 문장 ${wides.length}개 — 다시 씁니다`);
  if (blanks.length > 0 || unclear.length > 0 || unclearEn.length > 0 || wides.length > 0 || longs.length > 0 || runs.length > 0 || extras.length > 0 || repeats.length > 0 || stageBad.length > 0) {
    if (stageBad.length > 0) console.warn(`[script] 무대를 다시 쓸 문장 ${stageBad.length}개: ${stageBad.map((b) => `#${lines.indexOf(b.line)}`).join(", ")}`);
    if (blanks.length > 0) {
      // 문장은 적지 않는다 — 공개 로그이고 안전 검사 전의 대본이다
      console.warn(`[script] 빈 화면 ${blanks.length}문장 — 다시 씁니다: ${blanks.map((l) => `#${lines.indexOf(l)} ${l.scene}`).join(", ")}`);
    }
    const ask: string[] = [];
    if (blanks.length > 0) {
      ask.push(
        "아래 문장들은 화면(screen/find)도 그림(diagram)도 없어 배경과 자막만",
        "뜬 빈 화면으로 나갑니다. 이건 영상 장애입니다.",
        ...blanks.map((l) => `  - #${lines.indexOf(l)} [${l.scene}] ${l.ko}`),
        "",
        "각 문장에 대해 하나를 고르세요 —",
        ...(live
          ? [
              "① 그 문장이 화면에서 보여줄 만한 것을 말한다면 find(+필요하면 screen,",
              "   shot)를 넣는다. find는 그 문장이 말하는 것을 화면에서 찾을 말입니다.",
            ]
          : ["① (정식 공개 전이라 사이트 화면은 쓰지 않는다 — screen·find를 넣지 않는다)"]),
        "② 원리·구조·전후를 말한다면 diagram을 넣는다 (다섯 종류, 개수 제한 없음).",
        "③ 둘 다 아니고 무언가 하나를 크게 보여 줘야 하면 art(은유 그림 묘사, 영어 한 문장)를 넣고,",
        "   실패할 때를 위해 icon이나 motif도 하나 같이 넣는다.",
        "   그것도 아니지만 문장의 **모양**이 아래 어휘 중 하나와 맞으면",
        "   icon(대상 하나를 보여 주는 Tabler 아이콘 이름 후보 배열)이나 motif를 넣는다",
        "   (대상이 분명하면 icon, 모양만 있으면 motif. 화면·그림·art가 있으면 그쪽이 이긴다).",
        MOTIF_MENU,
        "④ 셋 다 정말 아니라면 그 문장 자체를 바꾸거나 빼세요 — 보여줄 것이",
        "   없는 문장은 영상에 자리가 없습니다.",
        "",
      );
    }
    if (stageBad.length > 0) {
      ask.push(
        "아래 본문 문장의 무대(stage)가 없거나 규칙에 맞지 않습니다. 문장마다 stage를 고쳐서 냅니다 (문장 글은 그대로 둬도 됩니다).",
        "앞 문장에서 이어진 부품 때문에 걸렸을 수도 있으니 앞 문장의 stage와 함께 봅니다. 고친 문장에는 대신 나갈 그림(diagram·icon·motif 중 하나)도 꼭 넣습니다 — 다시 걸렸는데 대신 나갈 것이 없으면 영상을 만들지 않습니다.",
        ...stageBad.map((b) => `  - #${lines.indexOf(b.line)} [${b.line.scene}] ${b.line.ko} — ${b.problems.join(" / ")}`),
        "",
      );
    }
    if (runs.length > 0) {
      ask.push(
        "아래 문장은 바로 앞 문장처럼 아이콘이나 모티프만 있어, 화면 가운데 그림 하나가 연달아 나옵니다.",
        ...runs.map((l) => `  - #${lines.indexOf(l)} [${l.scene}] ${l.ko}`),
        "",
        ...(live
          ? [
              "되도록 화면(screen/find)·다이어그램·그림(art) 중 하나로 바꾸세요. 사이트에서 보여 줄 수 있는 것을",
              "말하면 화면을, 원리를 말하면 다이어그램을 고릅니다. 정말 그럴 것이 없으면 그대로 둡니다 — 억지로 맞지 않는",
              "화면을 붙이지 않습니다.",
            ]
          : [
              "되도록 다이어그램이나 그림(art)으로 바꾸세요 (정식 공개 전이라 사이트 화면은 쓰지 않습니다).",
              "원리를 말하면 다이어그램을 고릅니다. 정말 그럴 것이 없으면 그대로 둡니다.",
            ]),
        "",
      );
    }
    if (repeats.length > 0) {
      console.warn(`[script] 같은 화면 반복 ${repeats.length}문장 — 다시 씁니다: ${repeats.map((l) => `#${lines.indexOf(l)} ${l.scene}`).join(", ")}`);
      ask.push(
        "아래 문장은 앞 문장이 이미 보여 준 화면(screen)을 다시 고릅니다. 한쪽은 화면 전체, 다른 쪽은 그 안의 한 곳이라",
        "영상에서는 같은 화면이 크기만 바뀌어 두 번 나옵니다.",
        ...repeats.map((l) => `  - #${lines.indexOf(l)} [${l.scene}] ${l.ko} (screen ${l.screen}${l.find ? `, find "${l.find}"` : ""})`),
        "",
        "각 문장에 대해 하나를 고르세요 —",
        "① 다른 화면에서 보여 줄 수 있는 것을 말한다면 다른 screen(+find)을 고릅니다.",
        "② 원리·구조·전후를 말한다면 screen·find를 빼고 diagram을 넣습니다. 무언가 하나를 크게 보여 줄 자리면 art를 넣습니다.",
        "③ 앞 문장과 정말 같은 것을 이어서 말한다면 앞 문장과 똑같은 screen·find·shot을 씁니다 — 한 화면이 끊기지 않고 이어집니다.",
        "",
      );
    }
    if (longs.length > 0) {
      ask.push(
        `아래 hook 문장이 공백 포함 ${HOOK_MAX}자를 넘습니다. 훅은 화면 가득 큰 헤드라인이라 길면 글자 벽이 됩니다.`,
        ...longs.map((l) => `  - #${lines.indexOf(l)} [hook] ${l.ko} (${[...l.ko].length}자)`),
        "",
        `${HOOK_MAX}자 이하로 쓰세요. 배경 설명은 빼고 사건을 바로 칩니다. 뜻이 흐려지게 주어를 지우거나`,
        "새 말을 만들지 않습니다. hook은 한 문장뿐입니다 — 안 들어가는 배경은 다음 장면 문장으로 보냅니다.",
        "",
      );
    }
    if (extras.length > 0) {
      ask.push(
        "hook이 두 문장 이상입니다. hook은 한 문장뿐입니다 — 둘째 문장부터는 헤드라인이 바뀌어 훅이 두 번 나옵니다.",
        ...extras.map((l) => `  - #${lines.indexOf(l)} [hook] ${l.ko}`),
        "",
        "이 문장을 빼거나, 다음 장면(build·fail) 문장으로 바꾸세요. 다음 장면으로 옮기면 그 장면 문장처럼",
        "화면(screen/find)·다이어그램·그림(art) 중 하나를 붙입니다 — 아무것도 없으면 빈 화면이 됩니다.",
        "첫 hook 문장만으로 무슨 일이 났는지 통하지 않으면 첫 문장도 함께 고칩니다.",
        "",
      );
    }
    if (unclear.length > 0) {
      ask.push(
        "개발을 모르는 사람이 이 내레이션을 처음 들으며 아래 문장에서 막혔습니다.",
        ...unclear.map((u) => {
          const i = lineOf(u.sentence);
          return `  - ${i >= 0 ? `#${i} ` : ""}"${u.sentence}" → ${u.why}`;
        }),
        "",
        "이 문장들을 귀로 한 번에 알아듣게 고치세요 —",
        "- 기술 용어는 그대로 두고 풀이를 붙이지 않습니다 (\"X는 Y입니다\" 정의 문장, \"Y인 X\"·\"X, 즉 Y\" 덧붙임, 쉬운 말로 바꿔 부르기 모두 하지 않습니다). 뜻은 그 용어로 일어난 일을 말해 드러냅니다. 내부에서만 쓰는 이름은 빼고, 붙여 만든 말은 조사를",
        "  살려 관계를 밝힙니다. 데브로그 본문에 없는 복합명사를 새로 만들지 않습니다.",
        "- 자막 길이가 넘치면 줄이지 말고 문장을 쪼갭니다. 문장 수 상한은 그대로입니다.",
        "- 기술 용어(커밋, 레포, 배포, 도구 이름 등)는 다른 말로 바꾸거나 빼지 않습니다.",
        `- \`${REPEAT_TAG}\`로 시작하는 이유가 붙은 문장은 시청자가 최근 다른 영상에서 이미 들은 첫마디·끝맺음입니다. 단어만 바꾸지 말고 그날 일어난 일 자체로 시작하거나, 달라진 것을 그대로 말하는 다른 문장 모양으로 고칩니다.`,
        "- 고친 문장의 keywords·stat·en·koLines·enLines도 고친 문장에 맞춥니다. 화면·그림 지정은 유지합니다.",
        "",
      );
    }
    if (unclearEn.length > 0) {
      ask.push(
        "영어를 쓰는 사람이 영어 내레이션(en)을 처음 들으며 아래 문장에서 막혔습니다.",
        ...unclearEn.map((u) => {
          const i = lineOfEn(u.sentence);
          return `  - ${i >= 0 ? `#${i} ` : ""}"${u.sentence}" → ${u.why}`;
        }),
        "",
        "이 문장들의 en을 귀로 한 번에 알아듣는 자연스러운 영어로 고치세요. 한국어 문장(ko)과 뜻이 같아야 합니다.",
        "고친 문장의 keywordsEn·enLines도 맞춥니다. 화면·그림 지정은 유지합니다.",
        "",
      );
    }
    if (wides.length > 0) {
      ask.push(
        `아래 문장의 자막이 두 줄에 안 들어갑니다. 자막 한 줄에는 한글 ${CAPTION_LINE_MAX}자, 영어 30자 안팎까지 들어갑니다.`,
        "줄 나눔(koLines·enLines)의 한 줄이 이보다 길면 화면에서 그 줄이 다시 접혀 세 줄이 됩니다.",
        ...wides.map((w) => `  - #${w.index} (${w.lang}) ${w.lang === "ko" ? lines[w.index].ko : lines[w.index].en}`),
        "",
        "뜻을 줄이지 말고 문장을 둘로 나누세요. 나눈 두 문장 모두 원래 문장의 화면·그림 지정을 받습니다.",
        "나눌 때는 ko와 en을 같이 나눕니다 — 한쪽만 길어도 두 언어 문장 수가 같아야 합니다.",
        "줄 나눔은 줄마다 위 폭 안에서 뜻 덩어리로 끊고, 두 줄을 넘지 않습니다.",
        "",
      );
    }
    ask.push(
      "지금 문장 번호 —",
      ...lines.map((l, i) => `  #${i} [${l.scene}] ${l.ko}`),
      "",
      "고친 문장만 아래 형식으로 출력하세요. 전체 대본을 다시 쓰지 않습니다 —",
      '{"replace":{"3":[{문장 객체}],"5":[{문장 객체},{문장 객체}]}}',
      "- 키는 위의 문장 번호, 값은 그 자리에 들어갈 문장 객체 배열입니다 (처음 대본의 lines 항목과 같은 형식).",
      "- 하나로 고치면 한 개, 쪼개면 두 개, 빼려면 빈 배열입니다. 말하지 않은 문장은 넣지 않습니다 — 그대로 둡니다.",
    );
    const retry = await streamMessage(client, {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT_FIRST },
      system: SYSTEM_CACHED,
      messages: [
        { role: "user", content: userPrompt },
        { role: "assistant", content: text },
        { role: "user", content: ask.join("\n") },
      ],
    });
    noteUsage("script", retry.usage);
    cutCheck(retry, "다시 쓴 대본");
    parsed = { ...parsed, lines: applyReplace(parsed.lines, parseJson(readText(retry))) };
    lines = validateLines(parsed.lines, new Set(screens.map((sc) => sc.path)), live);
    blanks = blankScenes(lines);
    longs = longHooks(lines);
    runs = graphicRuns(lines);
    extras = extraHooks(lines);
    repeats = live ? repeatedScreens(lines) : [];
    // 그래도 규칙을 어기는 무대는 다른 그림(화면·다이어그램·그림·아이콘)으로 내려간다. 다른 그림도 없으면 아래에서 멈춘다
    const fixed = dropBadStages(lines, () => previewStageProblems(lines));
    stageLeft = fixed.left;
    if (fixed.dropped.size > 0) console.warn(`[script] 무대가 아직 규칙에 안 맞아 다른 그림으로 바꾼 문장 ${fixed.dropped.size}개`);
    wides = overflowCaptions(lines);
    if (wides.length > 0) console.warn(`[script] 자막이 아직 두 줄에 안 드는 문장 ${wides.length}개 (${wides.map((w) => `#${w.index} ${w.lang}`).join(", ")})`);
    if (repeats.length > 0) console.warn(`[script] 같은 화면 반복이 아직 ${repeats.length}문장입니다 — 녹화 뒤 검사가 실행 기록에 남긴다`);
    if (extras.length > 0) console.warn(`[script] 훅이 아직 ${extras.length + 1}문장입니다`);
    if (longs.length > 0) console.warn(`[script] 훅이 아직 ${HOOK_MAX}자를 넘습니다 (${longs.length}문장) — 렌더가 글자를 줄여 받는다`);
    if (unclear.length > 0) {
      const left = await listenTo(title, lines, shapes).catch(() => null);
      listen = {
        before: unclear.length,
        after: left ? mergeUnclear(left, styleOf(lines)).length : null,
        rewritten: true,
        unclear,
      };
    }
  }
  listenResults.set(`${repo}/${date}`, listen);
  if (blanks.length > 0) {
    throw new Error(
      `빈 화면이 될 문장이 남아 있습니다 (${blanks.length}개) — 영상을 만들지 않습니다: ` +
        // 문장은 적지 않는다 — 예외 메시지는 공개 로그에 찍힌다
        blanks.map((l) => `#${lines.indexOf(l)} ${l.scene}`).join(", "),
    );
  }

  // 겹치거나 잘린 화면은 목소리를 만들기 전에 막는다 — 뒤 단계가 비용이 가장 많이 든다 (12/27)
  if (stageLeft.size > 0) {
    throw new Error(`무대가 규칙에 안 맞는데 대신 그릴 그림이 없는 문장이 있습니다 (${stageLeft.size}개) — 영상을 만들지 않습니다: ${[...stageLeft.keys()].map((i) => `#${i}`).join(", ")}`);
  }

  const template = (["ship-it", "fail", "before-after"] as const).includes(
    parsed.template as ShortsTemplate,
  )
    ? (parsed.template as ShortsTemplate)
    : "ship-it";

  const music = MUSIC_MOODS.includes(
    parsed.music as (typeof MUSIC_MOODS)[number],
  )
    ? (parsed.music as string)
    : "ship-it";

  const failCard =
    parsed.failCard &&
    typeof (parsed.failCard as Record<string, unknown>).title === "string"
      ? (parsed.failCard as ShortsScript["failCard"])
      : undefined;

  const captions = (parsed.captions ?? {}) as Record<string, unknown>;

  // 커밋 콜드오픈 재료 — 데브로그 frontmatter의 shas/shasEn을 그대로 싣는다.
  // 대본이 아니라 원료에서 오므로 LLM 출력 검증이 필요 없다.
  const shaPairs = (raw: unknown): [string, string][] =>
    (Array.isArray(raw) ? raw : []).filter(
      (p): p is [string, string] =>
        Array.isArray(p) &&
        typeof p[0] === "string" &&
        typeof p[1] === "string",
    );
  const commits = shaPairs(data.shas);
  const commitsEn = shaPairs(data.shasEn);
  const commitCount =
    typeof data.commits === "number" && data.commits > 0 ? data.commits : 0;

  const script: ShortsScript = {
    template,
    music,
    theme,
    repo,
    date,
    day: dayNumber(repo, date),
    // 다이어그램 개수 상한은 없앴다 — 그림이 내용을 더 잘 설명하면 더 쓰는 게
    // 맞다. 빈 화면은 위에서 막았다 (한 번 교정, 안 되면 예외).
    lines,
    demo: { url: shownUrl, steps: [] },
    ...(failCard ? { failCard } : {}),
    ...(commits.length ? { commits } : {}),
    ...(commitsEn.length ? { commitsEn } : {}),
    ...(commitCount ? { commitCount } : {}),
    handle: shownUrl.replace(/^https?:\/\//, "").replace(/\/$/, "") || repo,
    captions: {
      ko: typeof captions.ko === "string" ? captions.ko : "",
      en: typeof captions.en === "string" ? captions.en : "",
    },
    hashtags: (Array.isArray(parsed.hashtags) ? parsed.hashtags : [])
      .filter((h: unknown): h is string => typeof h === "string")
      .slice(0, 8),
  };

  // 안전 검사 — 목소리를 만들기 전에 내레이션·자막·캡션을 본다. 글은 이미 검사했지만
  // 대본은 글을 다시 쓴 것이라 따로 본다. 걸리면 그날 쇼츠를 만들지 않는다.
  const safety = await checkSafety(
    [
      ...script.lines.map((l) => `${l.ko}\n${l.en}`),
      script.captions.ko,
      script.captions.en,
      script.failCard ? JSON.stringify(script.failCard) : "",
    ].join("\n"),
  );
  if (safety.flags.length > 0) throw new SafetyBlockError("쇼츠", safety.flags);
  const styleLeft = strongStyleHits(...script.lines.flatMap((l) => [l.ko, l.en]), script.captions.ko, script.captions.en);
  if (styleLeft.length) throw new StyleBlockError("쇼츠", styleLeft.length);

  const out = path.join(process.cwd(), shortsJsonPath(repo, date));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(script, null, 2) + "\n");
  return script;
}

if (process.argv[1]?.endsWith("script.ts")) {
  const [repo, date] = process.argv.slice(2);
  if (!repo || !date) {
    console.error("사용: npx tsx scripts/script.ts <repo> <date>");
    process.exit(1);
  }
  generateScript(repo, date)
    .then((s) =>
      console.log(
        `${shortsJsonPath(repo, date)} 생성 — template ${s.template}, ${s.lines.length}문장`,
      ),
    )
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
