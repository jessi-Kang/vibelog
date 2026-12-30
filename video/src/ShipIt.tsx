/**
 * ShipIt — 1080×1920, 30fps. 장면: 훅 카드 → 폰 프레임(데모) → 삽질 카드 → 폰 → 엔드카드.
 * 장면 경계는 timing.json의 문장 시작 시각에서 온다 — 자막·음성·장면이 한 시계를 쓴다.
 */
import React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  coldOpenKind,
  sameDiagram,
  templateBadge,
  type DiagramSpec,
  type MotifName,
  type ShortsScript,
  type ShortsTiming,
  type TimedSentence,
} from "../../scripts/shorts-types";
import { Captions } from "./Captions";
import type { ProjectIcon } from "../../lib/project-icon";
import { DiagramScene } from "./Diagram";
import { MotifScene } from "./Motif";
import { IconScene } from "./IconScene";
import { StageScene, type StageBlock } from "./Stage";
import { BoardScene, type BoardEvent } from "./Board";
import { Enter, enterEffects } from "./Enter";
import { TapPhone } from "./TapPhone";
import { CaptureTrack, type CaptureShot } from "./Capture";
import {
  ArtCard,
  Background,
  ColdOpen,
  EndCard,
  FailCard,
  HookCard,
  PhoneFrame,
  StatPunch,
} from "./Scenes";
import {
  COLD_OPEN_SEC,
  FONT_MONO,
  getTheme,
  NARRATION_DELAY,
  SCENE_FADE,
  totalSeconds,
} from "./theme";

// Remotion Composition의 props 제약(Record<string, unknown>)을 만족시키기 위해 type으로 선언
export type ShipItProps = {
  script: ShortsScript;
  timing: ShortsTiming;
  lang: "ko" | "en";
  /** video/public/ 밑의 파일명 (예: "demo.webm"). 없으면 플레이스홀더 */
  videoFile: string | null;
  /** 소스 영상에서 로딩 화면을 건너뛰고 재생을 시작할 지점(초) */
  videoStartSec?: number;
  /** +알파 그래픽 — {scene: public/ 밑 파일명} (art.ts 산출물, 없으면 미사용) */
  artFiles?: Record<string, string> | null;
  /** 훅 헤드라인 단어 움직임 — 검수·시안용. 없으면 기본(HookCard) */
  hookMotion?: "rise" | "fade" | "still";
  /** 판 움직임 — 검수·시안용 (Board.tsx) */
  boardMotion?: "camera" | "expand";
  /** 레포가 고른 테마 이름 (vibelog.json "theme") — 없으면 terminal */
  theme?: string | null;
  /** 문장마다 보여 줄 캡처 — 있으면 훅과 끝 카드 말고는 캡처가 화면을 맡는다 (Capture.tsx) */
  captures?: CaptureShot[] | null;
  /** 화면별 녹화 구간 (readyAt 기준 초) — 문장의 screen과 매칭. 없으면 시간순 */
  segments?:
    | {
        path: string;
        find?: string;
        start: number;
        end: number;
        /** 가리킨 요소의 세로 위치(0~1) — band 크롭이 이걸 기준으로 잡는다 */
        focusY?: number;
        /** 그림 한 장짜리 화면의 가로세로비 — 폰이 아니라 카드로 보여 준다 */
        aspect?: number;
        /** 이 정류장에서 링크를 눌렀다 — 누른 자리·시각 (scripts/record.ts) */
        tap?: { x: number; y: number; at: number; after: number; to: string };
        /** 녹화기가 확인했다 — missed면 이 화면을 쓰지 않는다 (scripts/record.ts) */
        checked?: boolean;
        missed?: string;
      }[]
    | null;
};

type Kind =
  | "cold"
  | "hook"
  | "phone"
  | "fail"
  | "end"
  | "art"
  | "diagram"
  | "plain"
  | "board"
  | "stage";

interface Seg {
  kind: Kind;
  from: number;
  to: number;
  /** phone 장면: 소스 영상에서 몇 초 지점부터 재생할지 */
  sourceOffset: number;
  /** 이 블록이 보여줄 화면 경로 (대본 line.screen) — 구간 매칭용 */
  screen?: string;
  /** 그 화면에서 가리킨 글자 (대본 line.find) — 정류장 매칭용 */
  find?: string;
  /** 이 블록의 연출 — 대본이 문장에서 고른 것 (없으면 find 유무로 유추) */
  shot?: "whole" | "focus" | "compare";
  /** 가리킨 요소가 녹화 화면에서 세로로 어디였는지 (0~1). band 크롭은
   *  가운데 띠만 보이므로 이 지점을 크롭의 기준으로 잡는다 — 안 그러면
   *  제대로 표시한 요소가 영상에서 잘린다 */
  focusY?: number;
  /** 그림 한 장짜리 화면(링크 미리보기 카드 등)의 가로세로비. 있으면 폰 프레임이
   *  아니라 그 비율의 카드로 보여 준다 — 가로로 긴 그림을 세로 폰에 cover로
   *  넣으면 억지로 늘어나고 잘린다 */
  aspect?: number;
  /** duo 샷의 보조 폰이 틀 다른 화면의 시작 시각 — 주 화면과 같은
   *  화면이 좌우에 반복되지 않게. 녹화가 한 화면뿐이면 없음 */
  duoAltOffset?: number;
  /** 이 블록의 문장이 누를 링크 글자 (대본 tap) — 정류장 매칭용 */
  tap?: string;
  /** 녹화에서 실제로 누른 자리·시각 — 있으면 TapPhone이 누르기 장면으로 그린다 */
  tapped?: { x: number; y: number; at: number; after: number };
  /** diagram 장면이 그릴 그림 — 대본이 고른 종류와 라벨 */
  diagram?: DiagramSpec;
  /** plain 장면이 그릴 라벨 없는 아이콘 — 대본이 고른 이름 */
  motif?: MotifName;
  /** plain 장면이 그릴 대상 아이콘 (Tabler) — 모티프보다 먼저 */
  icon?: ProjectIcon;
  /** art 장면이 보여 줄 생성 그림 파일 (public/ 안) */
  art?: string;
  /** board 장면 — 이 블록 동안 문장마다 밝히는 칸 (화면 시각) */
  steps?: BoardEvent[];
  /** stage 장면 — 이 블록에 든 문장 번호 (이어진 무대 문장은 한 블록이 되어 부품이 이어진다) */
  stageLines?: number[];
}

