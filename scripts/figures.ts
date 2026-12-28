/**
 * figures.ts — 데브로그 한 편에 들어갈 삽화를 그린다.
 *
 * 글이 다 써진 뒤에 돈다. 글의 네 섹션을 문단 단위로 넘기고, "이 문단 뒤에
 * 그림이 있으면 이해가 쉬워지는가"를 모델이 판단해 0장 이상을 그린다.
 * 장수 상한은 없다 — 내용이 정한다 (쇼츠의 "구성은 내용이 정한다"와 같다).
 *
 * 그려진 SVG 문자열은 여기서 **바로 검증**된다 (scripts/figure-types.ts의
 * toFigure). 걸린 삽화는 그것만 뺀다 — 글은 그대로 나간다. 한 번은 걸린
 * 이유를 돌려주고 다시 그리게 한다 (쇼츠의 빈 화면 재작성과 같은 한 번).
 * 그래도 안 되면 버린다. 삽화가 없는 글이 틀린 삽화가 든 글보다 낫다.
 *
 * 화면은 검증을 통과한 트리(FigNode)만 그린다. 문자열은 저장하지 않는다.
 */
import Anthropic from "@anthropic-ai/sdk";
import { plainTerms } from "../lib/term-marker";
import { noteUsage } from "./usage";
import { findStyleHits } from "./korean-style";
import { findEnglishHits } from "./english-style";
import { streamMessage } from "./models";
import { plainExamples, plainWriteRules } from "./plain-meaning";
import { CAPTION_FLAVOR_RULE, STORY_PICTURE_RULE } from "./flavor-rule";
import {
  FIG_COLOR_TOKENS,
  FIG_H_MAX,
  FIG_MIN_FONT,
  FIG_SECTIONS,
  FIG_W,
  koreanNumerals,
  pictureSpot,
  splitParas,
  toFigure,
  type FigSection,
  type PostFigure,
  captionEchoesBody,
} from "./figure-types";

// 글·대본과 같은 모델로 맞춘다 (10/5).
// 못 찾으면 models.ts가 Opus 5로 넘어간다.
const MODEL = "claude-opus-5-5";
/**
 * 답의 상한. 16000에서 vibelog/2026-09-12(문단이 많은 글)의 답이 중간에 잘려
 * `]`가 없는 채로 와서 "JSON을 찾지 못했다"로 **그 글의 삽화가 통째로 0장**이
 * 됐다 (백필 #115). 한·영 두 벌의 SVG를 한 답에 내니 장수가 늘면 금방 찬다.
 * 상한을 올리고, 그래도 잘리면 "잘렸다"를 이유로 돌려 한 번 다시 그리게 한다.
 * 이 크기는 SDK가 스트리밍을 요구한다 — ask()가 stream().finalMessage()를 쓴다.
 */
const MAX_TOKENS = 32000;
/**
 * 생각의 깊이. 실측에서 출력의 3/4이 보이지 않는 thinking이었다 (보이는 SVG
 * 2,900토큰 vs 출력 11,000–32,000). 처음은 medium으로 그리고, 검증에 걸린 것만
 * high로 다시 그린다 — "싼 값에 먼저, 실패만 비싸게". 검증기가 실패 신호라서
 * 이 방식이 된다. 품질이 떨어지면(탈락률·그림 수 변화) FIRST를 "high"로 되돌린다.
 */
const EFFORT_FIRST = "medium" as const;
const EFFORT_RETRY = "high" as const;

export interface FigureSections {
  ko: Partial<Record<FigSection, string>>;
  en: Partial<Record<FigSection, string>>;
}

export interface FigureResult {
  figures: PostFigure[];
  /** 검증에 걸려 뺀 삽화 — 실행 기록에 warn으로 남긴다 */
  dropped: string[];
  /** 이 글에 쓴 토큰 합 (재작성 포함). output에는 thinking이 들어 있다 */
  usage: { input: number; output: number };
}

const SECTION_NAME: Record<FigSection, string> = {
  did: "뭘 했나",
  why: "왜",
  fail: "삽질 포인트",
  next: "다음 할 것",
  built: "지금까지 만든 것",
};

