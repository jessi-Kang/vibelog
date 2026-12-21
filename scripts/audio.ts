/**
 * audio.ts — 쇼츠 대본 → ElevenLabs 내레이션(mp3) + 문장/단어 타이밍(timing.json) + 배경음악.
 *
 * 내레이션: docs/03-shorts-spec.md 확정 설정. 타이밍은 항상 생성된 음성의
 * 타임스탬프로 잡는다 — 같은 설정이라도 테이크마다 길이가 달라지기 때문.
 * 음악: video/assets/music/<template>.mp3가 있으면 그걸 쓰고(권장),
 * 없으면 ElevenLabs Music API로 45초 인스트루멘탈을 생성해 같은 경로에 캐시.
 *
 * 사용: npx tsx scripts/audio.ts <repo> <date> [ko|en|both]
 * 필요 환경변수: ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { blobGet, blobPut } from "./blob-cache";
import {
  holdGaps,
  narrationPath,
  shiftTiming,
  shortsJsonPath,
  timingJsonPath,
  type ShortsScript,
  type ShortsTiming,
  type TimedSentence,
  type TimedWord,
} from "./shorts-types";

const API = "https://api.elevenlabs.io/v1";
/**
 * 목소리 모델 — Eleven v4로 만들고, 실패하면(크레딧을 다 쓴 경우 등) 예전 모델 v2로 다시 만든다 (12/10).
 * 10/11에도 v4를 먼저 쓰게 했다가 같은 날 v2로 되돌렸는데, 12/10 v4를 설정값과 함께 다시 쓰기로 했다.
 * 값은 ElevenLabs 앱의 v4 설정 화면과 같게 둔다 (12/21): 안정성 Robust(1.0), 유사성 최대, 복제 강도 0.
 * 언어는 영어판만 en으로 고르고 한국어판은 고르지 않는다(자동) — 앱에서 영어 대본을 언어 자동으로 만들면 영어로 고른 것보다
 * 못했고, 한국어 대본에는 GitHub·README 같은 영어 낱말이 섞여 ko로 고정하면 그 낱말까지 한국어 소리로 읽을 수 있다. 앱 화면에 없는 값(speaker boost·style·speed)은 보내지 않는다. 같은 문장을 앱에서 만들면 고르게
 * 들리는데 파이프라인 녹음만 들뜨고 끝을 끌어서, 앱과 다른 값과 읽는 방식을 모두 걷어냈다.
 */
const MODEL_V4 = "eleven_v4";
const MODEL_V2 = "eleven_multilingual_v2";
const VOICE_SETTINGS_V4 = { stability: 1, similarity_boost: 1 };
const CLONE_STRENGTH = { ko: 0, en: 0 } as const;
/** 고르는 언어 — 한국어판은 비워 둬 자동으로 둔다 */
const LANGUAGE: Record<"ko" | "en", string | undefined> = { ko: undefined, en: "en" };
// v2 대비용 — docs/03-shorts-spec.md 승인 샘플 기준값 (2026-09-09 갱신). v4가 실패할 때만 쓴다
const VOICE_SETTINGS = {
  stability: 0.5,
  similarity_boost: 0.75,
  style: 0,
  use_speaker_boost: true,
  speed: 1.0,
};
type Model = { id: string; settings: Record<string, number | boolean>; language?: string };
function modelsFor(lang: "ko" | "en"): Model[] {
  return [
    { id: MODEL_V4, settings: { ...VOICE_SETTINGS_V4, clone_strength: CLONE_STRENGTH[lang] }, language: LANGUAGE[lang] },
    { id: MODEL_V2, settings: VOICE_SETTINGS },
  ];
}
const MUSIC_PROMPT =
  "minimal lo-fi electronic, soft synth pad, muted plucked melody, " +
  "light percussion around 90 BPM, sits under narration, no vocals, no drops, " +
  "beat enters at 8 seconds, fade out in the last 3 seconds";
const SENTENCE_GAP = "\n\n";

function apiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY가 없습니다");
  return key;
}

interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/**
 * ── 발음용 텍스트의 원칙 (여러 번 헛짚고 정리된 것) ──
 *
 * **맞춤법이 아니라 소리 나는 대로 적는다.** TTS에 아라비아 숫자를 맡기면
 * 음절을 뭉개고("222개"→"22엉개"), 맞춤법대로 적으면 읽기가 뻣뻣해진다
 * ("이백이십이 건"). 그래서 발음용 텍스트는 한글 받아쓰기처럼 쓴다 —
 * 숫자는 자릿수 가리지 않고 전부 풀고, 단위는 붙여 쓰고, 된소리와
 * 연음까지 미리 반영한다.
 *
 *   222건이  → 이백이십이꺼니     3.5초  → 삼쩜오초
 *   0건이    → 영꺼니             3점을  → 삼쩌믈
 *
 * 표기(자막·카드·글)는 아라비아 숫자 그대로다 — 바뀌는 건 TTS로 가는
 * 텍스트뿐이다. 음절 수는 보존되므로 자막 정렬(alignment)에도 영향이 없다.
 */
const NATIVE_NUM = [
  "", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열",
  "열한", "열두", "열세", "열네", "열다섯", "열여섯", "열일곱", "열여덟",
  "열아홉", "스무",
];
/** 시각의 "시"는 고유어 — "11시"는 [열한시]. 24시까지 (스물네시) */
function hourRead(n: number): string | null {
  if (n >= 1 && n <= 20) return NATIVE_NUM[n] || null;
  if (n >= 21 && n <= 24) return `스물${NATIVE_NUM[n - 20]}`;
  return null;
}

const NATIVE_UNIT =
  /^(\d+)(시간|개(?!월)|대|명|번(?!지|호)|편|줄|장|가지|마리|권|벌|곳|칸|살|군데|문제|판|곡|잔|자리|차례|마디|배(?!포|송|열|치))(.*)$/u;