/** 무대 블록 — 문장 번호와 끝나는 오디오 시각 */
function stageBlockOf(seg: Seg, offset: number): StageBlock {
  return { lines: seg.stageLines ?? [], end: seg.to - offset };
}

/** 이 문장이 가리킨 글자 (en은 findEn 우선) */
/** 문장이 누를 링크 글자 — 화면을 고른 문장만 (녹화기와 같은 조건) */
function tapOf(
  line: { screen?: string; tap?: string; tapEn?: string } | undefined,
  lang: "ko" | "en",
): string | undefined {
  if (!line?.screen) return undefined;
  return (lang === "en" ? line.tapEn || line.tap : line.tap) || undefined;
}

/** 누르기 정류장의 구간 열쇠 — 같은 화면의 누르지 않는 정류장과 갈린다 */
export function tapKey(path: string, find?: string): string {
  return `${path}\u0000${find ?? ""}\u0000tap`;
}

function findOf(
  line: { find?: string; findEn?: string } | undefined,
  lang: "ko" | "en",
): string | undefined {
  if (!line) return undefined;
  return (lang === "en" ? line.findEn || line.find : line.find) || undefined;
}

/**
 * hasScreen은 "이 문장이 볼 것을 골랐는가"다 — **screen과 find 둘 중 하나면
 * 참이다.** 경로(screen)는 힌트일 뿐이고 녹화기는 find만으로도 사이트를 돌며
 * 그 화면을 찾아낸다(scripts/record.ts). screen만 봤을 때는, find만 있는
 * 문장이 카드로 떨어져 정작 찾아 놓은 화면을 버렸다.
 */
function kindOf(
  scene: string,
  hasArt: boolean,
  hasScreen = false,
  hasMotif = false,
): Kind {
  if (scene === "hook") return "hook";
  // 삽질 문장도 화면을 지정했으면 폰을 보여준다. 카드·다이어그램만 띄우던
  // 탓에 도장 이야기를 하는데 도장 화면이 한 번도 안 나오는 편이
  // 구조적으로 보장돼 있었다. 화면을 안 고른 삽질
  // 문장은 그대로 카드다 — 원인 설명은 카드가 낫다.
  if (scene === "fail") return hasScreen ? "phone" : "fail";
  if (scene === "end") return "end";
  // 하나를 크게 보여 줘야 하는 문장은 생성 그림 — 화면을 고르지 않았고 그 문장의 그림이 있을 때만.
  // 예전엔 "다음 할 것"에만 썼다. 이제 문장마다 (10/11)
  if (hasArt && !hasScreen) return "art";
  // 그래픽이 보류인 동안 next가 폰으로 떨어져, 아무 화면이나 붙어 돌았다.
  // 대본이 화면을 고르지
  // 않았으면 화면을 쓰지 않는다.
  //
  // 모티프가 붙었고 화면을 안 골랐으면 모티프를 그린다 — next만이 아니다.
  // next에만 걸어 두면 build·demo 문장에 붙은 모티프가 그려지지 않고,
  // 화면도 안 고른 그 문장에 아무 녹화나 붙어 돌게 된다 (plain으로 안 가니
  // phone으로 떨어진다). hook·end·fail은 제 카드가 있어 여기 오지 않는다.
  if (!hasScreen && hasMotif) return "plain";
  // plain은 **마지막 수단**이다 — 자막만 뜬 빈 화면이 된다.
  // 채울 것은 내용에서 나와야 하므로(콜드오픈 모양을 그대로 재사용하는 것은
  // 짜맞추기다) 대본이 그런 문장에 diagram이나 motif를 붙이게 한다 — 그럼 이
  // 분기까지 오지 않는다. 그래도 비면 배경과 자막만 (엉뚱한 화면보다는 낫다).
  if (scene === "next" && !hasScreen) return "plain";
  return "phone";
}