const SYSTEM = `당신은 "vibelog" 데브로그의 삽화가입니다. 다 써진 글을 받아, 책 삽화처럼
문단 사이에 들어갈 그림을 SVG로 그립니다. 독자는 개발을 모르는 사람입니다.

## 언제 그리는가

그림이 **글자보다 빨리 이해시키는 대목**에만 그립니다. 원인과 결과, 전과 후,
경계를 넘은 것, 두 갈래, 흐름의 순서, 크기의 비교 — 이런 "구조"가 있는 문단이
후보입니다. 장수 상한은 없지만, 이미 문장만으로 충분한 문단에는 그리지 않습니다.
꾸미려고 그리지 않습니다. 그릴 것이 없으면 빈 배열을 냅니다.

${STORY_PICTURE_RULE}

## 그리는 법

- viewBox는 반드시 "0 0 ${FIG_W} 높이" (높이 120–${FIG_H_MAX}). 그림은 이 크기
  그대로 화면에 놓입니다 — 늘어나지 않으니 좁은 폭에 맞춰 단순하게.
- 쓸 수 있는 태그: svg title g path rect circle ellipse line polyline polygon
  text tspan. 이 밖은 전부 거절됩니다 (style·class·script·image·use·href 금지).
- 색은 토큰만: ${FIG_COLOR_TOKENS.map((t) => `var(--color-${t})`).join(", ")}
  또는 none. 바탕은 어둡습니다 (bg #0a0e14). 선·보조 글자는 muted/line-strong,
  본문 글자는 ink-soft, 강조 하나는 accent, 경고·경계는 warn. 강조는 한 그림에
  하나만.
- 폰트는 var(--font-sans)(단어) 또는 var(--font-mono)(숫자·시각). font-size는
  **${FIG_MIN_FONT} 이상** — 좁은 화면에서 줄어들기 때문입니다. 라벨은 짧게, 한 줄에.
- 모든 글자와 도형이 viewBox 안에 들어와야 합니다. 라벨끼리 겹치지 않게 좌표를
  넉넉히 잡습니다. text-anchor로 끝을 맞춥니다.
- 첫 자식은 <title> — 그림이 무엇을 보여 주는지 한 문장 (스크린 리더용).
- **라벨의 숫자는 그 섹션 본문에 있는 숫자만** 씁니다. 섹션마다 "쓸 수 있는 숫자"
  목록을 같이 줍니다 — 그 밖의 숫자는 검증기가 거절합니다 (재작성 비용이 듭니다).
  목록이 "없음"이면 그 섹션 그림에는 숫자를 쓰지 않습니다. 본문에 없는 숫자·사실을
  그림에 넣지 않습니다. 시각은 본문 표기 그대로 (본문이 "6시 6분"이면 6:06은 되지만
  6:00은 안 됩니다).
- 영문 그림(svgEn)은 같은 도형·같은 좌표에 라벨만 영어로. 영어는 글자가 길어지니
  x 좌표를 그에 맞게 조금 옮겨도 됩니다.
- 라벨 텍스트에는 <, >, & 를 쓰지 않습니다.
- **화살표·꺾쇠를 글자로 쓰지 않습니다** (→ ▸ ▾ 같은 글자). 폰트마다 높이가 달라 옆 글자와
  어긋나고 작게 보입니다. 흐름 화살표와 펼침 꺾쇠는 path 선(fill none, stroke-width 1.5,
  stroke-linecap round)으로 그립니다. 글자 사이에 넣은 화살표 글자도 마찬가지로, 라벨을
  둘로 나누고 그 사이에 선을 그립니다.
- 정렬: 한 칸 안 글자는 칸의 세로 가운데에(기준선 = 칸 가운데 + 글자 크기 × 0.35), 칸 오른쪽
  끝에 둔 것은 왼쪽 여백과 같은 여백으로, 여러 줄이면 첫 줄 위와 끝 줄 아래 여백을 같게, 글자 줄 수가 같은 칸끼리는 높이를 같게, 같은 단계의 칸·목록은 왼쪽 끝 x를 같게 둡니다.
- 간격: 줄 이름("전", "후" 같은 라벨)은 자기 도형 바로 옆에 둡니다. 라벨 끝에서 16px 안팎에
  도형이 시작하고, 남는 폭은 도형을 넓혀 오른쪽 끝(x 370)까지 씁니다. 시작이 늦는 막대는 라벨에서
  막대까지 옅은 선(line-strong)을 그어 같은 줄임을 보입니다. 라벨만 왼쪽 끝에 두고 도형을 오른쪽
  절반에 모으면 거절됩니다.
- 시간 막대의 길이는 걸린 시간입니다. 시작이 앞당겨지거나 늦춰졌을 뿐이면 전후 막대의 길이를
  같게 두고 자리만 옮깁니다. 한쪽 끝을 늘이면 더 오래 걸린다는 뜻이 됩니다.
- **수는 아라비아 숫자로** — "4회차", "20건", "6시". "네 회차", "스무 건"처럼
  한글로 풀지 않습니다. alt·caption도 같습니다. 그리고 본문에 없는 수는 한글로도
  적지 않습니다 — 본문이 "여러 회차"라고만 했으면 그림도 수를 세지 않습니다.

## alt·caption 문장

caption은 그림 아래 한 줄이고, 글 본문과 같은 사람이 쓰는 문장입니다. 그림 라벨과 바로 위
문단이 이미 말한 것을 다시 쓰지 않습니다 — 본문 문장을 줄여 옮기면 그 문단을 한 번 더 읽히고,
두 일을 쉼표로 맞붙인 꼴("~을 만들고, ~는 ~에서 찾습니다")만 남아 어색해집니다 (12/16, 지난
그림 설명 163개 중 22개가 본문 한 문장을 거의 그대로 옮겼습니다). 그림과 본문 어디에도 없지만
그림을 읽는 데 필요한 것(무엇을 비교해 보라는지 등)이 있을 때만 쓰고, 없으면 caption과 captionEn을
빈 문자열 ""로 둡니다. 쓸 때는 그림이 보여 주는 일을 그대로 말합니다. 빗대거나("입력창은 앞문", "서버가 지킵니다") "~일 뿐이었습니다"로
깎아내렸다가 "이제 ~"로 뒤집는 한 줄 요약을 쓰지 않습니다 — 12/10 그림 설명이 그렇게
나갔고, 지난 그림 설명 140개 중 12개가 "이제 ~", "~가 남습니다" 같은 꼴이었습니다.
아래 규칙을 alt·caption에도 그대로 지킵니다.

${CAPTION_FLAVOR_RULE}

${plainWriteRules()}
${plainExamples()}

## 출력

JSON 배열 하나만, 코드펜스 없이:
[{"section": "why", "after": 1, "alt": "한 문장", "altEn": "one sentence",
  "caption": "그림 아래 한 줄 (없으면 빈 문자열)", "captionEn": "one line (or empty)",
  "svg": "<svg viewBox=\\"0 0 ${FIG_W} 200\\" role=\\"img\\"><title>…</title>…</svg>",
  "svgEn": "<svg …>…</svg>"}]

section은 did/why/fail/next(소개 글은 built도), after는 그 섹션의 문단 번호(0부터) — 그 문단 **뒤**에
놓입니다. 문단 번호는 아래 본문에 적힌 것을 그대로 씁니다.`;

