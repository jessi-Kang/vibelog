/**
 * **이 파일은 브라우저 번들에 들어간다.** video/src/*가 여기서 타입과 작은
 * 순수 함수를 가져오고, Remotion이 그걸 webpack으로 묶는다 — `node:fs` 같은
 * 노드 전용 모듈을 여기 import하면 렌더가 번들 단계에서 죽는다
 * (UnhandledSchemeError). 타입체크로는 안 잡힌다.
 *
 * 파일을 읽거나 경로를 만지는 검사기는 scripts/ 밑 별도 파일에 둔다
 * (scripts/check-screens.ts). 여기에는 타입과 순수 함수만 둔다.
 */
/**
 * shorts-types.ts — 쇼츠 파이프라인 단계 간 계약.
 *
 * content/shorts/<repo>/<date>.json        ← script.ts가 생성
 * content/shorts/<repo>/<date>.<lang>.timing.json ← audio.ts가 생성
 */

import { safeIcon, type ProjectIcon } from "../lib/project-icon";
import { captureNeeds, type LineCapture } from "./capture-types";
import { stageNeeds, wordIndex, type ShortsStage } from "./stage-plan";

export type ShortsTemplate = "ship-it" | "fail" | "before-after";

/**
 * 배경음악 톤 5종 — video/assets/music/<mood>.mp3 로 미리 만들어 둔 고정
 * 트랙. 대본이 그날 이야기의 분위기에 맞는 톤을 고른다.
 */
export const MUSIC_MOODS = [
  "ship-it", // 기본 — 담담한 전진
  "upbeat", // 배포·성공
  "tense", // 큰 삽질
  "calm", // 문서·정리
  "playful", // 실험·장난기
] as const;
export type MusicMood = (typeof MUSIC_MOODS)[number];

/**
 * 쇼츠 영상 테마 5종 (승인된 시안) — 레포가 vibelog.json의 "theme"
 * 한 줄로 고른다. 채널 문법(장면·자막·푸터)은 공유, 팔레트·키워드 강조·
 * 카드 형태만 바뀐다. 토큰 정의는 video/src/theme.ts.
 */
export const SHORTS_THEMES = [
  "terminal", // 01 터미널 민트 — 기본. 도구·자동화
  "blueprint", // 02 블루프린트 — 인프라·API
  "signal", // 03 시그널 오렌지 — 소비자 앱·운동
  "paper", // 04 페이퍼(라이트) — 글쓰기·정리
  "highlighter", // 05 하이라이터 — 실험작·장난감
] as const;
export type ShortsThemeName = (typeof SHORTS_THEMES)[number];

/** 대본 한 문장이 속하는 장면. Remotion 템플릿이 장면 전환에 사용 */
export type ShortsScene = "hook" | "build" | "demo" | "fail" | "next" | "end";