/** 이 문장의 stat 카운터가 시작되는 오디오 시각 (없으면 null) */
function statStartOf(
  script: ShortsScript,
  s: TimedSentence,
  lang: "ko" | "en",
): number | null {
  const line = script.lines[s.index];
  if (!line?.stat) return null;
  const stat = (lang === "en" ? (line.statEn ?? line.stat) : line.stat)!;
  // 콤마 표기 대응 — "2,889곳"에서 \d+는 "2"만 잡아 앵커가 흔들린다
  const digits = stat.replace(/,/g, "").match(/\d+/)?.[0];
  const w = digits
    ? s.words.find((x) => x.text.replace(/,/g, "").includes(digits))
    : undefined;
  return w?.start ?? s.start;
}

/** 카운터 인서트 길이 + 숨 고르기 — 엔드카드는 이게 끝난 뒤 들어온다 */
const STAT_PUNCH_SEC = 1.5;
const STAT_BREATH_SEC = 0.2;

export function buildSegments(
  script: ShortsScript,
  timing: ShortsTiming,
  total: number,
  artFor: (lineIndex: number) => string | undefined,
  offset: number,
  coldOpen: number,
  lang: "ko" | "en",
  segMap?: Map<
    string,
    {
      start: number;
      end: number;
      focusY?: number;
      aspect?: number;
      tap?: { x: number; y: number; at: number; after: number; to: string };
      checked?: boolean;
      missed?: string;
    }
  >,
  /** 커밋 장면 그림 (public/ 밑 파일명) — git 아이콘 하나만 뜨던 장면을 대신한다 */
  commitArt?: string,
): Seg[] {
  const raw: {
    kind: Kind;
    from: number;
    screen?: string;
    find?: string;
    shot?: "whole" | "focus" | "compare";
    tap?: string;
    diagram?: DiagramSpec;
    motif?: MotifName;
    icon?: ProjectIcon;
    art?: string;
    steps?: BoardEvent[];
    stageLines?: number[];
  }[] = [];
  // **녹화기가 확인한 정류장만 쓴다** (12/21). 녹화가 정류장마다 checked를 적기 시작한 뒤의 편은, 글자를 못
  // 찾았거나 여러 곳에 있었거나 화면 끝의 링크 글자를 잡은 정류장(missed)을 쓰지 않고 그 문장의 판·그림을
  // 띄운다. 짝이 없는 블록에 아무 녹화나 붙이던 것도 그만둔다 — 문장과 관계없는 화면이 나갔다(12/10 apart).
  // 그 전 녹화는 표시가 없어 예전대로 그린다
  const strict = !!segMap && [...segMap.values()].some((m) => m.checked);
  const matchOf = (line: ShortsScript["lines"][number] | undefined) => {
    if (!segMap) return undefined;
    const scr = line?.screen;
    const f = findOf(line, lang);
    const tp = tapOf(line, lang);
    if (scr) {
      return (
        (tp ? segMap.get(tapKey(scr, f)) : undefined) ??
        (f ? segMap.get(`${scr}\u0000${f}`) : undefined) ??
        segMap.get(scr)
      );
    }
    if (f) for (const [k, m] of segMap) if (k.split("\u0000")[1] === f) return m;
    return undefined;
  };
  const steps = script.board?.steps.length ?? 0;
  // 커밋 콜드오픈 — 내레이션 전 무음 구간을 터미널 장면이 채운다
  if (coldOpen > 0) raw.push({ kind: "cold", from: 0 });
  /** 마지막 그림 블록이 그린 그림 묘사 — 같은 묘사를 이어 고른 문장은 그 블록을 잇는다 */
  let prevArtDesc: string | undefined;
  for (const s of timing.sentences) {
    const line = script.lines[s.index];
    const art = line?.diagram ? undefined : artFor(s.index);
    // 다른 종류의 장면이 끼면 같은 그림이라도 새로 들어온다
    if (raw[raw.length - 1]?.kind !== "art") prevArtDesc = undefined;
    const wantsScreen = !!(line?.screen || findOf(line, lang));
    const usable = wantsScreen && (!strict || !!(matchOf(line) && !matchOf(line)!.missed));
    let kind = kindOf(line?.scene ?? "build", !!art, usable, !!(line?.motif || line?.icon));
    // 판 칸이 있는 문장은 그림·아이콘·모티프·못 찾은 화면 대신 판을 띄운다 — 다이어그램과 찾은 화면이 앞선다
    const step = line?.step != null && line.step >= 0 && line.step < steps ? line.step : undefined;
    if (step != null && !line?.diagram && !usable && (kind === "phone" || kind === "art" || kind === "plain"))
      kind = "board";
    if (strict && kind === "phone" && !usable) kind = "plain";
    // 쓰지 않을 화면은 블록에 싣지 않는다
    const lineScreen = usable ? line?.screen : undefined;
    const lineFind = usable ? findOf(line, lang) : undefined;
    const lineTap = usable ? tapOf(line, lang) : undefined;
    let from = s.start + offset;
    // end 문장에 stat이 있으면 카운터가 먼저 박히고, 엔드카드는 그 뒤에
    // 들어온다 — 겹치면 마무리 화면이 어색하다
    if (kind === "end") {
      const statAt = statStartOf(script, s, lang);
      if (statAt != null) {
        from = Math.max(
          from,
          statAt + offset + STAT_PUNCH_SEC + STAT_BREATH_SEC,
        );
      }
    }
    // 다이어그램이 붙은 문장은 화면 녹화 대신 그림이 뜬다 — 원리를 말하는
    // 문장이라 녹화로는 보여줄 게 없다. 그림은 문장마다 달라서
    // 앞 블록과 합치지 않고 항상 제 블록을 갖는다. 다만 바로 앞 문장과 같은
    // 그림이면 새 블록을 만들지 않는다 — 같은 그림이 처음부터 다시 그려져
    // 똑같은 다이어그램이 두 번 나온 것처럼 보였다 (10/16 vibelog 편)
    const dia = line?.diagram;
    const prevRaw = raw[raw.length - 1];
    // 무대(움직임 연출)가 있는 문장은 녹화·다이어그램·그림보다 무대를 그린다 — 훅·삽질 카드·끝 카드는 제 장면 그대로.
    // 이어진 무대 문장은 한 블록이 되어 같은 부품이 다시 들어오지 않고 이어진다
    const stageLine = !!line?.stage?.items?.length && kind !== "hook" && kind !== "end";
    if (stageLine && prevRaw?.kind === "stage") {
      prevRaw.stageLines!.push(s.index);
    } else if (stageLine) {
      raw.push({ kind: "stage", from: raw.length === 0 ? 0 : from, stageLines: [s.index] });
    } else if (dia && prevRaw?.kind === "diagram" && sameDiagram(prevRaw.diagram, dia)) {
      // 앞 블록이 이 문장 끝까지 이어진다
    } else if (dia) {
      raw.push({
        kind: "diagram",
        from: raw.length === 0 ? 0 : from,
        diagram: dia,
      });
    } else if (kind === "board") {
      // 판은 이어진 문장들이 한 블록을 쓴다 — 문장마다 다시 들어오지 않고 칸만 밝힌다
      if (prevRaw?.kind === "board") prevRaw.steps!.push({ at: from, step: step! });
      else raw.push({ kind: "board", from: raw.length === 0 ? 0 : from, steps: [{ at: from, step: step! }] });
    } else if (kind === "art" && art && prevRaw?.kind === "art" && !!line?.art && prevArtDesc === line.art) {
      // 바로 앞 문장과 같은 그림이면 앞 블록을 이어 둔다 — 같은 그림이 다시 들어오며 두 번 나온 것처럼
      // 보였다 (apart 12/10 편, 한 문장을 둘로 나누자 두 문장이 같은 그림을 이어받았다)
    } else if (kind === "art" && art) {
      // 그림도 문장마다 제 블록을 가진다 — 앞 블록에 합치면 그림이 버려진다
      raw.push({ kind: "art", from: raw.length === 0 ? 0 : from, art });
      prevArtDesc = line?.art;
    } else if (kind === "plain" && (line?.icon || line?.motif)) {
      // 아이콘·모티프가 붙은 문장도 제 그림을 가진다 — 앞 블록에 합치면 그림이 버려진다.
      // 둘 다 있으면 아이콘이 이긴다 (대상이 분명한 문장이다). 다만 바로 앞 장면도 아이콘이었으면
      // 모티프를 쓴다 — 가운데 판 위 아이콘 하나가 서너 번 이어져 같은 화면이 반복됐다
      // (10/11 vibelog 편)
      const prev = raw[raw.length - 1];
      const useMotif = !!line.motif && (!line.icon || (prev?.kind === "plain" && !!prev.icon));
      // 바로 앞 장면이 같은 모티프이거나, 앞도 이 문장도 아이콘이면 새 장면을 만들지 않고 앞 장면을 잇는다
      // — 가운데 판 위 아이콘·모티프가 다시 들어오며 같은 그림이 두 번 나온 것처럼 보였다
      // (apart 12/10 fanin 두 번, vibelog·portfolio 12/11 아이콘 두 번 연속)
      const continuesPrev =
        prev?.kind === "plain" && (useMotif ? prev.motif === line.motif : !!prev.icon);
      // git 아이콘(git-commit 등)은 세로선과 동그라미뿐이라 판 위에 혼자 크게 뜨면 오류 표시처럼
      // 보였다 (10/17). 그 장면만 미리 만든 메모 그림으로 바꾼다 — 다이어그램 칸 안의 작은 아이콘은 그대로
      if (continuesPrev) {
        // 앞 블록이 이 문장 끝까지 이어진다
      } else if (!useMotif && commitArt && line.icon?.name.startsWith("tabler:git-")) {
        raw.push({ kind: "art", from: raw.length === 0 ? 0 : from, art: commitArt });
      } else {
        raw.push({
          kind: "plain",
          from: raw.length === 0 ? 0 : from,
          ...(useMotif ? { motif: line.motif } : { icon: line.icon }),
        });
      }
    } else if (raw.length === 0) {
      // 첫 장면은 0초부터
      raw.push({
        kind,
        from: 0,
        screen: lineScreen,
        find: lineFind,
        tap: lineTap,
      });
    } else if (
      raw[raw.length - 1].kind !== kind ||
      raw[raw.length - 1].diagram ||
      // 같은 장면이라도 **화면이 바뀌면 블록을 끊는다.** 합쳐 버리면 뒤
      // 문장이 고른 화면이 통째로 버려진다 — 9/12 vibelog 편에서 demo 두
      // 문장("첫 화면의 숫자" → /, "글 주소도 7자리" → /log)이 한 블록으로
      // 합쳐져 둘 다 홈만 돌았다. 대본이 문장마다 화면을 고르는 의미가 없어진다
      (kind === "phone" &&
        !!(lineScreen || lineFind) &&
        !!(raw[raw.length - 1].screen || raw[raw.length - 1].find) &&
        (lineScreen !== raw[raw.length - 1].screen ||
          lineFind !== raw[raw.length - 1].find)) ||
      // 링크를 누르는 문장은 제 블록에서 시작한다 — 앞 블록에 합치면 누르는 순간이 앞 문장에 걸린다.
      // 뒤 문장이 화면을 따로 고르지 않았으면 그대로 이어져 열린 화면을 더 보여 준다
      (kind === "phone" && !!lineTap)
    ) {
      raw.push({
        kind,
        from,
        screen: lineScreen,
        find: lineFind,
        shot: line?.shot,
        tap: lineTap,
      });
    } else if (
      !raw[raw.length - 1].screen &&
      !raw[raw.length - 1].find &&
      (lineScreen || lineFind)
    ) {
      // 화면 지정이 없던 블록은 뒤 문장의 지정을 받아 쓴다
      raw[raw.length - 1].screen = lineScreen;
      raw[raw.length - 1].find = lineFind;
      raw[raw.length - 1].shot = line?.shot;
      raw[raw.length - 1].tap = lineTap;
    }
  }
  if (raw.length === 0) raw.push({ kind: "end", from: 0 });
  if (raw[raw.length - 1].kind !== "end") {
    raw.push({ kind: "end", from: Math.max(0, total - 3) });
  }
  const segs: Seg[] = [];
  let phoneTime = 0;
  // 같은 화면을 여러 블록이 쓰면 구간 안에서 이어서 재생 — 같은 프레임 반복 방지
  const usedInScreen = new Map<string, number>();
  for (let i = 0; i < raw.length; i++) {
    const to = raw[i + 1]?.from ?? total;
    const seg: Seg = { ...raw[i], to, sourceOffset: phoneTime };
    if (seg.kind === "phone") {
      // 문장이 화면을 지정했고 녹화가 그 구간을 남겼으면 거기서 재생 —
      // 내레이션 내용과 화면이 맞는다. 아니면 기존 시간순 자르기.
      // 정류장 키(화면 + 가리킨 글자)로 먼저 찾고, 없으면 화면만으로
      let key = seg.screen
        ? seg.tap
          ? tapKey(seg.screen, seg.find)
          : seg.find
            ? `${seg.screen}\u0000${seg.find}`
            : seg.screen
        : undefined;
      let m = key ? segMap?.get(key) : undefined;
      // 누르기 정류장을 녹화가 못 남겼으면(링크를 못 찾았다) 같은 화면의 보통 정류장으로 — 누르지 않고 머문다
      if (!m && seg.tap && seg.screen) {
        key = seg.find ? `${seg.screen}\u0000${seg.find}` : seg.screen;
        m = segMap?.get(key);
      }
      // 경로 없이 find만 고른 문장 — 녹화기가 사이트를 돌며 찾아 놓은
      // 정류장이 있다. 가리킨 말이 같은 정류장을 키에서 찾아 쓴다
      if (!m && !seg.screen && seg.find && segMap?.size) {
        for (const [p, cand] of segMap) {
          if (p.split("\u0000")[1] === seg.find) {
            key = p;
            m = cand;
            break;
          }
        }
      }
      if (!m && seg.screen && segMap?.get(seg.screen)) {
        key = seg.screen;
        m = segMap.get(seg.screen);
      }
      if (!m && segMap?.size && !strict) {
        // 화면 미지정 블록: 아직 가장 덜 쓴 녹화 화면을 골라 앞 블록과
        // 같은 화면만 반복되는 것을 피한다
        for (const [p, cand] of segMap) {
          if (
            !m ||
            (usedInScreen.get(p) ?? 0) < (usedInScreen.get(key!) ?? 0)
          ) {
            key = p;
            m = cand;
          }
        }
      }
      if (m && key) {
        const used = usedInScreen.get(key) ?? 0;
        // 블록이 녹화 구간보다 길면 시작점을 당겨 구간 밖(다른 화면)으로
        // 넘어가지 않게 한다 — 반복 프레임보다 엉뚱한 화면이 더 나쁘다
        const blockLen = to - seg.from;
        const segLen = m.end - m.start;
        seg.sourceOffset =
          m.start + Math.min(used, Math.max(0, segLen - blockLen));
        usedInScreen.set(key, used + blockLen);
        // 그 정류장에서 가리킨 요소의 세로 위치 — 크롭이 이걸 기준으로 잡는다
        seg.focusY = m.focusY;
        seg.aspect = m.aspect;
        // 누르기 정류장은 구간 처음부터 튼다 — 누르기 전 화면이 구간 앞에만 있다
        if (m.tap && seg.tap) {
          seg.tapped = { x: m.tap.x, y: m.tap.y, at: m.tap.at, after: m.tap.after };
          seg.sourceOffset = m.start;
        }
      }
      // duo 샷의 보조 폰: 주 화면과 '다른' 화면의 구간 시작을 미리 골라 둔다
      // (내레이션 순서상 첫 번째 다른 화면 — 내용 관련 화면이 홈보다 먼저 잡힘)
      // 같은 페이지의 다른 위치는 duo 재료로 안 쓴다 — 두 폰이 거의 같아 보인다.
      // 경로 자체가 다른 정류장만 보조 폰에 올린다 (없으면 duo를 안 쓴다)
      if (segMap?.size) {
        const mainPath = (key ?? "").split("\u0000")[0];
        for (const [p, cand] of segMap) {
          if (p.split("\u0000")[0] !== mainPath) {
            seg.duoAltOffset = cand.start;
            break;
          }
        }
      }
      phoneTime += to - seg.from;
    }
    segs.push(seg);
  }
  return segs;
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** 그림 장면을 화면 가운데에서 위로 올리는 거리 (px). 자막 세 줄의 윗선(약 1520)과 헤더(150) 사이 가운데에 맞춘다 */
const STAGE_LIFT = 120;

export const ShipIt: React.FC<ShipItProps> = ({
  script,
  timing,
  lang,
  videoFile,
  videoStartSec = 0,
  artFiles = null,
  hookMotion,
  boardMotion,
  theme = null,
  segments = null,
  captures = null,
}) => {
  const th = getTheme(theme);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const cold = coldOpenKind(script); // 템플릿별 콜드오픈 문법 (없으면 null)
  const coldOpen = cold ? COLD_OPEN_SEC : 0;
  const offset = NARRATION_DELAY + coldOpen; // 화면 시간 = 오디오 시간 + offset
  const total = totalSeconds(timing.duration, coldOpen);
  const segMap = new Map(
    (segments ?? []).map((s) => [
      s.tap ? tapKey(s.path, s.find) : s.find ? `${s.path}\u0000${s.find}` : s.path,
      { start: s.start, end: s.end, focusY: s.focusY, aspect: s.aspect, tap: s.tap, checked: s.checked, missed: s.missed },
    ]),
  );
  const segs = buildSegments(
    script,
    timing,
    total,
    // 문장마다 그림 (art.ts가 line-<순번>으로 저장). 예전 대본의 next 그림은 "다음 할 것" 문장이 받는다
    (idx) =>
      artFiles?.[`line-${idx}`] ??
      (script.lines[idx]?.scene === "next" ? (artFiles?.next ?? undefined) : undefined),
    offset,
    coldOpen,
    lang,
    segMap,
    artFiles?.commit,
  );
  // 데모 샷 로테이션 — day + 장면 순번. 한 편 안에서도, 에피소드 사이에서도
  // 같은 데모 연출이 연속되지 않는다
  /**
   * 이 데모 블록을 어떻게 보여줄지. **내용이 정한다** — 대본이 문장마다 고른
   * shot을 그대로 쓴다 (focus/whole/compare).
   *
   * 전에는 (day + 장면 순번) % 3으로 폰/밴드/듀오를 돌렸다. 내용과 무관한
   * 로테이션이라 격자를 가리키는 문장에 전체 화면이 붙고, 녹화 화면이 하나뿐인
   * 편에 두 폰이 겹쳐 나왔다. 로테이션은 없앴다.
   *
   * 대본이 안 골랐으면 데이터로 유추한다 — 가리킨 것(find)이 있으면 그것을
   * 크게(focus), 없으면 화면 전체(whole).
   */
  const shotOf = (i: number): "phone" | "band" | "duo" | "card" => {
    const seg = segs[i];
    const want = seg?.shot ?? (seg?.find ? "focus" : "whole");
    // 비교하려면 다른 화면이 실제로 녹화돼 있어야 한다 — 없으면 크게 보여준다
    // **그림 한 장짜리 화면은 폰이 아니다.** 링크 미리보기 카드처럼 가로로 긴
    // 그림을 세로 폰 프레임에 cover로 넣으면 억지로 늘어나고 잘린다. 녹화가
    // 남긴 비율(aspect)이 있으면 그 비율의 카드로 보여 준다 — 대본이 고른
    // shot보다 이게 앞선다. 무엇을 보여줄지가 아니라 그것이 무엇이냐의 문제다.
    if (seg?.aspect != null) return "card";
    if (want === "compare") return seg?.duoAltOffset != null ? "duo" : "band";
    return want === "focus" ? "band" : "phone";
  };

  // 순차 페이드 — 나가는 장면은 경계 전에 다 사라지고, 들어오는 장면은
  // 경계부터 뜬다. 크로스페이드는 레이아웃이 다른 장면끼리 애매하게
  // 겹쳐 보였다.
  const fadeOutOf = (seg: Seg): number =>
    seg.to >= total
      ? 1
      : interpolate(t, [seg.to - SCENE_FADE, seg.to], [1, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
  const opacityOf = (seg: Seg): number => {
    const fadeIn =
      seg.from === 0
        ? 1
        : interpolate(t, [seg.from, seg.from + SCENE_FADE], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
    const fadeOut =
      seg.to >= total
        ? 1
        : interpolate(t, [seg.to - SCENE_FADE, seg.to], [1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });
    return fadeIn * fadeOut;
  };

  // 장면마다 들어오는 효과 — 편 번호와 순번으로 골라 같은 편은 늘 같다 (Enter.tsx)
  const effects = enterEffects(
    segs.map((g) => g.kind),
    script.day ?? 0,
  );

  // 캡처로 가는 편은 마지막 문장까지 화면을 보여 주고, 말이 끝난 뒤 끝 카드로 넘어간다
  const endAt = timing.duration + offset + 0.2;

  // 헤더 크기 — 42px로 키웠다가 예전 30px로 되돌렸다 (10/11 결정).
  // 데스크톱 카드에서 작게 보일 때의 뭉개짐은 작게 줄인 썸네일·영상 사본이 맡는다
  const EB = { fs: 30, ls: "0.08em" };

  return (
    <AbsoluteFill style={{ background: th.bg }}>
      <Background th={th} />

      {segs.map((seg, i) => {
        // 들어오는 효과는 장면 종류가 고른다 (Enter.tsx) — 나가는 쪽은 예전처럼 다 사라진 뒤 다음이 온다
        const effect = seg.from > 0 ? effects[i] : "none";
        const opacity = effect === "none" ? opacityOf(seg) : fadeOutOf(seg);
        if (opacity <= 0 || t < seg.from) return null;
        if (captures && seg.kind !== "cold" && seg.kind !== "hook") return null;
        return (
          <AbsoluteFill key={i} style={{ opacity, ...(captures && seg.kind === "hook" ? { top: -430 } : {}) }}>
            <Enter effect={effect} local={t - seg.from} fps={fps} th={th}>
            {seg.kind === "cold" && cold && (
              <ColdOpen
                variant={cold}
                // 영문 영상엔 번역된 커밋 메시지 (없으면 ko 폴백 — 구버전 대본)
                commits={
                  lang === "en" && script.commitsEn?.length
                    ? script.commitsEn
                    : script.commits
                }
                commitCount={script.commitCount ?? script.commits?.length ?? 0}
                day={script.day}
                before={
                  lang === "ko"
                    ? script.failCard?.before
                    : (script.failCard?.beforeEn ?? script.failCard?.before)
                }
                after={
                  lang === "ko"
                    ? script.failCard?.after
                    : (script.failCard?.afterEn ?? script.failCard?.after)
                }
                th={th}
              />
            )}
            {seg.kind === "hook" && (
              <HookCard
                script={script}
                lang={lang}
                timing={timing}
                th={th}
                offsetSec={offset}
                motion={hookMotion}
              />
            )}
            {seg.kind === "stage" && seg.stageLines && (
              <StageScene
                script={script}
                timing={timing}
                lang={lang}
                th={th}
                offset={offset}
                block={stageBlockOf(seg, offset)}
              />
            )}
            {/* 그림 장면(다이어그램·아이콘·모티프)은 화면 가운데(1020)보다 위에 둔다 —
                자막이 세 줄까지 올라오면 그림 아래 라벨에 붙어 보였고, 위쪽 헤더 아래는 비어
                그림이 아래로 쏠려 보였다 (12/11). 장면마다 박아 둔 좌표는 두고 통째로 올린다 */}
            <AbsoluteFill style={{ transform: `translateY(${-STAGE_LIFT}px)` }}>
            {seg.kind === "diagram" && seg.diagram && (
              <DiagramScene
                spec={seg.diagram}
                th={th}
                lang={lang}
                fromSec={seg.from}
              />
            )}
            {seg.kind === "board" && script.board && (
              <BoardScene
                board={script.board}
                events={segs.flatMap((g) => g.steps ?? [])}
                th={th}
                lang={lang}
                motion={boardMotion}
              />
            )}
            {seg.kind === "plain" && seg.icon && (
              <IconScene icon={seg.icon} th={th} fromSec={seg.from} />
            )}
            {seg.kind === "plain" && !seg.icon && seg.motif && (
              <MotifScene name={seg.motif} th={th} fromSec={seg.from} />
            )}
            </AbsoluteFill>
            {seg.kind === "art" && seg.art && (
              // 생성 그림은 올리지 않는다 — ArtCard가 이미 가운데보다 97px 위(923)에 두어서, 함께 올리면
              // 헤더 쪽으로 치우쳐 보였다 (12/11). 정지 그림이 2초를 못 버틴다 — 장면 내내 아주 천천히 다가온다 (remocn drift)
              <AbsoluteFill
                style={{
                  transform: `scale(${interpolate(t, [seg.from, seg.to], [1, 1.05], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  })})`,
                }}
              >
                <ArtCard file={seg.art} th={th} />
              </AbsoluteFill>
            )}
            {seg.kind === "phone" && seg.tapped && videoFile && (
              <TapPhone
                videoFile={videoFile}
                tap={{
                  x: seg.tapped.x,
                  y: seg.tapped.y,
                  at: seg.tapped.at,
                  beforeSec: videoStartSec + seg.sourceOffset,
                  afterSec: videoStartSec + seg.sourceOffset + seg.tapped.after,
                }}
                fromSec={seg.from}
                toSec={seg.to}
                fromFrame={Math.floor(seg.from * fps)}
                durationInFrames={Math.ceil((seg.to - seg.from + SCENE_FADE) * fps)}
                th={th}
              />
            )}
            {seg.kind === "phone" && !(seg.tapped && videoFile) && (
              <PhoneFrame
                videoFile={videoFile}
                sourceOffsetSec={videoStartSec + seg.sourceOffset}
                fromFrame={Math.floor(seg.from * fps)}
                durationInFrames={Math.ceil(
                  (seg.to - seg.from + SCENE_FADE) * fps,
                )}
                th={th}
                fromSec={seg.from}
                toSec={seg.to}
                segIndex={i}
                shot={shotOf(i)}
                // 붙잡은 것은 **한 곳을 이야기하는 문장**일 때만이다.
                // find가 있어도 화면 전체를 말하는 문장이면 녹화가 훑고
                // 있으므로, 프레임까지 멈추면 크롭이 엉뚱한 데서 굳는다
                held={!!seg.find && seg.shot !== "whole"}
                focusY={seg.focusY}
                aspect={seg.aspect}
                duoAltOffsetSec={
                  seg.duoAltOffset != null
                    ? videoStartSec + seg.duoAltOffset
                    : undefined
                }
              />
            )}
            {seg.kind === "fail" && (
              <FailCard
                script={script}
                lang={lang}
                sceneStartSec={seg.from}
                sceneEndSec={seg.to}
                th={th}
                split={script.template === "before-after"}
              />
            )}
            {seg.kind === "end" && (
              <EndCard script={script} th={th} sceneStartSec={seg.from} />
            )}
            </Enter>
          </AbsoluteFill>
        );
      })}

      {captures && (
        <>
          <CaptureTrack shots={captures} timing={timing} offset={offset} end={endAt} hookY={660} th={th} />
          {t >= endAt && <EndCard script={script} th={th} sceneStartSec={endAt} />}
        </>
      )}

      {/* eyebrow — VIBELOG · DAY NN / 템플릿 배지. 프로젝트 이름·아이콘으로 바꿨다가 되돌렸다:
          42px로 키우자 이름·DAY·배지가 한 줄에 빽빽했고 긴 이름은 잘렸다 (10/11) */}
      <div
        style={{
          position: "absolute",
          top: 88,
          left: 80,
          right: 80,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontFamily: FONT_MONO,
          fontSize: EB.fs,
          fontWeight: 700,
          letterSpacing: EB.ls,
          color: th.muted,
          textTransform: "uppercase",
        }}
      >
        <span>
          <span style={{ color: th.accent }}>vibelog</span> · day{" "}
          {String(script.day).padStart(2, "0")}
        </span>
        <span
          style={{
            border: `2px solid ${th.badgeFill ? th.accent : th.line}`,
            borderRadius: th.badgeRadius,
            padding: "10px 24px",
            color: th.badgeFill ? th.accentInk : th.ink,
            background: th.badgeFill ? th.accent : "transparent",
            fontWeight: 700,
          }}
        >
          {templateBadge(script.template)}
        </span>
      </div>

      {/* 숫자 모먼트 — 내레이션이 stat을 말하는 순간의 카운터 인서트.
          hook 장면에는 안 띄운다(헤드라인과 겹침). end 문장의 stat은
          카운터가 먼저 나오고 엔드카드가 그 뒤에 들어온다 (buildSegments).
          **그림이 붙은 문장에는 안 띄운다** — 다이어그램이든 모티프든 화면
          가운데를 쓰고 있어 카운터가 그 위에 겹쳐 찍힌다. 집합 다이어그램은
          겹친 값을 제 안에 크게 적기까지 해서 숫자가 두 번 나왔다 ("7"과 "개"가
          겹쳐 에러처럼 보임). 숫자는 그림이 말하게 둔다.

          모티프를 넣으면서 이 조건에 diagram만 두고 motif를 빠뜨렸다. 9/13
          첫 실전 회차에서 바로 드러났다 — vibelog 편의 stack 막대 한가운데에
          "1개"가, apart 편의 gate 위에 "3,151건"이 얹혔다. 같은 자리를 쓰는
          장면이 하나 늘었으면 이 목록도 같이 늘어야 한다. 12/27 무대를 더했다 —
          숫자를 세는 카드 위에 "12개"가 겹쳐 나왔다. */}
      {script.lines.map((l, i) => {
        if (!l.stat || l.scene === "hook" || l.stage || l.diagram || l.motif || l.icon) return null;
        const sent = timing.sentences.find((x) => x.index === i);
        if (!sent) return null;
        const statAt = statStartOf(script, sent, lang);
        if (statAt == null) return null;
        return (
          <StatPunch
            key={`stat-${i}`}
            stat={lang === "en" ? (l.statEn ?? l.stat) : l.stat}
            startSec={statAt + offset}
            th={th}
          />
        );
      })}

      <Captions
        script={script}
        timing={timing}
        lang={lang}
        th={th}
        offsetSec={offset}
      />

      {/* progress */}
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          bottom: 110,
          height: 8,
          background: th.light ? th.panel2 : th.line,
          borderRadius: 99,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${Math.min(100, (t / total) * 100)}%`,
            background: th.accent,
          }}
        />
      </div>

      {/* footer — 워터마크 없음, 카피라이트 한 줄 (스펙) */}
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          bottom: 44,
          display: "flex",
          justifyContent: "space-between",
          fontFamily: FONT_MONO,
          fontSize: 24,
          color: th.muted,
          letterSpacing: "0.06em",
        }}
      >
        {/* 날짜 글자의 앞 네 자리 — Date로 읽으면 UTC 자정이 렌더하는 컴퓨터의 시간대로
            바뀌어, UTC보다 늦은 곳에서는 1월 1일 글이 전년도로 찍힌다 */}
        <span>© {script.date.slice(0, 4)} vibelog · Jessi</span>
        <span>
          {fmt(t)} / {fmt(total)}
        </span>
      </div>
    </AbsoluteFill>
  );
};