/** 한자어 수사 풀어쓰기 — "222" → "이백이십이", "0" → "영" */
const SINO_DIGIT = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
export function sinoRead(n: number): string {
  if (n === 0) return "영";
  if (!Number.isInteger(n) || n < 0 || n >= 1e12) return String(n);
  // 만·억은 재귀로 — 예전엔 10만부터 포기하고 숫자를 그대로 돌려줘
  // 뭉갬이 재발할 지점이었다 ("123,456건" 등)
  if (n >= 1e8) {
    const rest = n % 1e8;
    return sinoRead(Math.floor(n / 1e8)) + "억" + (rest ? sinoRead(rest) : "");
  }
  if (n >= 10000) {
    const head = Math.floor(n / 10000);
    const rest = n % 10000;
    return (head === 1 ? "만" : sinoRead(head) + "만") + (rest ? sinoRead(rest) : "");
  }
  let s = "";
  let rest = n;
  for (const [u, name] of [[1000, "천"], [100, "백"], [10, "십"]] as const) {
    const d = Math.floor(rest / u);
    if (d > 0) s += (d === 1 ? "" : SINO_DIGIT[d]) + name;
    rest %= u;
  }
  return s + SINO_DIGIT[rest];
}

/**
 * 수사 뒤에서 된소리로 굳는 한자어 단위 — 소리대로 적는다.
 * 件은 [껀](사건[사껀]과 같은 이치), 點은 [쩜](초점[초쩜]).
 * 여기 없는 단위는 표기 그대로가 곧 소리다.
 */
const TENSE: Record<string, string> = { 건: "껀", 점: "쩜" };

/**
 * 단위와 그 뒤 조사를 소리대로 — 된소리를 적고, 그 안에서 연음까지 잇는다.
 *   건이 → 껀이 → 꺼니   ·   점을 → 쩜을 → 쩌믈   ·   곳에 → 고세
 *
 * 연음은 여기(단위+조사)에만 건다. 숫자 읽기 안쪽까지 이으면
 * "이백이십이"가 "이배기시비"가 되어 낱말 꼴이 사라지고, 고유어에서는
 * ㄴ첨가를 놓쳐 "열여섯"이 "여려섯"으로 틀리기까지 한다. 받은
 * 예시("삼쩜오", "이백이십이껀")도 숫자 읽기는 그대로 둔 형태다.
 */
function unitSay(unit: string): string {
  const t = TENSE[unit[0]];
  return liaise(t ? t + unit.slice(1) : unit);
}

/**
 * 연음 — 받침이 뒤 음절의 빈 초성(ㅇ)으로 넘어가는 것을 미리 적는다.
 * "이백이십이껀이"를 그대로 보내면 TTS가 음절을 또박또박 끊어 읽는다.
 * "이백이십이꺼니"로 적어 보낸다.
 *
 * 홑받침만 옮긴다. 겹받침은 앞뒤를 쪼개야 해서 규칙이 커지고, 숫자+단위
 * 조합에서는 나오지 않는다. ㅇ 받침은 넘어가지 않고(영이→영이), ㄷ·ㅌ은
 * 구개음화까지 얽혀 있어 건드리지 않는다.
 */
const BASE = 0xac00;
const T_TO_L: Record<number, number> = {
  1: 0, 2: 1, 4: 2, 8: 5, 16: 6, 17: 7, 19: 9, 20: 10, 22: 12, 23: 14,
  24: 15, 26: 17, 27: 18,
};
export function liaise(text: string): string {
  const ch = [...text];
  for (let i = 0; i < ch.length - 1; i++) {
    const a = ch[i].codePointAt(0)! - BASE;
    const b = ch[i + 1].codePointAt(0)! - BASE;
    if (a < 0 || a > 11171 || b < 0 || b > 11171) continue;
    const t = a % 28;
    const nextL = Math.floor(b / 588);
    if (!t || nextL !== 11) continue; // 받침이 없거나, 뒤가 빈 초성이 아니다
    const L = T_TO_L[t];
    if (L === undefined) continue; // 겹받침·ㅇ·ㄷ·ㅌ — 그대로 둔다
    ch[i] = String.fromCodePoint(BASE + (a - t));
    ch[i + 1] = String.fromCodePoint(BASE + L * 588 + (b % 588));
  }
  return ch.join("");
}

/** "3.5" 같은 소수 표기까지 읽는 숫자 독음 — "삼쩜오". 정수면 sinoRead 그대로 */
function readNum(s: string): string {
  const [int, frac] = s.split(".");
  const head = sinoRead(Number(int));
  if (frac == null || frac === "") return head;
  // 소수부는 자릿수를 하나씩 읽는다 — "3.14" → "삼점일사"
  const tail = [...frac]
    .map((c) => (c === "0" ? "영" : SINO_DIGIT[Number(c)]))
    .join("");
  return `${head}쩜${tail}`;
}