export interface ShortsLine {
  scene: ShortsScene;
  ko: string;
  en: string;
  /** 자막에서 민트색으로 강조할 단어 (문장당 1~3개, ko 문장의 단어와 일치) */
  keywords: string[];
  /** en 문장에서 강조할 단어 */
  keywordsEn: string[];
  /**
   * 화면에 나갈 줄 나눔 — 문장을 뜻 덩어리로 끊은 줄들 (이어 붙이면 ko와 같다).
   * 폭으로만 자르면 "추리 게임 / 속 용의자의"처럼 한 덩어리 말이 갈렸다 (10/11). 대본 모델이 문장을 쓰며
   * 같이 끊는다. 없거나 문장과 안 맞으면 렌더가 폭으로 자른다 (`lineStarts`)
   */
  koLines?: string[];
  /** en 문장의 줄 나눔 — koLines와 같다 */
  enLines?: string[];
  /** 하나를 크게 보여 줄 문장의 은유 그림 묘사(영어) — art.ts가 이미지로 만든다. build·demo·next */
  art?: string;
  /** 숫자 모먼트 — 문장 속 숫자+단위("16개","52초"). 말하는 순간 카운터로 박힌다.
   *  hook·end 장면에는 안 띄운다 — 헤드라인·엔드카드 위에 겹친다 */
  stat?: string;
  /** en 문장 표기의 숫자+단위("16 commits","36-second") — 없으면(구버전) ko 폴백 */
  statEn?: string;
  /**
   * 이 문장 동안 데모에 보여줄 사이트 경로 ("/", "/play" 등) — 대본이 실제
   * 사이트의 링크 목록에서 문장 내용과 맞는 화면을 고른다. 녹화가 화면별
   * 구간을 찍고(segments), 렌더가 문장↔구간을 매칭한다. 없으면 투어를
   * 시간순으로 자르는 기존 방식
   */
  screen?: string;
  /**
   * 그 화면에서 **이 문장이 말하는 것이 보이게** 올려 둘 글자.
   *
   * screen은 페이지만 고른다. 녹화는 그 페이지를 위에서 아래로 훑으므로,
   * "커밋 격자" 이야기를 하는 순간 화면이 격자에 있을 이유가 없었다.
   * 그래서 문장이
   * 화면의 **어디**를 가리킬 수 있게 한다.
   *
   * 선택자(selector)가 아니라 **화면에 보이는 글자**다 — 대본은 DOM을 모르지만
   * 자기가 무슨 이야기를 하는지는 안다. 녹화기가 그 글자를 찾아 화면에 올린
   * 뒤부터 구간을 시작한다. 못 찾으면 화면 맨 위에서 시작한다(전과 동일).
   */
  find?: string;
  /** en 녹화에서 찾을 글자 — 없으면 find 폴백 */
  findEn?: string;
  /**
   * 이 문장을 **어떻게** 보여줄지. 연출을 내용이 정한다.
   *
   * 전에는 (day + 장면 순번) % 3으로 폰/밴드/듀오를 돌렸다. 내용과 무관한
   * 로테이션이라 작은 격자를 이야기하는 문장에 전체 화면이 붙고, 화면이 하나뿐인
   * 편에 두 폰이 겹쳐 나왔다.
   *
   * - `focus`  화면의 한 곳을 이야기할 때 — 베젤 없이 크게 (find와 함께 쓴다)
   * - `whole`  화면 전체의 인상·흐름을 이야기할 때 — 폰 프레임 그대로
   * - `compare` 두 화면을 비교하는 문장일 때 — 폰 두 대. 서로 다른 화면이 실제로
   *   녹화돼 있을 때만 쓰이고, 없으면 focus로 내려간다
   *
   * 없으면 find가 있으면 focus, 없으면 whole로 본다.
   */
  shot?: "whole" | "focus" | "compare";
  /**
   * 그 화면에서 **누를 링크나 버튼의 보이는 글자** (12/12). 화면을 훑기만 하던 데모가 정적이라, 문장이
   * "누르면 무엇이 바뀐다"를 말할 때 녹화기가 실제로 눌러 바뀐 화면까지 찍는다. 렌더는 누르는 자리로
   * 다가가 손가락·물결을 띄우고 다음 화면으로 넘어간다 (시안 B2안).
   *
   * 링크는 같은 사이트 안의 `<a href>`, 버튼은 폼 밖의 것 중 이름이 로그인·삭제·보내기·결제가 아닌 것만
   * 누른다. 버튼을 누른 뒤에는 녹화가 서버 쓰기를 모두 막는다 (scripts/record.ts tapLink). 입력칸은
   * 다루지 않는다. screen이 있는 문장에만 쓴다. 못 찾으면 그 화면에 머문다.
   */
  tap?: string;
  /** en 녹화에서 누를 글자 — 없으면 tap 폴백 */
  tapEn?: string;
  /**
   * 이 문장 동안 띄울 다이어그램 — 화면 녹화로는 보여줄 수 없는 "원리"를
   * 그림으로 설명한다. 자유 작도가 아니라 아래 5종 어휘에서
   * 고르고 라벨만 채운다 — 그림 품질을 고정하기 위해서다.
   * 종류별 labels 순서:
   *   numberline  [범위 이름, 문제였던 값, 고친 값]
   *   fork        [출발, 왼쪽 결과, 오른쪽 결과, 왼쪽 이름, 오른쪽 이름]
   *   beforeafter [전-시작, 전-결과, 후-시작, 후-결과]
   *   sets        [왼쪽 집합, 오른쪽 집합, 겹친 값]
   *   pipeline    [단계 2~5개]
   */
  diagram?: DiagramSpec;
  /**
   * 이 문장의 빈 자리를 채울 **라벨 없는 아이콘**. 화면(screen·find)도
   * 그림(diagram)도 못 고른 문장이 배경과 자막만으로 나가던 자리다.
   *
   * 다이어그램과 역할이 다르다 — 다이어그램은 라벨을 달아 원리를 설명하고,
   * 모티프는 라벨 없이 문장의 **모양**만 보여 준다. 반복·지켜봄·쌓임·되돌아감
   * 처럼 말로 이미 다 한 이야기에 그림을 하나 얹는 자리다.
   *
   * **마지막 수단이다.** 보여줄 실제 화면이 있으면 화면이 이기고, 설명할
   * 원리가 있으면 다이어그램이 이긴다. 셋 다 없을 때만 고른다.
   */
  motif?: MotifName;
  /**
   * 문장이 말하는 **대상 하나**를 보여 주는 Tabler 선 아이콘 — 헤더의 프로젝트 아이콘과
   * 같은 세트다 (docs/shorts-icons.html A안, 10/11). 모티프가 "어떤 모양의 일"이라면 아이콘은
   * "무엇"이다. 화면도 그림도 없을 때 모티프보다 먼저 쓴다. 대본은 이름 후보만 내고,
   * 세트에 실제로 있는 것만 좌표로 바꿔 여기 담는다 (scripts/icons.ts).
   */
  icon?: ProjectIcon;
  /**
   * 이 문장이 말하는 판의 단계 (ShortsScript.board.steps의 순번, 0부터).
   * 있으면 그림·아이콘·모티프 대신 판을 띄우고 이 칸을 밝힌다 — 다이어그램과 찾은 화면은 판보다 앞선다.
   * 문장마다 다른 그림이 떴다 사라지면 이야기가 어디까지 왔는지 보이지 않았다 (12/21 시안 C안)
   */
  step?: number;
  /**
   * 움직임 연출(무대) — 이 문장 동안 그릴 부품과, 부품이 무엇을 할지 묶은 단어 (scripts/stage-plan.ts).
   * 있으면 화면 녹화·다이어그램·그림 대신 무대를 그린다. 이어진 문장의 같은 id 부품은 그대로 이어진다.
   * 화면 녹화가 문장과 맞지 않는 화면을 잡고, 그림 한 장을 띄워 둔 채 말하는 시간이 길어 심심했다 (12/22)
   */
  stage?: ShortsStage;
  /**
   * 실제 화면 캡처 — 이 문장이 말하는 카드나 줄을 사이트에서 찍어 보여 주고, 말하는 순간 가리킨다
   * (scripts/capture.ts, video/src/Capture.tsx). 눈으로 보면 아는 일은 캡처, 보이지 않는 원인·숫자는 무대가 맡는다.
   * shot이 있으면 다른 그림보다 앞선다. 훅에는 두지 않는다 (12/31)
   */
  capture?: LineCapture;
}

/**
 * 모티프 어휘 스물둘 (승인된 시안). 자유 작도 금지 — 그림은
 * video/src/Motif.tsx가 테마 토큰으로 그리고, 대본은 이름만 고른다.
 *
 * 뒤의 여섯은 나중에 붙였다. 감으로 고르지 않았다 — 그때까지 나온 대본
 * 아홉 편 79문장에서 화면도 그림도 못 고른 자리 29개를 뽑아, 열여섯 중
 * 어느 것도 안 맞는 것만 남겼다. (실제로 "답이 샙니다"에 loop이 붙어
 * 나갔다 — 어휘에 그 모양이 없어 제일 가까운 것을 억지로 고른 것이다.)
 */
export const MOTIFS = [
  "loop", // 반복 · 저절로 — 밤마다 저절로 돈다
  "watch", // 지켜보기 · 확인 — 끝까지 도는지 본다
  "gate", // 관문 · 검토 — 사람이 본 뒤에만 지나간다
  "stack", // 쌓임 · 모으기 — 하나씩 늘어난다
  "refine", // 다듬기 · 계속 — 들쭉날쭉하던 것이 고르게
  "merge", // 둘이 하나로 — 갈라져 있던 것을 합쳤다
  "fanin", // 여럿이 한 번으로 — 많이 와도 한 번만 한다
  "limit", // 한도에 걸림 — 천장에 닿았다
  "tile", // 이어 붙이기 — 같은 토막을 필요한 만큼
  "cut", // 짧은 쪽에 맞춰 잘림
  "missing", // 있어야 할 게 없음
  "oneline", // 한 줄 때문에 전체가
  "fallback", // 옛 값으로 되돌아감
  "late", // 늦게 도착
  "tag", // 표시 하나로 등록 — 목록 자리에 들어간다
  "scan", // 목록을 훑기
  "leak", // 막은 줄 알았는데 샌다 — 빠져나간다
  "stale", // 저쪽은 옛것 그대로 (fallback은 되돌아감, 이건 갱신이 안 감)
  "convert", // 하나가 다른 것이 된다 — 글이 영상이 되듯
  "remove", // 하나를 빼내고 빈 자리가 남는다
  "earlyout", // 확실하면 나머지는 안 본다
  "fanout", // 하나가 전부에 퍼진다 (fanin의 짝)
] as const;
export type MotifName = (typeof MOTIFS)[number];