function paraBlock(
  label: string,
  sections: Partial<Record<FigSection, string>>,
): string {
  const out: string[] = [];
  for (const k of FIG_SECTIONS) {
    const md = sections[k];
    if (!md) continue;
    out.push(`### ${k} — ${SECTION_NAME[k]} (${label})`);
    // 검증기(inventedNumbers)와 같은 눈으로 본문의 숫자를 미리 뽑아 준다 —
    // 백필·정규 회차에서 걸린 삽화의 탈락 사유가 전부 "본문에 없는 숫자"였다.
    // 목록을 주면 첫 답에서 맞히고, 재작성(입력 3–5배)이 줄어든다.
    out.push(`쓸 수 있는 숫자: ${allowedNumbers(md)}`);
    splitParas(md).forEach((p, i) => out.push(`[${i}] ${p}`));
  }
  return out.join("\n");
}

/** 본문에 있는 숫자 목록 — 검증기가 허용하는 것과 같은 규칙(콤마 제거, 소수 포함) */
function allowedNumbers(md: string): string {
  const nums = [...new Set(md.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [])];
  return nums.length ? nums.join(", ") : "없음";
}

export function buildUserPrompt(title: string, s: FigureSections, note?: string): string {
  return [
    `# ${title}`,
    ...(note ? ["", note] : []),
    "",
    "## 한국어 본문 (문단 번호 = after 값)",
    paraBlock("ko", s.ko),
    "",
    "## 영어 본문 (같은 문단 번호)",
    paraBlock("en", s.en),
  ].join("\n");
}