export function speakToken(tok: string): string {
  // 0) 천 단위 콤마 제거 — "2,889곳"은 콤마 때문에 아래 규칙이 하나도 안
  //    걸려 원문이 그대로 TTS로 가 뭉개졌다. 표기(자막·카드)는 콤마를
  //    유지하고 발음용 토큰만 편다.
  tok = tok.replace(/(\d),(?=\d{3})/g, "$1");
  // 0.45) 시각·시간 — "시"는 고유어, "분·초"는 한자어라 한 토큰 안에서
  //       읽는 법이 갈린다. 통째로 쪼개지 않으면 앞만 풀리고 뒤는 아라비아
  //       숫자로 남는다 ("11시30분에" → "십일시30부네"). 시는 [열한시].
  const hm = tok.match(/^(\d{1,2})시(?!간)(?:(\d{1,2})분)?(?:(\d{1,2})초)?([가-힣].*)?$/u);
  if (hm && hourRead(Number(hm[1]))) {
    const parts = [`${hourRead(Number(hm[1]))}시`];
    if (hm[2]) parts.push(`${sinoRead(Number(hm[2]))}분`);
    if (hm[3]) parts.push(`${sinoRead(Number(hm[3]))}초`);
    return parts.join("") + unitSay(hm[4] ?? "");
  }
  // 0.46) "2시간30분" — 시간은 고유어, 뒤의 분·초는 한자어
  const hs = tok.match(/^(\d{1,2})시간(?:(\d{1,2})분)?(?:(\d{1,2})초)?([가-힣].*)?$/u);
  if (hs) {
    const n = Number(hs[1]);
    const parts = [`${n >= 1 && n <= 20 ? NATIVE_NUM[n] : sinoRead(n)}시간`];
    if (hs[2]) parts.push(`${sinoRead(Number(hs[2]))}분`);
    if (hs[3]) parts.push(`${sinoRead(Number(hs[3]))}초`);
    return parts.join("") + unitSay(hs[4] ?? "");
  }
  // 0.5) 범위 "30~45초" — 물결표는 TTS가 아예 못 읽는다. 왼쪽은 숫자 독음,
  //      오른쪽은 단위까지 통째로 재귀 처리한 뒤 여전히 숫자로 시작하면
  //      ("45초"처럼 평소엔 안 건드리는 꼴) 강제로 풀어 좌우 읽기를 맞춘다
  const r = tok.match(/^(\d+(?:\.\d+)?)[~∼–](\d.*)$/u);
  if (r) {
    let right = speakToken(r[2]);
    const rd = right.match(/^(\d+(?:\.\d+)?)(.*)$/u);
    if (rd) right = `${readNum(rd[1])}${rd[2].replace(/^\s+/, "")}`;
    return `${readNum(r[1])}에서 ${right}`;
  }
  // 0.6) 퍼센트 — "%" 기호 해석을 TTS에 맡기지 않는다. "50%" → "오십퍼센트"
  const p = tok.match(/^(\d+(?:\.\d+)?)%(p\b|포인트)?(.*)$/iu);
  if (p) return `${readNum(p[1])}퍼센트${p[2] ? "포인트" : ""}${unitSay(p[3])}`;
  // 0.7) 만·억 접미 — "3만개" → "삼만개" (뒤에 또 숫자가 오는 "3만5천" 꼴은
  //      섣불리 쪼개면 더 이상해지니 건드리지 않는다)
  //      "3만5천"처럼 뒤에 자릿수가 더 붙는 꼴도 합쳐서 푼다 — 앞만 풀면
  //      "삼만5천"이 되어 아라비아 숫자가 그대로 남는다
  const wm = tok.match(/^(\d{1,4})만(\d{1,4})(천|백|십)?([가-힣].*)?$/u);
  if (wm) {
    const mul = wm[3] === "천" ? 1e3 : wm[3] === "백" ? 100 : wm[3] === "십" ? 10 : 1;
    const v = Number(wm[1]) * 1e4 + Number(wm[2]) * mul;
    return `${sinoRead(v)}${unitSay(wm[4] ?? "")}`;
  }
  const w = tok.match(/^(\d{1,4})(만|억)(?!\d)(.*)$/u);
  if (w) {
    const v = Number(w[1]) * (w[2] === "만" ? 1e4 : 1e8);
    return `${sinoRead(v)}${unitSay(w[3])}`;
  }
  // 0.8) 소수점 — "3.5초"는 정수 규칙 어디에도 안 걸린다. "삼점오초"
  const d = tok.match(/^(\d+\.\d+)([가-힣].*)?$/u);
  if (d) return `${readNum(d[1])}${unitSay(d[2] ?? "")}`;
  // 2) 고유어 단위: 20까지는 고유어 수사 — "10문제" → "열문제"
  const m = tok.match(NATIVE_UNIT);
  if (m) {
    const n = Number(m[1]);
    const head = n >= 1 && n <= 20 ? NATIVE_NUM[n] : sinoRead(n);
    return `${head}${unitSay(m[2] + m[3])}`;
  }
  // 3) 그 외 숫자+한글 단위 — 자릿수를 가리지 않고 전부 푼다.
  //    한때 "두 자리 이하는 TTS가 알아서 읽는다"고 뒀는데, 실제로 들어 보니
  //    아라비아 숫자는 자릿수와 무관하게 읽기가 불안했다 (들어 보고 확인).
  //    "222건" → "이백이십이껀", "0건" → "영껀", "3점" → "삼쩜".
  const big = tok.match(/^(\d+)([가-힣].*)$/u);
  if (big) return `${sinoRead(Number(big[1]))}${unitSay(big[2])}`;
  // 4) 단위 없이 홀로 선 숫자 (뒤는 문장부호만). 연도 "2026"도
  //    "이천이십육"으로 맞다. 숫자·한글이 더 붙은 꼴(1080×1920 등)은 제외
  const bare = tok.match(/^(\d+)([^\d가-힣a-zA-Z]*)$/u);
  if (bare) return `${sinoRead(Number(bare[1]))}${bare[2]}`;
  return tok;
}

/** 문장 전체의 발음용 변환 — 토큰 순서·공백 구분은 유지된다 (타이밍 정렬용) */
/**
 * 목소리가 잘못 읽은 낱말 — 들어 보고 찾은 것만 적는다. 소리 나는 대로 고쳐 보내고, 음절 수는 그대로라
 * 자막 정렬이 어긋나지 않는다. ㅚ는 [웨]로도 읽는 것이 표준 발음이라 "웨"로 적는다.
 *   외운 → 웨운 (apart 10/11 훅 "외운 답으로"를 "오운 답으로"로 읽었다)
 */
const MISREAD: [RegExp, string][] = [[/^외(우|운|워|울|웠|움)/u, "웨$1"]];
function respell(tok: string): string {
  return MISREAD.reduce((t, [re, to]) => t.replace(re, to), tok);
}

function speakable(sentence: string, lang: "ko" | "en"): string {
  if (lang !== "ko") return sentence;
  return sentence.split(/\s+/).filter(Boolean).map((w) => respell(speakToken(w))).join(" ");
}

async function tts(
  text: string,
  model: Model,
  /** 바로 앞 문장들의 요청 ID(가까운 것이 끝, 최대 3개) — 문장마다 따로 만들 때 억양을 잇는다 */
  previousRequestIds: string[] = [],
  /** 문장마다 따로 읽힐 때 더하는 것 — 언어 지정과 바로 다음 문장(억양을 문장마다 끝맺지 않게) */
  context: { languageCode?: string; nextText?: string } = {},
): Promise<{ audio: Buffer; alignment: Alignment; requestId: string | null }> {
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!voiceId) throw new Error("ELEVENLABS_VOICE_ID가 없습니다");
  const res = await fetch(
    `${API}/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: model.id,
        voice_settings: model.settings,
        ...(previousRequestIds.length ? { previous_request_ids: previousRequestIds.slice(-3) } : {}),
        ...(context.languageCode ? { language_code: context.languageCode } : {}),
        ...(context.nextText ? { next_text: context.nextText } : {}),
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`TTS 실패 ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as {
    audio_base64: string;
    alignment: Alignment;
  };
  return {
    audio: Buffer.from(data.audio_base64, "base64"),
    alignment: data.alignment,
    requestId: res.headers.get("request-id"),
  };
}