/**
 * 모티프 이름 옆에 붙는 한 줄 — **어휘의 단일 진실**.
 *
 * 대본 프롬프트(첫 요청과 빈 화면 재작성 요청)와 검수 시트가 다 여기서
 * 읽는다. `Record<MotifName, string>`이라 이름을 하나 늘리면 타입체크가
 * 여기를 채우라고 막는다 — 목록이 갈라질 수 없다.
 *
 * 갈라진 적이 있다. 어휘를 스물둘로 늘리면서 첫 프롬프트만 고치고 재작성
 * 요청은 "어휘 열여섯"인 채로 뒀는데, 재작성이야말로 목록이 가장 필요한
 * 자리다 — 이미 한 번 못 고른 문장을 살려내야 하는 때라서다. 9/14 밤
 * apart 편이 여기서 죽었다 ("제한이 걸리는지 재 보려고 이름을 20번 넣었는데
 * 전부 통과했습니다" — `leak`이 맞는 모양인데 목록을 못 보고 비웠다).
 */
export const MOTIF_GLOSS: Record<MotifName, string> = {
  loop: "반복·저절로",
  watch: "지켜보기·확인",
  gate: "사람이 본 뒤에만 지나감",
  stack: "하나씩 쌓임",
  refine: "들쭉날쭉하던 것이 고르게",
  merge: "둘이 하나로",
  fanin: "여럿이 와도 한 번만",
  limit: "천장에 닿음",
  tile: "같은 토막을 이어 붙임",
  cut: "짧은 쪽에 맞춰 잘림",
  missing: "있어야 할 게 없음",
  oneline: "한 줄 때문에 전체가",
  fallback: "옛 값으로 되돌아감",
  late: "늦게 도착",
  tag: "표시 하나로 목록에 오름",
  scan: "목록을 훑음",
  leak: "막은 줄 알았는데 샌다",
  stale: "저쪽은 옛것 그대로",
  convert: "하나가 다른 것이 된다",
  remove: "하나를 빼내 빈 자리가 남는다",
  earlyout: "확실하면 나머지는 안 본다",
  fanout: "하나가 전부에 퍼진다",
};

/** 프롬프트에 넣을 어휘 목록 — 한 줄에 둘씩 */
export function motifMenu(): string {
  const rows: string[] = [];
  for (let i = 0; i < MOTIFS.length; i += 2) {
    rows.push(
      "  · " +
        MOTIFS.slice(i, i + 2)
          .map((n) => `${n} ${MOTIF_GLOSS[n]}`)
          .join(" / "),
    );
  }
  return rows.join("\n");
}

/** 다이어그램 어휘 — 새 종류를 늘리기 전에 이 다섯으로 되는지 먼저 본다 */
export type DiagramKind =
  | "numberline"
  | "fork"
  | "beforeafter"
  | "sets"
  | "pipeline";

export interface DiagramSpec {
  kind: DiagramKind;
  /** 한국어 라벨 (종류별 개수·순서는 ShortsLine.diagram 주석 참고) */
  labels: string[];
  /** 영어 라벨 — 없으면 ko 폴백 */
  labelsEn?: string[];
  /**
   * fork에서 **강조할 결과** (1=왼쪽, 2=오른쪽). 기본 2.
   *
   * 강조가 왼쪽에 못 박혀 있었다. 이야기의 답이 오른쪽인 편에서 엉뚱한 쪽이
   * 켜졌다 — "방문자가 백 명이어도 요청은 한 번"인데 "요청 백 번"이 민트색이라
   * 그림이 반대로 읽혔다. 기본을 2로 둔 건 다른 종류도 해결을
   * 마지막에 두기 때문이다 (numberline의 고친 값, beforeafter의 후).
   */
  pick?: 1 | 2;
  /**
   * 라벨마다 얹는 아이콘 (labels와 같은 순서, 없으면 null) — pipeline 단계, beforeafter
   * 네 칸에 쓴다 (docs/shorts-icons.html B·C안). 아이콘이 없는 칸은 지금 모습 그대로다.
   */
  icons?: (ProjectIcon | null)[];
}

/** 종류별 [최소, 최대] 라벨 수 — 대본 검증과 렌더가 같은 표를 본다 */
export const DIAGRAM_LABELS: Record<DiagramKind, [number, number]> = {
  numberline: [3, 3],
  fork: [3, 5],
  beforeafter: [4, 4],
  sets: [3, 3],
  pipeline: [2, 5],
};

/** 대본이 넘긴 값이 쓸 수 있는 다이어그램인지 — 아니면 조용히 버린다 */
export function validDiagram(v: unknown): DiagramSpec | undefined {
  const d = v as DiagramSpec | undefined;
  if (!d || typeof d !== "object") return undefined;
  const range = DIAGRAM_LABELS[d.kind];
  if (!range) return undefined;
  const labels = Array.isArray(d.labels)
    ? d.labels.filter((x): x is string => typeof x === "string" && !!x.trim())
    : [];
  if (labels.length < range[0]) return undefined;
  const labelsEn = Array.isArray(d.labelsEn)
    ? d.labelsEn.filter((x): x is string => typeof x === "string" && !!x.trim())
    : [];
  return {
    kind: d.kind,
    labels: labels.slice(0, range[1]),
    ...(labelsEn.length >= range[0]
      ? { labelsEn: labelsEn.slice(0, range[1]) }
      : {}),
    ...(d.pick === 1 || d.pick === 2 ? { pick: d.pick } : {}),
    ...(Array.isArray(d.icons) && d.icons.some((x) => safeIcon(x))
      ? { icons: labels.slice(0, range[1]).map((_, i) => safeIcon(d.icons?.[i])) }
      : {}),
  };
}

/**
 * 녹화의 한 정류장 — readyAt 기준 상대 시각(초).
 * 화면(path)만이 아니라 "무엇이 보이게 올려 뒀는지"(find)까지가 키다.
 * 같은 페이지를 두 문장이 각자 다른 곳을 가리키며 쓸 수 있다.
 */