function extractJsonArray(text: string): unknown[] {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/, "")
    .replace(/\s*```$/, "");
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1)
    throw new Error(`삽화 JSON을 찾지 못했습니다: ${text.slice(0, 120)}`);
  const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error("삽화 JSON이 배열이 아닙니다");
  return parsed;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * 모델 답(문자열) → 검증 통과한 삽화와, 걸린 것의 이유.
 * 순수 함수 — check-figures.ts가 고정 답으로 이 길을 매번 다시 태운다.
 */
export function parseFigureReply(
  text: string,
  s: FigureSections,
): { figures: PostFigure[]; dropped: { index: number; reason: string; raw?: string }[] } {
  const figures: PostFigure[] = [];
  const dropped: { index: number; reason: string; raw?: string }[] = [];
  let items: unknown[];
  try {
    items = extractJsonArray(text);
  } catch (e) {
    return { figures, dropped: [{ index: -1, reason: (e as Error).message }] };
  }
  items.forEach((raw, index) => {
    // 걸린 항목은 그 항목만 되돌려 보낸다 — 첫 답 전체를 다시 보내면 입력이
    // 3–5배가 된다 (실측: 재작성 입력 8,700–17,000 vs 첫 호출 3,000).
    const drop = (reason: string) =>
      dropped.push({ index, reason, raw: JSON.stringify(raw).slice(0, 6000) });
    if (!raw || typeof raw !== "object") return drop("항목이 객체가 아닙니다");
    const it = raw as Record<string, unknown>;
    const section = str(it.section) as FigSection;
    if (!FIG_SECTIONS.includes(section)) return drop(`모르는 섹션: ${str(it.section)}`);
    const ko = s.ko[section] ?? "";
    const en = s.en[section] ?? "";
    const paras = splitParas(ko);
    const nKo = paras.length;
    const after = pictureSpot(paras, Number(it.after));
    if (after === null)
      return drop(`after ${String(it.after)}가 ${section}의 문단 수(${nKo}) 밖입니다`);
    const alt = str(it.alt);
    const altEn = str(it.altEn);
    // 본문 한 문장을 거의 그대로 옮긴 설명은 다시 그리게 하지 않고 지운다 — 그림은 그대로 쓴다
    const echoes = captionEchoesBody(str(it.caption), ko);
    const caption = echoes ? "" : str(it.caption);
    const captionEn = echoes ? "" : str(it.captionEn);
    if (!alt) return drop("alt가 비었습니다");
    const koNums = koreanNumerals([alt, caption]);
    if (koNums.length)
      return drop(`alt·caption의 수는 아라비아 숫자로 ("4회차"): ${koNums[0].slice(0, 30)}`);
    try {
      const node = toFigure(str(it.svg), ko);
      const nodeEn = toFigure(str(it.svgEn) || str(it.svg), en || ko);
      // 그림 글자·설명도 화면에 나가는 문장이다 — 본문과 같은 표현 검사("강")를 거친다 (12/17,
      // 그림만 검사 밖이라 '센다' 같은 말이 그림 13곳에 남아 있었다)
      const styleHit = figureStyleHits([alt, caption, ...nodeTexts(node)], [altEn, captionEn, ...nodeTexts(nodeEn)])[0];
      if (styleHit) return drop(`그림 글자·설명에 쓰지 않는 말 「${styleHit.match}」: ${styleHit.why}`);
      figures.push({
        section,
        after,
        alt,
        altEn: altEn || alt,
        caption,
        captionEn: caption ? captionEn || caption : "",
        node,
        nodeEn,
      });
    } catch (e) {
      drop((e as Error).message);
    }
  });
  return { figures, dropped };
}

/** 그림 트리의 글자 전부 — 표현 검사에 넘긴다 */
export function nodeTexts(n: unknown): string[] {
  if (!n || typeof n !== "object") return [];
  const o = n as { text?: unknown; children?: unknown };
  const own = typeof o.text === "string" ? [o.text] : [];
  return [...own, ...(Array.isArray(o.children) ? o.children.flatMap(nodeTexts) : [])];
}

/** 그림 글자·설명의 "강" 표현 — 한국어는 한국어 목록, 영어판은 영어 목록 */
export function figureStyleHits(ko: string[], en: string[]): { match: string; why: string }[] {
  const strong = <T extends { rule: { level: string; why: string }; match: string }>(hs: T[]) =>
    hs.filter((h) => h.rule.level === "strong").map((h) => ({ match: h.match, why: h.rule.why }));
  return [
    ...ko.flatMap((t) => strong(findStyleHits(t, { quoted: true }))),
    ...en.flatMap((t) => strong(findEnglishHits(t, { quoted: true }))),
  ];
}

export async function generateFigures(
  title: string,
  sections: FigureSections,
  /** 글 종류에 따른 덧붙임 — 소개 글은 구조 그림을 적어도 한 장 그리게 한다 */
  note?: string,
): Promise<FigureResult> {
  // 용어 설명 표시([[용어|설명]])는 괄호 표기로 — 삽화 모델이 표시를 그림 글자로 옮기지 않게
  const plain = (o: Partial<Record<FigSection, string>>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v && plainTerms(v)])) as Partial<Record<FigSection, string>>;
  sections = { ko: plain(sections.ko), en: plain(sections.en) };
  const client = new Anthropic();
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: buildUserPrompt(title, sections, note) },
  ];
  // 스트리밍으로 받는다. 상한을 32000으로 올리자 SDK가 "10분을 넘길 수 있는
  // 요청은 스트리밍이 필수"라며 요청을 보내기도 전에 거절했다 (백필 #116, 4편
  // 전부 호출 0번에 실패). 답은 finalMessage()로 한 덩어리로 받으니 아래는 같다.
  const ask = async (
    effort: "medium" | "high",
  ): Promise<{ text: string; cut: boolean }> => {
    const res = await streamMessage(client, {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort },
      // 규칙(~800토큰)은 글마다 같다 — 같은 밤의 두 번째 글·재작성은 캐시에서 읽는다
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages,
    });
    // 실측 토큰을 실행 기록에 남긴다 — 비용은 여기서만 정확히 셀 수 있다.
    // output에는 보이지 않는 thinking 토큰이 포함된다 (Opus 5는 기본으로 생각한다).
    usage.input += res.usage.input_tokens;
    usage.output += res.usage.output_tokens;
    noteUsage("figures", res.usage);
    return {
      text: res.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join(""),
      cut: res.stop_reason === "max_tokens",
    };
  };
  const CUT = `답이 ${MAX_TOKENS} 토큰 상한에서 잘렸습니다`;
  const usage = { input: 0, output: 0 };

  const first = await ask(EFFORT_FIRST);
  // 잘린 답은 JSON이 닫히지 않아 통째로 못 읽는다 — 파싱 대신 "잘렸다"를 이유로 둔다
  let { figures, dropped } = first.cut
    ? { figures: [] as PostFigure[], dropped: [{ index: -1, reason: CUT }] }
    : parseFigureReply(first.text, sections);

  // 한 번 다시 — 이유를 그대로 돌려준다.
  //   걸린 삽화가 있으면: 걸린 것만 고쳐 내게 한다 (통과한 것은 그대로 둔다).
  //   답이 잘렸으면: 장수를 줄이거나 단순하게 해서 전체를 다시 내게 한다.
  if (dropped.length && (dropped[0].index !== -1 || first.cut)) {
    console.log(
      first.cut
        ? `[figures] ${CUT} — 줄여서 다시 그리게 합니다`
        : `[figures] 검증에 걸린 삽화 ${dropped.length}장 — 다시 그리게 합니다`,
    );
    // 첫 답을 assistant 턴으로 되돌려 보내지 않는다. 걸린 항목의 JSON과 이유만
    // 본문 뒤에 붙인 **새 user 턴 하나**로 묻는다 — 잘린 답(32,000토큰)을 다시
    // 보내는 일도 없어진다.
    messages.length = 0;
    messages.push({
      role: "user",
      content:
        buildUserPrompt(title, sections) +
        "\n\n## 다시 그릴 것\n" +
        (first.cut
          ? `${CUT}. 그림 장수를 줄이거나 도형을 단순하게 해서, 꼭 필요한 그림만 ` +
            "같은 형식의 JSON 배열로 내세요."
          : "아래 항목이 검증에 걸렸습니다. 고쳐서 **이 항목들만** 같은 형식의 JSON " +
            "배열로 내세요 (통과한 다른 항목은 이미 받았으니 다시 내지 않습니다). " +
            "고칠 수 없으면 빈 배열을 내세요.\n\n" +
            dropped
              .map((d) => `- [${d.index}] 이유: ${d.reason}\n  항목: ${d.raw ?? "(없음)"}`)
              .join("\n")),
    });
    const second = await ask(EFFORT_RETRY);
    const retry = second.cut
      ? { figures: [] as PostFigure[], dropped: [{ index: -1, reason: `${CUT} (두 번째도)` }] }
      : parseFigureReply(second.text, sections);
    figures = [...figures, ...retry.figures];
    dropped = retry.dropped;
  }

  // 같은 자리에 둘이 붙으면 그림이 연달아 두 장이다 — 앞의 것만 남긴다
  const seen = new Set<string>();
  const unique = figures.filter((f) => {
    const k = `${f.section}:${f.after}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return {
    figures: unique,
    dropped: dropped.map((d) => (d.index === -1 ? d.reason : `#${d.index} ${d.reason}`)),
    usage,
  };
}