/**
 * 문장들을 하나로 이어 TTS를 한 번 호출하고, 문자 단위 타임스탬프를
 * 문장·단어 타이밍으로 되돌린다. 조인 문자열의 문자 오프셋으로 경계를 잡는다.
 */
function toTiming(
  sentences: string[],
  lineIndexes: number[],
  alignment: Alignment,
  lang: "ko" | "en",
): ShortsTiming {
  const chars = alignment.characters;
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;

  const timed: TimedSentence[] = [];
  let cursor = 0; // alignment 문자 배열에서의 위치

  for (let s = 0; s < sentences.length; s++) {
    const sentence = sentences[s];
    // 조인 구분자(공백/개행)를 건너뛴다
    while (cursor < chars.length && /\s/.test(chars[cursor])) cursor++;

    const words: TimedWord[] = [];
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      // 단어의 첫 문자에 도달할 때까지 공백을 소비
      while (cursor < chars.length && /\s/.test(chars[cursor])) cursor++;
      const wStartIdx = cursor;
      // TTS에는 발음 교정된 텍스트가 갔다("2대"→"두 대") — alignment의 문자
      // 소비 길이는 표시 단어가 아니라 발음 형태 기준이어야 정렬이 안 밀린다
      const spokenLen = speakable(word, lang).replace(/\s/g, "").length;
      let consumed = 0;
      while (cursor < chars.length && consumed < spokenLen) {
        // TTS가 문자를 그대로 돌려주므로 순서대로 소비한다
        if (!/\s/.test(chars[cursor])) consumed++;
        cursor++;
      }
      const wEndIdx = Math.max(wStartIdx, cursor - 1);
      words.push({
        text: word,
        start: starts[wStartIdx] ?? 0,
        end: ends[wEndIdx] ?? starts[wStartIdx] ?? 0,
      });
    }
    if (words.length === 0) continue;
    timed.push({
      index: lineIndexes[s],
      start: words[0].start,
      end: words[words.length - 1].end,
      words,
    });
  }

  return {
    lang,
    duration: ends[ends.length - 1] ?? 0,
    sentences: timed,
  };
}

/**
 * 같은 목소리로 같은 문장을 읽힌 적이 있으면 그 녹음을 받아 쓴다.
 *
 * 다시 만들기가 렌더·녹화에서 죽으면 다음 실행이 목소리를 또 만들어 비용이 다시 들었다. 읽을 글자·목소리·
 * 모델·설정을 묶은 지문을 Blob 경로에 넣어 두므로, 하나라도 바뀌면 경로가 달라져
 * 저절로 새로 녹음한다. 타이밍은 저장한 문자 타임스탬프에서 매번 다시 계산한다.
 */
type Take = {
  audio: Buffer;
  alignment: Alignment;
  /** Blob 저장 위치(확장자 뺀 것) */
  base: string;
  /** 저장해 둔 녹음을 받았는가 */
  cached: boolean;
};

async function cachedTts(
  script: ShortsScript,
  lang: "ko" | "en",
  spoken: string,
  fresh = false,
): Promise<Take> {
  let lastErr: unknown;
  const models = modelsFor(lang);
  for (const [i, model] of models.entries()) {
    try {
      return await cachedTtsWith(script, lang, spoken, model, fresh);
    } catch (err) {
      lastErr = err;
      const next = models[i + 1];
      if (!next) break;
      // 응답 본문은 짧게만 — 실행 로그는 공개다
      console.warn(`[audio] ${lang} ${model.id}로 목소리를 못 만들었습니다 (${String((err as Error).message).slice(0, 160)}) — ${next.id}로 다시 만듭니다`);
    }
  }
  throw lastErr;
}

/** 한 번에 읽힌 녹음의 Blob 위치. v2 지문은 예전과 같은 모양으로 둔다 — 그래야 이미 저장해 둔 녹음을 그대로 받아 쓴다 */
function takeBase(script: ShortsScript, lang: "ko" | "en", spoken: string, model: Model): string {
  const key = createHash("sha256")
    .update(
      JSON.stringify({
        spoken,
        voice: process.env.ELEVENLABS_VOICE_ID,
        MODEL_ID: model.id,
        VOICE_SETTINGS: model.settings,
        // 언어를 고르기 전 녹음과 열쇠가 같으면 그 녹음을 받아 쓰므로, 고른 때만 넣는다 (v2 열쇠는 예전 그대로)
        ...(model.language ? { language: model.language } : {}),
      }),
    )
    .digest("hex")
    .slice(0, 16);
  return `shorts/${script.repo}/${script.date}.${lang}.narration.${key}`;
}

/**
 * 12/11 전에 내레이션 전체를 한 번에 읽혀 저장해 둔 녹음이 있으면 받는다 — 없으면 null이고 새로 녹음하지 않는다.
 * 이미 목소리를 만든 편을 다시 만들 때 문장별로 새로 만들어 비용을 또 들이지 않게 한다.
 */
async function savedWholeTake(script: ShortsScript, lang: "ko" | "en", spoken: string): Promise<Take | null> {
  for (const model of modelsFor(lang)) {
    const base = takeBase(script, lang, spoken, model);
    const [audio, align] = await Promise.all([blobGet(`${base}.mp3`), blobGet(`${base}.json`)]);
    if (!audio || !align) continue;
    try {
      const alignment = JSON.parse(align.toString("utf8")) as Alignment;
      console.log(`[audio] ${lang} 저장해 둔 한 번에 읽힌 내레이션을 씁니다 (${model.id}) — 목소리를 새로 만들지 않습니다`);
      return { audio, alignment, base, cached: true };
    } catch {
      // 타임스탬프가 깨졌으면 없는 것으로 본다
    }
  }
  return null;
}