export interface DemoSegment {
  path: string;
  find?: string;
  start: number;
  end: number;
  /**
   * 가리킨 요소의 세로 중심 (0~1, 녹화 화면 높이 기준).
   *
   * 렌더의 `focus` 샷은 폰 화면을 밴드로 크롭해 크게 보여준다 — 가운데 띠만
   * 보이므로 요소가 그 밖에 있으면 **잘린다**. 실제로 도장을 제대로 잡아
   * 표시까지 했는데 영상에서 위가 잘려 나갔다.
   *
   * 그래서 녹화가 요소의 위치를 남기고, 렌더는 그 지점을 크롭의 가운데로
   * 잡는다. 어느 화면의 어디를 가리켜도 프레임 안에 들어온다.
   */
  focusY?: number;
  /** 그림 한 장짜리 화면(링크 미리보기 카드 등)의 가로세로비 — 있으면 렌더가
   *  폰 프레임 대신 그 비율의 카드로 보여 준다. 앱 화면이 아닌 것을 폰에
   *  억지로 맞추면 늘어나고 잘린다 */
  aspect?: number;
  /**
   * 이 정류장에서 링크나 버튼을 눌렀다 (대본 tap). 렌더는 구간 시작부터 누르기 전 화면을 틀다가 누르는
   * 순간 after 지점(다음 화면이 다 뜬 때)으로 넘어간다 — 페이지를 여는 중인 화면은 건너뛴다.
   * 이 값은 녹화와 같이 Blob에 저장돼 다시 만들 때 그대로 쓰인다 (scripts/shorts.ts saveRecording).
   */
  tap?: {
    /** 누른 자리 — 녹화 화면 폭·높이 기준 0~1 */
    x: number;
    y: number;
    /** 구간 시작에서 몇 초 뒤에 눌렀나 */
    at: number;
    /** 구간 시작에서 몇 초 뒤에 다음 화면이 준비됐나 */
    after: number;
    /** 누른 뒤의 경로 — 화면 안 버튼이면 누르기 전과 같을 수 있다 */
    to: string;
  };
  /**
   * 녹화기가 이 정류장을 믿을 만하게 잡았는가 (12/21부터 적는다).
   * `checked`가 있는 녹화에서 `missed`면 렌더는 이 화면을 쓰지 않고 그 문장의 그림(판·아이콘·모티프)을
   * 대신 띄운다 — 글자를 못 찾았거나, 여러 곳에 있었거나, 찾은 글자가 화면 끝에 붙은 링크·메뉴였던 때다.
   * 12/10 apart 편은 "버그 제보" 링크를 화면 맨 아래에서 찾아 문장과 관계없는 게임 목록이 나갔다.
   */
  checked?: boolean;
  missed?: string;
}

/** 구간 매칭 키 — 렌더와 녹화가 같은 식을 써야 짝이 맞는다 */
export function stopKey(path: string, find?: string): string {
  return find ? `${path}\u0000${find}` : path;
}

export interface ShortsFailCard {
  /** 삽질 카드 제목 (짧게, 2줄 이내) */
  title: string;
  titleEn: string;
  before: string;
  after: string;
  /** en 렌더용 — 없으면(구버전 대본) ko로 폴백 */
  beforeEn?: string;
  afterEn?: string;
}

export interface ShortsBoard {
  steps: { label: string; labelEn?: string; icon?: ProjectIcon }[];
}

export interface ShortsScript {
  template: ShortsTemplate;
  /** 대본이 고른 배경음악 톤 — 없으면 template 트랙 → 아무 트랙 순 폴백 */
  music?: string;
  /** 레포가 고른 영상 테마 (vibelog.json "theme") — 없으면 terminal */
  theme?: string;
  repo: string;
  date: string; // YYYY-MM-DD
  /** eyebrow의 DAY NN — 이 레포의 몇 번째 데브로그인지 */
  day: number;
  lines: ShortsLine[];
  demo: { url: string; steps: string[] };
  /** 삽질 장면 카드. fail 장면이 있을 때만 */
  failCard?: ShortsFailCard;
  /** 한 판에 이어 그리는 단계 — 이 편 이야기를 3–5칸으로 줄인 것. 문장의 step이 칸을 밝힌다 (video/src/Board.tsx) */
  board?: ShortsBoard;
  /** 엔드카드 하단 핸들에 표시할 URL */
  handle: string;
  captions: { ko: string; en: string };
  hashtags: string[];
  /** 커밋 콜드오픈 재료 — 데브로그 frontmatter shas [sha7, 한 줄 메시지] */
  commits?: [string, string][];
  /** 그날 커밋 수 (frontmatter commits) — 콜드오픈 ×N 카운터. shas는 일부만 싣는다 */
  commitCount?: number;
  /** 영문 영상용 커밋 메시지 (frontmatter shasEn) — 없으면 ko로 폴백 */
  commitsEn?: [string, string][];
  /** 8단계에서 업로드 후 기록. poster/posterEn = 훅 헤드라인이 다 켜진 순간의 프레임(썸네일용) */
  /** koSm·enSm: 작게 보는 화면용 540×960 사본 (scripts/small-video.ts) */
  media?: { ko?: string; en?: string; koSm?: string; enSm?: string; poster?: string; posterEn?: string };
  /** 사람이 문장을 고쳐 커밋한 대본 — Blob 초안보다 앞선다 (scripts/shorts.ts loadScript) */
  edited?: boolean;
  /**
   * 문장 고치기(fix.json)를 적용하기 전 문장. 고치기는 언제나 이것에 적용한다 — 이미 고친 문장에
   * 같은 번호로 또 적용하면 번호가 밀려 문장이 겹친다 (12/10 apart·portfolio 끝 문장 반복)
   */
  fixBase?: ShortsLine[];
}

export interface TimedWord {
  text: string;
  start: number; // 초, 오디오 기준
  end: number;
}

export interface TimedSentence {
  /** lines 배열 인덱스 */
  index: number;
  start: number;
  end: number;
  words: TimedWord[];
}

export interface ShortsTiming {
  lang: "ko" | "en";
  /** 내레이션 mp3 전체 길이(초) */
  duration: number;
  sentences: TimedSentence[];
}

/**
 * 템플릿별 콜드오픈 문법 — 내레이션 전 2초를 무엇으로 여는지.
 *   log(ship-it): git log 커밋 타이핑 / error(fail): ✗ 사고 한 줄 /
 *   diff(before-after): git diff의 -before +after
 * 재료(failCard)가 없으면 log로, 커밋도 없으면 콜드오픈 없음.
 * scripts와 video 양쪽이 같은 판정을 써야 영상 길이가 어긋나지 않는다.
 */
