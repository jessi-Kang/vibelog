/**
 * 자막 — docs/03-shorts-spec.md "자막 규칙" 6개 항목 구현.
 *
 * 1. 문장 단위 한 덩어리, 최대 두 줄 (keep-all, 두 줄은 길이를 고르게 — captionLineBreak, 고른 koLines만 그대로).
 *    두 줄에 안 드는 문장은 쪽으로 나눠 말하는 자리에 맞춰 넘긴다 (captionPages, 12/21)
 * 2. 단어는 흐림(.3) → 또렷(1), 단어별 타임스탬프에 맞춰 페이드 ~0.28s
 * 3. 키워드는 켜지는 순간 민트색이 들어가 문장 끝까지 유지 (단어별 색 반전 금지)
 * 4. 음성이 끝나도 다음 문장 시작 −0.15s까지 잔류, 최소 0.4초 보장,
 *    마지막 문장은 엔드카드 위 2초 잔류
 * 5. 키워드는 대본 JSON의 keywords 배열 (script.ts가 마킹)
 * 6. 타이밍은 ElevenLabs 단어 타임스탬프 (timing.json)
 */
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  CAPTION_PAGE_LINE,
  captionPages,
  lineStarts,
  captionLineBreak,
  evenLines,
  type ShortsLine,
  type ShortsScript,
  type ShortsTiming,
  type TimedSentence,
} from "../../scripts/shorts-types";
import {
  FONT_SANS,
  keywordIndices,
  keywordStyle,
  keywordReserve,
  NARRATION_DELAY,
  type ShortsTheme,
} from "./theme";

const WORD_FADE = 0.28;
const LINGER_BEFORE_NEXT = 0.15;
const MIN_DISPLAY = 0.4;
const LAST_LINGER = 2.0;
/** 다음 쪽으로 넘기는 때 — 다음 쪽 첫 낱말 소리보다 이만큼 먼저 */
const PAGE_LEAD = 0.1;

interface Window {
  sentence: TimedSentence;
  from: number; // 오디오 시간
  to: number;
}

function displayWindows(timing: ShortsTiming): Window[] {
  return timing.sentences.map((s, i) => {
    const next = timing.sentences[i + 1];
    const to = next
      ? Math.max(next.start - LINGER_BEFORE_NEXT, s.start + MIN_DISPLAY)
      : s.end + LAST_LINGER;
    return { sentence: s, from: s.start, to };
  });
}

const FS = 52;
const leading = (th: ShortsTheme) => (th.keyword === "marker" ? 1.42 : 1.3);

/** 한 문장의 자막을 쪽과 줄로 나눈 결과 — 그리는 쪽과 그림 자리를 정하는 쪽(pictureShift)이 같이 쓴다 */
function captionLayout(line: ShortsLine, sentence: TimedSentence, lang: "ko" | "en", th: ShortsTheme) {
  const texts = sentence.words.map((w) => w.text);
  // 두 줄에 안 드는 문장은 쪽으로 나눈다 — 다음 쪽 첫 낱말을 말하기 직전에 넘긴다
  const pages = captionPages(texts);
  // "두 번" 같은 여러 단어 구 키워드도 통째로 켜진다
  const kwOn = keywordIndices(texts, lang === "ko" ? line.keywords : line.keywordsEn);
  const breaksOf = (page: number): number[] | null => {
    const first = pages[page];
    const pageWords = texts.slice(first, pages[page + 1] ?? texts.length);
    // 대본의 줄 나눔은 한 쪽에 다 들고 고를 때만 쓴다. 아니면 두 줄 길이가 고르게 끊을 자리를 고른다 (captionLineBreak)
    const scripted = pages.length === 1 ? lineStarts(texts, lang === "ko" ? line.koLines : line.enLines) : null;
    // 칠해지는 단어는 양옆 여백만큼 자리를 더 쓴다 — 이 폭을 빼지 않으면 줄이 넘쳐 마지막 단어만 셋째 줄로 떨어졌다
    const marked = th.keyword === "marker" ? pageWords.filter((_, i) => kwOn.has(first + i)).length : 0;
    const room = CAPTION_PAGE_LINE - marked * 0.45;
    const even = captionLineBreak(pageWords, room);
    return evenLines(pageWords, scripted, room) ? scripted : even === null ? null : [first + even];
  };
  return { pages, kwOn, breaksOf };
}