async function cachedTtsWith(
  script: ShortsScript,
  lang: "ko" | "en",
  spoken: string,
  model: Model,
  /**
   * 저장해 둔 녹음을 건너뛰고 새로 녹음한다 — 저장본이 끊겨 들릴 때. 새 녹음은 저장하지 않는다:
   * 저장본보다 나은지 부른 쪽이 비교한 뒤 saveTake로 저장한다
   */
  skipCache = false,
): Promise<Take> {
  const base = takeBase(script, lang, spoken, model);
  const [audio, align] = skipCache
    ? [null, null]
    : await Promise.all([blobGet(`${base}.mp3`), blobGet(`${base}.json`)]);
  if (audio && align) {
    try {
      const alignment = JSON.parse(align.toString("utf8")) as Alignment;
      console.log(`[audio] ${lang} 저장해 둔 내레이션을 씁니다 (${model.id}) — 목소리를 새로 만들지 않습니다`);
      return { audio, alignment, base, cached: true };
    } catch {
      // 타임스탬프가 깨졌으면 새로 녹음한다
    }
  }
  const fresh = await tts(spoken, model, [], model.language ? { languageCode: model.language } : {});
  console.log(`[audio] ${lang} 목소리 모델 ${model.id}`);
  const take: Take = { ...fresh, base, cached: false };
  if (!skipCache) await saveTake(take);
  return take;
}

async function saveTake(take: Take): Promise<void> {
  await Promise.all([
    blobPut(`${take.base}.mp3`, take.audio),
    blobPut(`${take.base}.json`, JSON.stringify(take.alignment)),
  ]);
}

/**
 * 마지막 글자 뒤의 소리를 잘라 낸다. 목소리가 대본에 없는 말을 끝에 덧붙일 때가 있다 —
 * 10/15 vibelog 편은 "남깁니다."를 "남깁니다만."으로 읽었다. 타이밍은 대본 글자에 맞춘 것이라
 * 덧붙은 소리는 자막에 없고 소리로만 튀어나온다. 마지막 글자(마침표 말고 소리 나는 글자)가 끝난
 * 시각 + 0.12초에서 자르고, 끊기는 소리가 나지 않게 0.08초 동안 줄인다. 마침표의 끝 시각은
 * 덧붙은 소리 쪽으로 늘어나 있어 기준으로 쓰지 않는다.
 */
function lastLetterEnd(a: Alignment): number | null {
  for (let i = a.characters.length - 1; i >= 0; i--) {
    if (/[\p{L}\p{N}]/u.test(a.characters[i])) return a.character_end_times_seconds[i] ?? null;
  }
  return null;
}

export function trimTail(mp3: string, lastEnd: number): void {
  if (!(lastEnd > 0)) return;
  const end = lastEnd + 0.12;
  const tmp = mp3.replace(/\.mp3$/, ".trim.mp3");
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-i", mp3,
    "-af", `atrim=end=${end.toFixed(3)},afade=t=out:st=${(end - 0.08).toFixed(3)}:d=0.08`,
    "-c:a", "libmp3lame", "-q:a", "2", tmp,
  ]);
  fs.renameSync(tmp, mp3);
}

/** 10ms마다의 소리 크기(dB) — 자를 자리를 소리로 확인할 때 쓴다 */
function loudness(mp3: string): number[] {
  const RATE = 16000;
  const FRAME = 160;
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", mp3, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], {
    maxBuffer: 1 << 28,
  });
  const n = Math.floor(pcm.length / 2 / FRAME);
  const db: number[] = [];
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = 0; i < FRAME; i++) {
      const v = pcm.readInt16LE((f * FRAME + i) * 2) / 32768;
      sum += v * v;
    }
    db.push(10 * Math.log10(sum / FRAME + 1e-12));
  }
  return db;
}

/** 말이 멎은 자리로 치는 크기, 글자 시각에서 그 자리를 찾아볼 거리, 문장 사이 쉼으로 치는 가장 짧은 길이 */
const QUIET_DB = -40;
const SEARCH_SEC = 0.4;
const MIN_PAUSE_FRAMES = 20;

/**
 * 글자 시각 t 가까이에서 말이 멎은 자리(초). 그 근처에 말이 멎은 곳이 없으면 null.
 * QUIET_DB 아래가 0.2초 넘게 이어진 구간 중 찾아볼 거리에 걸친 가장 긴 구간의 가운데를 고른다 (12/21).
 * 소리가 가장 작은 10ms 한 칸을 고르던 때, 한국어 녹음은 문장 사이 쉼(-55dB 안팎)보다 다음 문장 첫 낱말의
 * 막힌 소리("댓글", "하얗게", "확대"의 ㄷ·ㄱ 앞에서 입을 막는 0.05초, -65–-71dB)가 더 조용해 거기서 잘렸다.
 * 낱말 한가운데에 0.55초 무음이 끼어 말을 더듬는 것처럼 들렸다(12/21 다시 만든 한국어 녹음 10개 중 5개).
 */
export function quietPoint(db: number[], t: number): number | null {
  const c = Math.round(t * 100);
  const lo = Math.max(0, c - SEARCH_SEC * 100);
  const hi = Math.min(db.length - 1, c + SEARCH_SEC * 100);
  let best: [number, number] | null = null;
  // 찾아볼 거리에 걸친 조용한 구간을 앞뒤로 끝까지 따라가 길이를 잰다
  let f = lo;
  while (f <= hi) {
    if (!(db[f] < QUIET_DB)) {
      f++;
      continue;
    }
    let a = f;
    while (a > 0 && db[a - 1] < QUIET_DB) a--;
    let b = f;
    while (b + 1 < db.length && db[b + 1] < QUIET_DB) b++;
    if (b - a + 1 >= MIN_PAUSE_FRAMES && (!best || b - a > best[1] - best[0])) best = [a, b];
    f = b + 1;
  }
  return best ? ((best[0] + best[1]) / 2 + 0.5) / 100 : null;
}