export type ColdOpenKind = "log" | "error" | "diff";

export function coldOpenKind(s: ShortsScript): ColdOpenKind | null {
  if (s.template === "fail" && s.failCard?.before) return "error";
  if (
    s.template === "before-after" &&
    s.failCard?.before &&
    s.failCard?.after
  ) {
    return "diff";
  }
  return s.commits?.length ? "log" : null;
}

export function shortsDir(repo: string): string {
  return `content/shorts/${repo}`;
}

export function shortsJsonPath(repo: string, date: string): string {
  return `${shortsDir(repo)}/${date}.json`;
}

export function timingJsonPath(
  repo: string,
  date: string,
  lang: "ko" | "en",
): string {
  return `${shortsDir(repo)}/${date}.${lang}.timing.json`;
}

export function segmentsJsonPath(
  repo: string,
  date: string,
  lang: "ko" | "en",
): string {
  return `${shortsDir(repo)}/${date}.${lang}.segments.json`;
}

export function narrationPath(
  repo: string,
  date: string,
  lang: "ko" | "en",
): string {
  return `${shortsDir(repo)}/${date}.${lang}.mp3`;
}

/**
 * 쇼츠 헤더 오른쪽 템플릿 배지 글자. before-after는 "BEFORE AFTER"가 헤더 폭의 3분의 1을
 * 차지해 CHANGED로 바꿨다 (10/11). 나머지는 템플릿 이름 그대로 ("SHIP IT", "FAIL").
 */
export function templateBadge(template: string): string {
  return template === "before-after" ? "changed" : template.replace("-", " ");
}

/**
 * 줄 나눔(koLines·enLines)을 단어 번호로 바꾼다 — 새 줄이 시작되는 단어들의 번호.
 * 단어는 자막·헤드라인이 그리는 단위(공백으로 나눈 단어, 또는 음성 타이밍의 단어)다.
 * 띄어쓰기를 뺀 글자를 이어 맞춰 보므로 문장부호·공백 차이에 흔들리지 않는다.
 * 줄을 이어 붙인 것이 문장과 다르거나 줄 경계가 단어 한가운데에 떨어지면 null — 폭으로 자른다.
 */
/** 한글·한자 1, 그 밖 0.5 — video/src/theme.ts의 visualLen과 같은 셈 (theme.ts는 폰트를 불러와 여기서 못 쓴다) */
function hookLen(text: string): number {
  let n = 0;
  for (const ch of text) n += /[ᄀ-ᇿ　-鿿가-힯豈-﫿]/.test(ch) ? 1 : 0.5;
  return n;
}

/**
 * 훅의 뜻으로 끊은 줄 중 한 줄에 안 드는 줄을 단어 경계에서 둘로 나눈다 — 두 쪽이 모두 한 줄에
 * 들 때만. 넘치는 줄 하나 때문에 훅 전체를 132px에서 104px로 줄이던 때는 "AI와 나눈 말이 /
 * 커밋에 실렸습니다"처럼 두 줄짜리 훅이 다른 편보다 눈에 띄게 작았다 (apart 10/15). 나눌 곳은
 * 두 쪽 중 긴 쪽이 가장 짧아지는 자리다. 나눠서도 안 들거나 줄이 maxLines를 넘으면 그대로 돌려준다 — 영어 훅을 네 줄로 잘게 쪼개면 104px 두 줄보다 읽기 어렵다.
 */
export function fitHookLines(lines: string[] | undefined, max: number, maxLines = 4): string[] | undefined {
  if (!lines?.length) return lines;
  const out: string[] = [];
  for (const line of lines) {
    const words = line.split(/\s+/).filter(Boolean);
    if (hookLen(line) <= max || words.length < 2) {
      out.push(line);
      continue;
    }
    let best: [string, string] | null = null;
    let bestLen = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const worst = Math.max(hookLen(a), hookLen(b));
      if (worst <= max && worst < bestLen) {
        best = [a, b];
        bestLen = worst;
      }
    }
    if (!best) return lines;
    out.push(...best);
  }
  return out.length > maxLines ? lines : out;
}

/**
 * 글자 크기가 정해진 뒤, 이어 붙여도 한 줄에 드는 이웃 줄을 합친다. 대본이 "검사에 막힌 / 댓글은 /
 * 제한 …"처럼 짧은 줄 둘 뒤에 긴 줄을 두면, 긴 줄 때문에 104px로 내려간 뒤에도 짧은 줄이 그대로
 * 남아 줄 길이가 들쭉날쭉했다 (12/10 vibelog). 104px면 한 줄에 드는 "검사에 막힌 댓글은"을 굳이
 * 끊을 이유가 없다. 합친 줄이 가장 짧아지는 쌍부터 하나씩 합친다.
 */
export function mergeHookLines(lines: string[] | undefined, max: number): string[] | undefined {
  if (!lines || lines.length < 2) return lines;
  const out = [...lines];
  for (;;) {
    let at = -1;
    let bestLen = Infinity;
    for (let i = 0; i + 1 < out.length; i++) {
      const len = hookLen(`${out[i]} ${out[i + 1]}`);
      if (len <= max && len < bestLen) {
        at = i;
        bestLen = len;
      }
    }
    if (at < 0) return out;
    out.splice(at, 2, `${out[at]} ${out[at + 1]}`);
  }
}

/**
 * 자막 한 줄의 폭 어림값 — 52px 굵은 자막 글자 하나(한글)를 1로 센다. 자막 칸은 940px라 한글 18자 남짓이 든다.
 * 실제 렌더(Noto Sans KR 900, 52px)로 지난 대본의 자막 줄 1,189개를 재서 맞춘 값이다 (12/10): 영문 대문자
 * 0.62·소문자 0.58·숫자 0.55·공백 0.22·문장부호 0.25. 어림이라 위아래 6% 안팎 틀리므로 기준을 17에 둔다 —
 * 그러면 폭을 넘은 줄 24개를 모두 잡고, 넘지 않은 줄 18개를 덤으로 잡는다(다시 쓰면 되는 쪽으로 틀린다).
 */
export function captionWidth(text: string): number {
  let n = 0;
  for (const ch of text) {
    if (/[ᄀ-ᇿ㄰-㆏가-힯一-鿿]/.test(ch)) n += 1;
    else if (ch === " ") n += 0.22;
    else if (/[A-Z]/.test(ch)) n += 0.62;
    else if (/[a-z]/.test(ch)) n += 0.58;
    else if (/[0-9]/.test(ch)) n += 0.55;
    else n += 0.25;
  }
  return n;
}

