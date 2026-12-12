/**
 * 저장해 둔 화면 녹화의 준비 시점(readyAt) 찾기 (12/11).
 *
 * 녹화의 정류장 시각(segments.json)은 페이지가 준비된 시점(readyAt)부터 잰 값이고, 렌더는 녹화 메타(<webm>.meta.json)의
 * readyAt만큼 건너뛰어 재생한다. 그런데 다시 만들기가 저장해 둔 녹화를 받아 올 때 메타를 같이 저장하지 않아,
 * 렌더가 녹화를 0초부터 재생했다 — 정류장마다 readyAt만큼 앞선 화면, 곧 페이지를 여는 중이거나 영어로 바뀌는 중인
 * 화면이 나갔다 (apart 12/10 영어판에서 폰 화면이 1초쯤 뒤 후루룩 바뀌었다). 이제는 저장할 때 readyAt을 같이 적는다.
 * 그 전에 저장한 녹화는 readyAt이 없어서, 녹화에서 찾는다: 가리킨 것을 붙잡은 정류장은 그 구간 내내 화면이 멈춰 있으므로,
 * 그 길이만큼 멈춰 있는 구간이 녹화의 어디서 시작하는지 보면 readyAt = 그 시각 − 정류장 시작이다.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import type { DemoSegment, ShortsScript } from "./shorts-types";

/** 저장해 둔 화면 녹화의 Blob 경로 — 대본이 고른 화면이 같으면 같은 녹화를 다시 쓴다 */
export function recordingBase(script: ShortsScript, repo: string, date: string, lang: "ko" | "en"): string {
  // 누를 링크(tap)는 있을 때만 붙인다 — 늘 붙이면 tap이 없던 편의 열쇠까지 바뀌어 저장해 둔 녹화를 못 찾는다
  const stops = script.lines.map((l) => {
    const tap = lang === "en" ? (l.tapEn ?? l.tap) : l.tap;
    return [l.screen ?? "", (lang === "en" ? (l.findEn ?? l.find) : l.find) ?? "", l.shot ?? "", ...(tap ? [tap] : [])];
  });
  const key = createHash("sha256").update(JSON.stringify({ lang, steps: script.demo.steps, stops })).digest("hex").slice(0, 16);
  return `shorts/${repo}/${date}.${lang}.rec.${key}`;
}

const W = 54;
const H = 117;
const FPS = 10;
/** 프레임 사이 차이(0–255 평균)가 이보다 작으면 멈춰 있다고 본다 — 붙잡은 화면은 0.1 안팎, 스크롤·전환은 2 이상 */
const STILL = 0.6;

/** 녹화의 프레임 사이 차이 (FPS로 낮춰 잰다) */
function frameDiffs(webm: string): number[] {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", webm, "-vf", `fps=${FPS},scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"],
    { maxBuffer: 1 << 28 },
  );
  const size = W * H;
  const n = Math.floor(raw.length / size);
  const out: number[] = [0];
  for (let f = 1; f < n; f++) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Math.abs(raw[f * size + i] - raw[(f - 1) * size + i]);
    out.push(sum / size);
  }
  return out;
}

/**
 * 붙잡은 정류장(가리킨 글자·그림 한 장)이 있으면 그 정류장으로 readyAt을 찾는다. 못 찾으면 null.
 * 정류장 길이의 90% 넘게 멈춰 있는 구간 중 정류장 시작에 가장 가까운 것(readyAt은 0–15초)을 고른다.
 */
export function findReadyAt(webm: string, segments: DemoSegment[]): number | null {
  const held = segments.filter((s) => (s.find && s.focusY != null) || s.aspect != null).sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  if (!held) return null;
  const need = Math.floor((held.end - held.start) * 0.9 * FPS);
  if (need < 3 * FPS) return null;
  const d = frameDiffs(webm);
  let best: number | null = null;
  for (let f = 1; f + need < d.length; f++) {
    // 멈춤이 이 프레임에서 시작해야 한다 — 앞 프레임에서 화면이 바뀌었다(가리킨 곳으로 옮겼다)
    if (d[f] >= STILL || d[f - 1] < STILL) continue;
    let ok = true;
    for (let k = f; k < f + need; k++) {
      if (d[k] >= STILL) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const ready = f / FPS - held.start;
    if (ready >= 0 && ready <= 15) {
      best = ready;
      break;
    }
  }
  return best;
}