/**
 * 문장 사이에 무음을 넣는다. 돌려주는 값은 실제로 넣은 무음 — 넣지 못한 자리는 0이다.
 * 자르는 자리는 글자 시각이 아니라 실제 소리로 고른다 (12/11). 글자 시각(앞 문장 끝과 다음 문장 시작의
 * 가운데)에서 자르던 때, Eleven v4 녹음은 그 시각이 실제 말이 멎은 자리와 맞지 않아 12/10 세 편의 영어
 * 음성이 말하는 도중에 잘리고 무음이 끼어 렉 걸린 것처럼 끊겼다(자를 자리 8–11곳 중 4–9곳이 말소리 위).
 * v2 녹음은 0곳이었다. 그래서 그 시각 가까이(±0.4초)에서 소리가 가장 작은 곳을 찾아 거기서 자르고,
 * 근처에 말이 멎은 곳이 없으면 그 자리에는 무음을 넣지 않는다 — 말을 자르는 것보다 쉼이 짧은 편이 낫다.
 */
export function padNarration(mp3: string, timing: ShortsTiming, gaps: number[]): number[] {
  const ss = timing.sentences;
  const db = loudness(mp3);
  const used = gaps.map(() => 0);
  const cuts = [0];
  const cutGaps: number[] = [];
  for (let i = 0; i + 1 < ss.length; i++) {
    if (!(gaps[i] > 0.05)) continue;
    const at = quietPoint(db, (ss[i].end + ss[i + 1].start) / 2);
    if (at === null || at <= cuts[cuts.length - 1]) continue;
    cuts.push(at);
    cutGaps.push(gaps[i]);
    used[i] = gaps[i];
  }
  if (cuts.length === 1) return used;
  const parts: string[] = [];
  const labels: string[] = [];
  cuts.forEach((from, k) => {
    const to = cuts[k + 1];
    const trim = to === undefined ? `atrim=start=${from.toFixed(3)}` : `atrim=start=${from.toFixed(3)}:end=${to.toFixed(3)}`;
    const pad = to !== undefined ? `,apad=pad_dur=${cutGaps[k].toFixed(3)}` : "";
    parts.push(`[0:a]${trim},asetpts=PTS-STARTPTS${pad}[s${k}]`);
    labels.push(`[s${k}]`);
  });
  const filter = `${parts.join(";")};${labels.join("")}concat=n=${labels.length}:v=0:a=1[out]`;
  const tmp = mp3.replace(/\.mp3$/, ".padded.mp3");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp3, "-filter_complex", filter, "-map", "[out]", "-c:a", "libmp3lame", "-q:a", "2", tmp]);
  fs.renameSync(tmp, mp3);
  return used;
}

/**
 * 낱말 사이가 뚝뚝 끊겨 들리는 문장 (12/11). vibelog 12/10 영어 녹음은 뒤쪽 다섯 문장에서 낱말마다
 * 0.3–0.4초씩 멎어, 문장 시간 가운데 말하는 몫이 45–55%였다(앞 문장들은 73–76%). 그때까지 쌓인 녹음
 * 939문장을 재 보니 이 다섯 문장만 60% 아래였고, 나머지는 가장 낮은 1%가 68%였다.
 * 낱말 넷 이상인 문장에서 말하는 몫이 60% 아래면 끊긴 문장으로 본다.
 */
export function choppySentences(timing: ShortsTiming): { index: number; share: number }[] {
  const out: { index: number; share: number }[] = [];
  for (const s of timing.sentences) {
    if (s.words.length < 4) continue;
    const span = s.end - s.start;
    if (span <= 0) continue;
    const share = s.words.reduce((a, w) => a + (w.end - w.start), 0) / span;
    if (share < 0.6) out.push({ index: s.index, share });
  }
  return out;
}

/**
 * 문장 하나의 녹음. 문장마다 따로 읽혀 이어 붙인다 (12/11). 내레이션 전체를 한 번에 읽혀 글자 시각으로
 * 문장 사이를 자르던 때는, Eleven v4가 준 글자 시각이 실제 소리와 맞지 않아 말 도중이 잘렸다.
 * 따로 읽히면 문장 사이를 자를 일이 없어 쉼을 정확한 길이로 넣는다. 문장마다 억양이 끊기지 않게
 * 바로 앞 문장들의 요청 ID를 넘긴다(ElevenLabs request stitching, 최대 3개·두 시간 안).
 * 읽는 글자 수는 한 번에 읽힐 때와 같아 크레딧도 같다.
 */
/**
 * 문장마다 따로 읽힐 때 넘기는 맥락 — 한국어 v4만 (12/11).
 * 문장 하나씩 읽히자 문장마다 첫머리에 힘이 들어가고 끝을 이야기가 끝나는 억양으로 맺어 한국어가 들떠 들렸다.
 * 바로 다음 문장(next_text)을 넘기면 이어지는 말로 읽고, language_code는 한국어 억양으로 고정한다.
 * 영어도 같은 날부터 같은 방식(language_code=en + 다음 문장)으로 읽힌다 — 같은 까닭으로 들뜰 수 있는데 한국어만
 * 귀로 확인할 수 있어서, 영어는 들어서 판단하지 않고 한국어와 같게 맞춘다. v2는 language_code를 받지 않는다.
 */
function sentenceContext(lang: "ko" | "en", model: Model, nextText?: string): { languageCode?: string; nextText?: string } {
  if (model.id !== MODEL_V4) return {};
  return { languageCode: lang, ...(nextText ? { nextText } : {}) };
}

export type Clip = { audio: Buffer; alignment: Alignment; requestId: string | null; cached: boolean };

async function sentenceClip(
  script: ShortsScript,
  lang: "ko" | "en",
  spoken: string,
  model: Model,
  previousRequestIds: string[],
  nextText?: string,
): Promise<Clip> {
  const context = sentenceContext(lang, model, nextText);
  const key = createHash("sha256")
    .update(
      JSON.stringify({
        unit: "sentence",
        spoken,
        voice: process.env.ELEVENLABS_VOICE_ID,
        model: model.id,
        settings: model.settings,
        // 맥락을 넣기 전 녹음과 열쇠가 같으면 예전 녹음을 받아 쓰므로, 맥락이 있을 때만 열쇠에 넣는다
        ...(context.languageCode || context.nextText ? { context } : {}),
      }),
    )
    .digest("hex")
    .slice(0, 16);
  const base = `shorts/${script.repo}/${script.date}.${lang}.sentence.${key}`;
  const [audio, align] = await Promise.all([blobGet(`${base}.mp3`), blobGet(`${base}.json`)]);
  if (audio && align) {
    try {
      return { audio, alignment: JSON.parse(align.toString("utf8")) as Alignment, requestId: null, cached: true };
    } catch {
      // 깨졌으면 새로 녹음한다
    }
  }
  const fresh = await tts(spoken, model, previousRequestIds, context);
  await Promise.all([blobPut(`${base}.mp3`, fresh.audio), blobPut(`${base}.json`, JSON.stringify(fresh.alignment))]);
  return { ...fresh, cached: false };
}