/** 자막 한 줄에 드는 폭 (captionWidth 단위) */
export const CAPTION_LINE_MAX = 17;

/**
 * 자막이 두 줄에 안 드는 문장 — 언어별로. 줄 나눔(koLines·enLines)이 있으면 줄마다, 없으면 문장 전체를
 * 두 줄 폭과 비교한다. 대본의 줄 하나가 폭을 넘으면 렌더에서 그 줄이 다시 접혀 세 줄이 된다 —
 * 12/10 세 편에서 영어 16문장·한국어 1문장이 세 줄 이상으로 나갔다. 줄 폭을 재는 검사가 없어서
 * 사람이 영상을 보고 손으로 고쳤다. 훅은 따로 크게 뜨므로 뺀다.
 */
export function overflowCaptions(lines: ShortsLine[]): { index: number; lang: "ko" | "en"; widest: number }[] {
  const out: { index: number; lang: "ko" | "en"; widest: number }[] = [];
  lines.forEach((l, index) => {
    if (l.scene === "hook") return;
    for (const lang of ["ko", "en"] as const) {
      const text = l[lang] ?? "";
      const split = lang === "ko" ? l.koLines : l.enLines;
      const ok = split && split.length > 0 && split.join("").replace(/\s/g, "") === text.replace(/\s/g, "");
      const widest = ok ? Math.max(...split.map(captionWidth)) : captionWidth(text) / 2;
      if ((ok && split.length > 2) || widest > CAPTION_LINE_MAX) out.push({ index, lang, widest });
    }
  });
  return out;
}

/**
 * 두 줄에 안 드는 자막을 화면에서 나눠 띄울 자리 (12/21). 세 줄짜리 자막은 데모 화면 아래 안전 구역을 넘어
 * 폰 화면을 가렸다 — 사람이 손으로 고친 대본은 문장을 합쳐 두 줄을 넘는 것이 있고, 목소리는 한 문장으로
 * 읽혀야 해서 대본을 둘로 자를 수 없다. 그래서 자막만 쪽으로 나눈다: 쪽마다 두 줄(CAPTION_LINE_MAX 폭)에
 * 들고, 끊는 자리는 쉼표 뒤, 그다음 "~는데·~고·~서·~면" 같은 이음 끝 뒤, 그다음 두 쪽 폭이 비슷한 곳.
 * 쪽은 되도록 둘로 끝나게, 쪽마다 한 줄의 3분의 1 넘게 담는다("또," 하나만 뜨는 쪽을 막는다).
 * 돌려주는 값은 쪽마다 첫 낱말의 순번(0부터). 두 줄에 들면 [0] 하나다.
 */
/** 이 단어 뒤가 끊기 좋은 자리인가 — 쉼표 뒤 2, "~는데·~고·~서·~면" 같은 이음 끝 뒤 1 */
function breakMark(end: string): number {
  return /[,，、]$/.test(end) ? 2 : /(는데요?|지만|고|서|면|니|며|어도|아도|니까|거나)$/.test(end) ? 1 : 0;
}

/**
 * 이 단어이 뒤 단어을 꾸며 같이 붙어 다니는가 — 그 뒤에서는 끊지 않는다("준비될 / 때까지", "매일 / 밤",
 * "for each / letter"). 받침 ㄴ·ㄹ로 끝난 한글 단어(이음 끝 "~면·~는데"는 빼고)과 뒤 단어에 딸린 말
 */
function bindsNext(end: string): boolean {
  const last = end.charCodeAt(end.length - 1) - 0xac00;
  // 목적격 조사 을·를도 받침 ㄹ로 끝나지만 꾸미는 말이 아니다("미니맵을 / 누르면")
  const joins = /(면|는데요?|지만|니까|거나|든지|을|를)[,，]?$/.test(end);
  return (
    (!joins && last >= 0 && last < 11172 && [4, 8].includes(last % 28)) ||
    /^(그|이|저|새|각|몇|매|한|두|세|네|다른|모든|이런|그런|안|못|잘|더|또|꼭|다시|바로|먼저|계속|아직|이미|같이)$/.test(end) ||
    /^(the|a|an|each|every|of|to|for|from|at|in|on|by|with|that|this|my|your|its|their|and|or|but|so)$/i.test(end)
  );
}

/**
 * 뒤 단어이 앞 단어에 기대는가 — 줄 첫머리에 두지 않는다. 의존 명사("할 / 수", "끝날 / 때")와
 * 도움 동사("정해 / 둔", "알려 / 주는", "지워지지 / 않는"), 한국어 문장 속 영어 이름
 */
function leansBack(prev: string, next: string): boolean {
  if (/^(수|것|거|때|줄|중|뿐|데|만큼|대로|듯|채|적)([을를이가은는에도만]|$)/.test(next)) return true;
  // 한국어 문장 속 영어 이름 두 단어("Eleven / v2에서")
  if (/^[A-Za-z0-9.]+$/.test(prev) && /^[A-Za-z0-9]/.test(next) && /[가-힯]/.test(next)) return true;
  return /(아|어|여|해|려|워|와|져|쳐|게|지|고)$/.test(prev) && /^(주|준|줄|두|둔|둘|놓|보|본|버리|버린|있|없|싶|않|못|말)/.test(next);
}

/** 두 단어 사이에서 줄을 끊으면 한 덩어리 말이 갈리는가 — 자막·훅·삽질 카드 제목이 같이 쓴다 */
/** 이 단어 뒤가 끊기 좋은 자리인가 (쉼표 2, 이음 끝 1) — 제목 줄 나눔이 같이 쓴다 */
export function breakAfter(end: string): number {
  return breakMark(end);
}

export function gluedBreak(prev: string, next: string): boolean {
  return bindsNext(prev) || leansBack(prev, next);
}

/** 쪽을 나눌 때 쓰는 한 줄 폭 — 940px 칸에 52px 한글이 18자 든다. 검사용 17은 넘친 줄을 다 잡으려고 낮춘 값이라
 * 여기에 쓰면 두 줄에 드는 문장까지 나뉜다 */