/**
 * 그림(캡처·무대)을 자막 줄 수에 맞춰 내리거나 올리는 거리 (12/31). 자막은 아래에 붙어 있어 줄이 늘면 위로 자란다.
 * 그림 자리(가운데 880)는 자막이 두 줄일 때 헤더와 자막 사이 가운데다. 한 줄이면 반 줄만큼 내린다.
 * 여러 문장이 한 그림을 같이 쓰면 줄이 가장 많은 문장에 맞춰, 보는 도중에 그림이 움직이지 않는다.
 */
export function pictureShift(script: Pick<ShortsScript, "lines">, timing: ShortsTiming, lines: number[], lang: "ko" | "en", th: ShortsTheme): number {
  let most = 1;
  for (const i of lines) {
    const sentence = timing.sentences.find((s) => s.index === i);
    if (!sentence || !script.lines[i]) continue;
    const { pages, breaksOf } = captionLayout(script.lines[i], sentence, lang, th);
    pages.forEach((_, p) => (most = Math.max(most, 1 + (breaksOf(p)?.length ?? 0))));
  }
  return ((2 - most) * FS * leading(th)) / 2;
}

export const Captions: React.FC<{
  script: ShortsScript;
  timing: ShortsTiming;
  lang: "ko" | "en";
  th: ShortsTheme;
  /** 화면 시간 → 오디오 시간 오프셋 (콜드오픈 포함) */
  offsetSec?: number;
}> = ({ script, timing, lang, th, offsetSec = NARRATION_DELAY }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps - offsetSec; // 오디오 시간

  const win = displayWindows(timing).find((w) => t >= w.from && t < w.to);
  if (!win) return null;

  const line = script.lines[win.sentence.index];
  if (!line) return null;
  // 훅 문장은 자막을 끈다 — 같은 문장이 화면 중앙 헤드라인으로 이미 크게
  // 떠 있어 중복된다. 헤드라인은 HookCard가 말 따라 갱신.
  if (line.scene === "hook") return null;
  const { pages, kwOn, breaksOf } = captionLayout(line, win.sentence, lang, th);
  let page = 0;
  for (let p = 1; p < pages.length; p++) {
    if (t >= win.sentence.words[pages[p]].start - PAGE_LEAD) page = p;
  }
  const first = pages[page];
  const last = page + 1 < pages.length ? pages[page + 1] : win.sentence.words.length;
  const breaks = breaksOf(page);

  return (
    // 자막 안전 구역: 폰 프레임 하단(1390) 아래에서만 논다 — 데모 화면을
    // 가리지 않게 크기도 62→52로
    <div
      style={{
        position: "absolute",
        left: 70,
        right: 70,
        bottom: 190,
        minHeight: 160,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontFamily: FONT_SANS,
          // 줄 나눔이 있어도 글자 크기는 그대로 — 폭을 넘는 줄은 그 안에서 접힌다 (훅과 같은 이유)
          fontSize: FS,
          fontWeight: 900,
          // 마커칠 테마는 상자 겹침 방지로 줄간을 조금 더 (훅과 같은 이유)
          lineHeight: leading(th),
          wordBreak: "keep-all",
          // 줄은 위에서 정한 자리(breaks)에서만 바꾼다. 폭을 넘는 줄만 브라우저가 앞에서부터 채우고 접는다
          textWrap: "pretty",
          // 글자 그림자(다크 검은 그림자·라이트 흰 글로우)는 하이라이트 상자
          // 주변이 뿌옇게 번져 보여 제거. 자막은 폰 프레임 아래
          // 안전 구역에만 놓이므로 그림자 없이도 배경과 안 겹친다.
          color: th.ink,
        }}
      >
        {win.sentence.words.map((w, i) => {
          if (i < first || i >= last) return null;
          // 켜진 뒤에는 꺼지지 않는다 — 문장이 끝날 때까지 유지 (규칙 3)
          const progress = Math.min(1, Math.max(0, (t - w.start) / WORD_FADE));
          const on = progress > 0;
          const isKeyword = kwOn.has(i);
          // 자막은 정적으로 — 흐림→또렷 페이드만, 상승·팝 금지.
          // 움직임은 훅·콜드오픈·인서트 등 다른 영역이 맡는다.
          return (
            <React.Fragment key={i}>
              <span
                style={{
                  opacity: 0.3 + 0.7 * progress,
                  // 켜지는 순간부터 테마의 키워드 규칙(컬러/밑줄/마커) 적용
                  ...(isKeyword ? (on ? keywordStyle(th, 0.5) : keywordReserve(th, 0.5)) : {}),
                }}
              >
                {w.text}
              </span>
              {i < last - 1 ? (breaks?.includes(i + 1) ? <br /> : " ") : null}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