/** 모든 문장을 같은 모델로 읽힌다 — 문장마다 모델이 섞이면 목소리가 달라지므로, 한 문장이라도 실패하면 다음 모델로 처음부터 */
async function sentenceClips(script: ShortsScript, lang: "ko" | "en", spoken: string[]): Promise<Clip[]> {
  let lastErr: unknown;
  const models = modelsFor(lang);
  for (const [i, model] of models.entries()) {
    try {
      const clips: Clip[] = [];
      const ids: string[] = [];
      for (const [k, text] of spoken.entries()) {
        const clip = await sentenceClip(script, lang, text, model, ids.slice(-3), spoken[k + 1]);
        if (clip.requestId) ids.push(clip.requestId);
        clips.push(clip);
      }
      const made = clips.filter((c) => !c.cached).length;
      console.log(`[audio] ${lang} 목소리 모델 ${model.id} — 문장 ${clips.length}개 중 새로 읽힌 것 ${made}개`);
      return clips;
    } catch (err) {
      lastErr = err;
      const next = models[i + 1];
      if (!next) break;
      console.warn(`[audio] ${lang} ${model.id}로 목소리를 못 만들었습니다 (${String((err as Error).message).slice(0, 160)}) — ${next.id}로 다시 만듭니다`);
    }
  }
  throw lastErr;
}

/** 소리 파일의 길이(초) */
function durationOf(file: string): number {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString().trim();
  return Number(out) || 0;
}

/**
 * 문장 녹음들을 쉼과 함께 이어 붙인다. 각 녹음은 마지막 글자 뒤를 잘라 낸 뒤(trimTail과 같은 이유) 무손실로
 * 풀어 두고, 문장 사이에 holdGaps가 정한 무음을 넣어 한 번만 mp3로 묶는다.
 */
export function joinClips(
  script: ShortsScript,
  lang: "ko" | "en",
  sentences: string[],
  clips: Clip[],
  mp3: string,
): ShortsTiming {
  const tmpDir = fs.mkdtempSync(path.join(path.dirname(mp3), `.${lang}-clips-`));
  try {
    const wavs: string[] = [];
    const parts: TimedSentence[] = [];
    let offset = 0;
    clips.forEach((clip, i) => {
      const src = path.join(tmpDir, `${i}.mp3`);
      const wav = path.join(tmpDir, `${i}.wav`);
      fs.writeFileSync(src, clip.audio);
      const last = lastLetterEnd(clip.alignment);
      const af = last && last > 0 ? ["-af", `atrim=end=${(last + 0.12).toFixed(3)},afade=t=out:st=${(last + 0.04).toFixed(3)}:d=0.08`] : [];
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, ...af, "-ac", "1", "-ar", "44100", wav]);
      const t = toTiming([sentences[i]], [i], clip.alignment, lang);
      const len = durationOf(wav);
      for (const s of t.sentences) {
        parts.push({
          ...s,
          start: s.start + offset,
          end: Math.min(s.end, len) + offset,
          words: s.words.map((w) => ({ ...w, start: w.start + offset, end: Math.min(w.end, len) + offset })),
        });
      }
      wavs.push(wav);
      offset += len;
    });
    let timing: ShortsTiming = { lang, duration: offset, sentences: parts };
    // 문장 사이 쉼과 그림을 읽을 틈 (shorts-types의 holdGaps). 자르는 자리가 문장 녹음의 경계라 말을 자를 일이 없다
    const gaps = holdGaps(script.lines, timing);
    const inputs = wavs.flatMap((w) => ["-i", w]);
    const chain = wavs
      .map((_, i) => `[${i}:a]${gaps[i] > 0.005 ? `apad=pad_dur=${gaps[i].toFixed(3)}` : "anull"}[s${i}]`)
      .join(";");
    const filter = `${chain};${wavs.map((_, i) => `[s${i}]`).join("")}concat=n=${wavs.length}:v=0:a=1[out]`;
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, "-map", "[out]", "-c:a", "libmp3lame", "-q:a", "2", mp3]);
    timing = shiftTiming(timing, gaps);
    const added = gaps.filter((g) => g > 0.05);
    console.log(`${lang} 문장 사이 쉼·그림을 읽을 틈 ${added.reduce((a, b) => a + b, 0).toFixed(1)}초 (${added.length}곳)`);
    return timing;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * 문장을 따로 읽힐 때 끝에 마침표가 없으면 붙인다 (자막·글은 그대로). 대본이 "~거든요", "~했고요"처럼
 * 마침표 없이 끝난 문장을 내면, 목소리가 문장이 끝나지 않은 것으로 듣고 끝 음절을 길게 끌었다
 * (portfolio-tmp 12/10 한국어판 — 11문장 중 9문장이 마침표 없이 끝났다).
 */