export const CAPTION_PAGE_LINE = 18;
export function captionPages(words: string[], max = CAPTION_PAGE_LINE): number[] {
  const fits = (from: number, to: number) => {
    let lines = 1;
    let width = 0;
    for (let i = from; i < to; i++) {
      const w = captionWidth(words[i]);
      const next = width === 0 ? w : width + 0.22 + w;
      if (next > max && width > 0) {
        lines++;
        width = w;
      } else width = next;
    }
    return lines <= 2;
  };
  const span = (from: number, to: number) => captionWidth(words.slice(from, to).join(" "));
  const pages = [0];
  let from = 0;
  while (!fits(from, words.length)) {
    let best = -1;
    let bestScore = -Infinity;
    for (let k = from + 1; k < words.length; k++) {
      if (!fits(from, k)) break;
      const end = words[k - 1];
      const mark = breakMark(end);
      const balance = -Math.abs(span(from, k) - Math.min(span(k, words.length), max * 2)) / (max * 2);
      const rest = (fits(k, words.length) ? 3 : 0) + (bindsNext(end) ? -2 : 0);
      const thin = span(from, k) < max / 3 || span(k, words.length) < max / 3 ? -5 : 0;
      const score = rest + thin + mark + balance;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    if (best < 0) best = from + 1;
    pages.push(best);
    from = best;
  }
  return pages;
}

/**
 * 자막 한 쪽이 두 줄이 될 때 둘째 줄이 시작하는 단어 순번 (12/22). 한 줄에 들면 null.
 * 앞에서부터 폭을 채우고 꺾던 때는 "홈 화면 줄이 프로젝트 6개만큼 있는지 / 지켜볼게요."처럼 둘째 줄에
 * 단어 하나만 떨어졌다. 두 줄 길이를 고르게 두되, 끊는 자리는 뜻 덩어리 사이에서 고른다:
 * 두 줄이 모두 한 줄 폭에 드는 자리 중에서 길이 차이가 작은 곳을 먼저 보고, 쉼표·이음 끝 뒤를 조금 더
 * 쳐 주고, 꾸미는 말 뒤("안 쓴 / 까닭을")는 피한다. 두 줄 차이가 한 줄의 절반을 넘는 자리는 쉼표 뒤라도
 * 고르지 않는다 — 고를 자리가 없을 때만 쓴다.
 */
export function captionLineBreak(words: string[], max = CAPTION_PAGE_LINE): number | null {
  const span = (from: number, to: number) => captionWidth(words.slice(from, to).join(" "));
  const total = span(0, words.length);
  if (words.length < 2 || total <= max) return null;
  let best: number | null = null;
  let bestScore = -Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = span(0, k);
    const b = span(k, words.length);
    const overflow = a > max || b > max ? -10 : 0;
    const diff = Math.abs(a - b) / Math.max(a, b);
    const lopsided = diff > 0.5 ? -4 : 0;
    const glued = bindsNext(words[k - 1]) || leansBack(words[k - 1], words[k]) ? -3 : 0;
    const score = overflow + lopsided + glued + breakMark(words[k - 1]) * 1.5 - diff * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return best;
}

/** 대본의 줄 나눔이 고른가 — 짧은 줄이 긴 줄의 절반 아래면 쓰지 않고 captionLineBreak로 다시 고른다 */
export function evenLines(words: string[], starts: number[] | null, max = CAPTION_PAGE_LINE): boolean {
  if (!starts || starts.length !== 1) return false;
  const a = captionWidth(words.slice(0, starts[0]).join(" "));
  const b = captionWidth(words.slice(starts[0]).join(" "));
  return Math.min(a, b) >= Math.max(a, b) * 0.5 && Math.max(a, b) <= max;
}

export function lineStarts(words: string[], lines: string[] | undefined): number[] | null {
  if (!lines || lines.length < 2) return null;
  const squash = (x: string) => x.replace(/\s+/g, "");
  if (squash(words.join("")) !== squash(lines.join(""))) return null;
  const ends: number[] = [];
  let acc = 0;
  for (const l of lines.slice(0, -1)) ends.push((acc += squash(l).length));
  const starts: number[] = [];
  let pos = 0;
  for (let i = 0; i < words.length; i++) {
    if (ends.includes(pos) && i > 0) starts.push(i);
    pos += squash(words[i]).length;
  }
  return starts.length === lines.length - 1 ? starts : null;
}


/**
 * 다이어그램 시간표 — 칸마다 [시작(초), 걸리는 시간(초)]. video/src/Diagram.tsx가 이 값으로 그리고,
 * 아래 sceneDrawnSec이 같은 값에서 "다 그려지는 시각"을 계산한다 (12/11). 전에는 두 파일에 숫자를 따로 적어
 * 두었다가 어긋났다 — 숫자선의 고친 값 라벨은 2.7초에 다 떴는데 틈은 2.65초 기준, 전후 그림의 아래 화살표는
 * 2.1초에 다 그려졌는데 틈은 2.0초 기준이었다.
 */
export const DIAGRAM_TIMELINE = {
  numberline: {
    axis: [0.1, 0.5], band: [0.5, 0.45], bad: [1.0, 0.5], arrow: [1.7, 0.6], good: [2.2, 0.45],
    rangeLabel: [0.7, 0.4], badLabel: [1.45, 0.4], goodLabel: [2.3, 0.4],
  },
  fork: { src: [0.2, 0.45], path: [0.7, 0.8], arrow: [1.4, 0.3], b1: [1.55, 0.4], b2: [1.75, 0.4] },
  beforeafter: { a: [0.2, 0.4], ar1: [0.45, 0.5], b: [1.3, 0.45], ar2: [1.6, 0.5], dim: [1.4, 0.5] },
  sets: {
    a: [0.2, 0.5], b: [0.6, 0.5], inter: [1.3, 0.5], num: [1.5, 0.45],
    leftLabel: [0.5, 0.4], rightLabel: [0.9, 0.4],
  },
  // pipeline 칸은 첫 칸 시작에서 칸마다 step초씩 늦게 얹힌다
  pipeline: { rail: [0.3, 0.9], box: [0.4, 0.4], step: 0.35 },
} as const;

/** 시간표 한 종류에서 마지막 칸이 끝나는 시각 */
function timelineEnd(steps: Record<string, readonly [number, number] | number>): number {
  let end = 0;
  for (const v of Object.values(steps)) if (typeof v !== "number") end = Math.max(end, v[0] + v[1]);
  return end;
}

/**
 * 그림이 다 그려지는 시각(장면 시작부터 초) — 다이어그램은 위 시간표에서 계산한다.
 * 모티프는 video/src/Motif.tsx의 박자와 같은 값이라, 그쪽 박자를 바꾸면 여기도 고친다.
 */
export function sceneDrawnSec(line: Pick<ShortsLine, "diagram" | "motif">): number {
  const d = line.diagram;
  if (d) {
    if (d.kind === "pipeline") {
      const P = DIAGRAM_TIMELINE.pipeline;
      const last = P.box[0] + (Math.min(d.labels.length, 5) - 1) * P.step + P.box[1];
      return Math.max(last, P.rail[0] + P.rail[1]);
    }
    return timelineEnd(DIAGRAM_TIMELINE[d.kind]);
  }
  // 모티프는 한 편 2.2초 중 70%에서 뜻이 박힌다
  if (line.motif) return 1.55;
  return 0;
}

/** 다 그려진 그림을 읽는 시간 + 장면이 사라지는 시간 */
const READ_SEC = 1.0;
const FADE_SEC = 0.45;
/**
 * 문장 사이 쉼의 하한(초). 9월 쇼츠들은 문장 사이를 평균 0.45–0.75초 쉬었는데, 10/11 vibelog 편은
 * 0.18초뿐이라 말이 쉬지 않고 이어져 빨라진 것처럼 들렸다.
 * 한 음절을 읽는 빠르기는 9월과 같았다(초당 5.3–6.4음절) — 빨라진 것은 쉼이었다
 * 0.55초도 문장이 바로 이어져 급하게 들려 0.9초로 늘렸다 (12/22)
 */
const MIN_PAUSE = 0.9;
/**
 * 한 문장 뒤에 넣는 틈의 상한과 한 편 전체 상한. 영상 길이 상한(45초)을 걷어낸 뒤로는(12/11)
 * 영상이 길어도 틈을 깎지 않는다 — 45초에 맞춰 틈을 깎던 때는 문장이 많은 편일수록 쉼이 사라져
 * 말이 빨라진 것처럼 들렸다. 한 편 전체 상한은 문장 10개의 숨 쉴 틈과 그림 몇 장이 들어갈 만큼이다
 */
const GAP_MAX = 1.8;
const GAPS_TOTAL_MAX = 16;
/**
 * 훅 문장 뒤 쉼 (12/11). 훅을 다 말하자마자 다음 문장이 붙어 훅 카드에서 다음 장면으로 넘어가는 것이 급했다.
 * 훅을 읽고 한 박자 쉰 뒤 넘어가게 한다. 한 편 상한(GAPS_TOTAL_MAX)에 깎이지 않게 따로 둔다
 */
const HOOK_PAUSE = 1.2;

/**
 * 문장 뒤에 넣을 틈(초) — 문장 번호(timing.sentences 순서)마다. 숨 쉴 틈(MIN_PAUSE)과 그림을 읽을 틈 중 큰 쪽.
 * 장면은 그 문장을 말하는 동안만 화면에 있어서, 문장이 짧으면 그림이 다 그려지기도 전에
 * 다음 장면으로 넘어갔다 (거짓말 탐정 10/10 갈림길 그림 — 2.5초 문장에 그리는 데만 2.15초).
 * 그림이 다 그려지고 READ_SEC 동안 읽힌 뒤 사라질 만큼 내레이션 사이를 벌린다.
 */
/**
 * 두 문장이 같은 그림을 골랐나 — 종류와 라벨이 같으면 같은 그림이다. 대본이 한 그림을 두 문장에 걸쳐
 * 설명하면(10/16 vibelog 편의 "본문 → 최근 글 3편 → 댓글") 렌더가 같은 그림을 처음부터 다시 그려,
 * 같은 다이어그램이 두 번 나온 것처럼 보였다. 이어진 두 문장이면 한 장면으로 이어 둔다
 */
export function sameDiagram(a?: DiagramSpec, b?: DiagramSpec): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  return JSON.stringify(a.labels) === JSON.stringify(b.labels);
}

export function holdGaps(lines: ShortsLine[], timing: ShortsTiming): number[] {
  const ss = timing.sentences;
  // 무대 문장은 동작이 다 끝나고 볼 시간이 지난 뒤에 다음 문장을 시작한다
  const needs = stageNeeds({ lines }, timing);
  const isHook = (i: number) => lines[ss[i].index]?.scene === "hook" && lines[ss[i + 1]?.index]?.scene !== "hook";
  const gaps = ss.map((s, i) => {
    const next = ss[i + 1];
    if (!next) return 0;
    if (isHook(i)) return 0;
    // 숨 쉴 틈 — 문장 사이 쉼이 너무 짧으면
    const pause = Math.max(0, MIN_PAUSE - (next.start - s.end));
    // 그림을 읽을 틈 — 그림이 다 그려지고 읽히기 전에 문장이 끝나면
    // 다음 문장이 같은 그림을 이어 말하면 그림이 화면에 남으므로 기다리지 않는다
    const a = lines[s.index];
    const b = lines[next.index];
    const sameNext =
      sameDiagram(a?.diagram, b?.diagram) || (!a?.diagram && !b?.diagram && !!a?.motif && a.motif === b?.motif);
    const drawn = sameNext ? 0 : sceneDrawnSec(lines[s.index] ?? {});
    const read = drawn ? Math.max(0, drawn + READ_SEC + FADE_SEC - (next.start - s.start)) : 0;
    // 캡처 문장은 가리킨 것을 알아볼 시간까지 둔다
    const shot = a?.capture?.shot?.[timing.lang];
    const at = timing.lang === "en" ? (a?.capture?.atEn ?? a?.capture?.at) : a?.capture?.at;
    const word = shot && at ? s.words[wordIndex(s.words, at)] : undefined;
    const seen = shot ? captureNeeds(s.start, word?.start, shot.marks.length) : 0;
    const act = Math.max(0, Math.max(needs.get(s.index) ?? 0, seen) - next.start);
    return Math.min(GAP_MAX, Math.max(pause, read, act));
  });
  // 한 편 전체 상한 — 큰 틈부터 깎지 않고 같은 비율로 줄인다
  const room = GAPS_TOTAL_MAX;
  const sum = gaps.reduce((a, b) => a + b, 0);
  const scaled = sum > room ? gaps.map((g) => (g * room) / sum) : gaps;
  return scaled.map((g, i) => (ss[i + 1] && isHook(i) ? Math.max(0, HOOK_PAUSE - (ss[i + 1].start - ss[i].end)) : g));
}

/** 틈만큼 뒤 문장들의 시각을 민다 */
export function shiftTiming(timing: ShortsTiming, gaps: number[]): ShortsTiming {
  let acc = 0;
  const sentences = timing.sentences.map((s, i) => {
    const moved = {
      ...s,
      start: s.start + acc,
      end: s.end + acc,
      words: s.words.map((w) => ({ ...w, start: w.start + acc, end: w.end + acc })),
    };
    acc += gaps[i] ?? 0;
    return moved;
  });
  return { ...timing, duration: timing.duration + acc, sentences };
}