export function endStop(text: string): string {
  const t = text.trimEnd();
  return /[.?!…。]["'”’)\]]*$/.test(t) ? t : `${t}.`;
}

async function generateNarration(
  script: ShortsScript,
  lang: "ko" | "en",
): Promise<void> {
  const sentences = script.lines.map((l) => l[lang]);
  const lineIndexes = script.lines.map((_, i) => i);
  // 발음 교정본으로 녹음하고, 자막(timing.words)은 표시용 원문을 유지한다
  const spokenEach = sentences.map((s) => speakable(s, lang));
  const mp3 = path.join(process.cwd(), narrationPath(script.repo, script.date, lang));
  fs.mkdirSync(path.dirname(mp3), { recursive: true });

  // 내레이션 전체를 한 번에 읽힌다 (12/21) — ElevenLabs 앱에서 만들 때와 같은 방식이다.
  // 12/11–12/20에는 문장마다 따로 읽혀 이어 붙였는데, 문장마다 첫머리에 힘이 들어가고 끝을 끌어
  // 목소리가 들떠 들렸다. 앞뒤 문장·언어를 덧붙여도 고르게 되지 않았다. 쉼은 글자 시각 근처에서
  // 소리가 실제로 멎은 자리를 찾아 넣고, 그런 자리가 없으면 넣지 않는다(말 도중을 자르지 않는다).
  // 12/11 전에 한 번에 읽혀 저장해 둔 녹음이 있으면 그것을 먼저 쓴다.
  const take =
    (await savedWholeTake(script, lang, spokenEach.join(SENTENCE_GAP))) ??
    (await cachedTts(script, lang, spokenEach.map(endStop).join(SENTENCE_GAP)));
  const timing = wholeTakeTiming(script, lang, sentences, lineIndexes, take, mp3);
  fs.writeFileSync(
    path.join(process.cwd(), timingJsonPath(script.repo, script.date, lang)),
    JSON.stringify(timing, null, 2) + "\n",
  );
  console.log(
    `${lang} 내레이션 ${timing.duration.toFixed(1)}초, 문장 ${timing.sentences.length}개`,
  );
}

/** 예전 방식 — 한 번에 읽힌 녹음을 글자 시각 근처의 조용한 자리에서 잘라 쉼을 넣는다 */
function wholeTakeTiming(
  script: ShortsScript,
  lang: "ko" | "en",
  sentences: string[],
  lineIndexes: number[],
  take: Take,
  mp3: string,
): ShortsTiming {
  let timing = toTiming(sentences, lineIndexes, take.alignment, lang);
  const choppy = choppySentences(timing);
  if (choppy.length > 0) {
    console.warn(`[audio] ${lang} 글자 시각으로 보면 낱말 사이가 벌어진 문장 ${choppy.length}개 — 다시 녹음하지 않습니다`);
  }
  fs.writeFileSync(mp3, take.audio);
  trimTail(mp3, lastLetterEnd(take.alignment) ?? timing.duration);
  const want = holdGaps(script.lines, timing);
  if (want.some((g) => g > 0.05)) {
    // 실제로 넣은 무음만큼만 뒤 문장을 민다 — 말이 멎은 곳을 못 찾은 자리는 넣지 않는다
    const gaps = padNarration(mp3, timing, want);
    timing = shiftTiming(timing, gaps);
    const skipped = want.filter((g, i) => g > 0.05 && !(gaps[i] > 0.05)).length;
    console.log(
      `${lang} 그림을 읽을 틈 ${gaps.reduce((a, b) => a + b, 0).toFixed(1)}초 (${gaps.filter((g) => g > 0.05).length}곳)` +
        (skipped ? ` — 말이 멎은 곳을 못 찾아 넣지 않은 자리 ${skipped}곳` : ""),
    );
  }
  return timing;
}

export function musicPath(template: string): string {
  return path.join(process.cwd(), "video", "assets", "music", `${template}.mp3`);
}

/**
 * 대본이 고른 무드 트랙 → 템플릿 트랙 → 아무 고정 트랙 순으로 고른다.
 * 무드 트랙 5종(ship-it/upbeat/tense/calm/playful)은 미리 만들어 커밋해
 * 둔다 (상황에 맞는 톤). 이 폴백 사슬 덕에 음악 API(크레딧)
 * 의존 없이 파이프라인이 항상 돈다 (run #11: fail.mp3가 없어 API 폴백을
 * 탔다가 크레딧 부족 401로 전체가 죽었다).
 */
export function resolveMusic(s: { music?: string; template: string }): string | null {
  for (const name of [s.music, s.template]) {
    if (name && fs.existsSync(musicPath(name))) return musicPath(name);
  }
  const dir = path.dirname(musicPath(s.template));
  if (!fs.existsSync(dir)) return null;
  const any = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".mp3"))
    .sort(); // 결정론적 선택
  return any.length > 0 ? path.join(dir, any[0]) : null;
}

/** 고정 트랙(무드 → 템플릿 → 아무거나) 우선, 정말 하나도 없을 때만 API 생성 */
export async function ensureMusic(s: { music?: string; template: string }): Promise<string> {
  const resolved = resolveMusic(s);
  if (resolved) {
    console.log(`음악: ${path.basename(resolved)}`);
    return resolved;
  }
  const file = musicPath(s.template);

  // ElevenLabs Music API 폴백 — 기본 경로는 레포에 커밋된 고정 트랙이다.
  // model_id는 명시하지 않는다: REST API의 모델명이 문서와 달라 422를 냈다
  // ("Invalid model id: eleven_music_v2"). 기본 모델에 맡긴다.
  const res = await fetch(`${API}/music?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
    body: JSON.stringify({
      prompt: MUSIC_PROMPT,
      music_length_ms: 45000,
      force_instrumental: true,
    }),
  });
  if (!res.ok) {
    throw new Error(
      `음악 생성 실패 ${res.status}: ${await res.text()}\n` +
        `→ 대안: ${file} 위치에 45초 인스트루멘탈 mp3를 직접 넣으면 그걸 사용합니다.`,
    );
  }
  const audio = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, audio);
  console.log(`음악 생성·캐시: ${file}`);
  return file;
}

export async function generateAudio(
  repo: string,
  date: string,
  langs: ("ko" | "en")[] = ["ko", "en"],
): Promise<void> {
  const script: ShortsScript = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), shortsJsonPath(repo, date)), "utf8"),
  );
  for (const lang of langs) {
    await generateNarration(script, lang);
  }
  await ensureMusic(script);
}

if (process.argv[1]?.endsWith("audio.ts")) {
  const [repo, date, langArg] = process.argv.slice(2);
  if (!repo || !date) {
    console.error("사용: npx tsx scripts/audio.ts <repo> <date> [ko|en|both]");
    process.exit(1);
  }
  const langs: ("ko" | "en")[] =
    langArg === "ko" ? ["ko"] : langArg === "en" ? ["en"] : ["ko", "en"];
  generateAudio(repo, date, langs).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
