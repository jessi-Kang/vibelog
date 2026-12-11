/**
 * 쇼츠 화면 움직임 검사 (12/11) — 완성 영상의 폰 화면 자리에서 프레임마다 화면이 얼마나 바뀌는지 재서,
 * 녹화 화면이 갑자기 휙 움직이는 시각을 찾는다. apart 12/10 편의 녹화 화면이 짧게 후루룩 움직였는데,
 * 이 환경에서는 영상을 열어 볼 수 없어 숫자로 본다. 영상을 새로 만들지 않는다 (비용 없음).
 *   npx tsx scripts/motion-check.ts apart/2026-12-10 [ko|en] [시작초-끝초]
 * 줄마다: 시각(초) · 그 0.1초 동안 가장 크게 바뀐 프레임의 차이(0–255 평균) · 막대.
 * 구간을 주면 그 구간은 프레임마다, 앞 프레임에서 화면이 어느 쪽으로 몇 칸 밀렸는지(dx·dy, 10분의 1 크기 기준)도
 * 적는다 — 폰이 통째로 들어오는 효과면 dx가, 녹화 속 스크롤이면 dy가 움직인다.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const W = 69; // 폰 화면 자리(690×1130, 위 240)를 10분의 1로 줄여 잰다
const H = 113;

async function main() {
  const [id, lang = "ko", range] = process.argv.slice(2);
  if (!id) throw new Error("repo/date를 주세요");
  const [repo, date] = id.split("/");
  const script = JSON.parse(fs.readFileSync(path.join("content", "shorts", repo, `${date}.json`), "utf8"));
  const url: string | undefined = script.media?.[lang];
  if (!url) throw new Error(`${id} ${lang} 영상 주소가 없습니다`);
  const file = path.join(os.tmpdir(), `motion-${repo}-${lang}.mp4`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`영상을 받지 못했습니다 (${res.status})`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));

  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-vf", `crop=690:1130:195:240,scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"],
    { maxBuffer: 1 << 28 },
  );
  const size = W * H;
  const n = Math.floor(raw.length / size);
  const diffs: number[] = [0];
  for (let f = 1; f < n; f++) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += Math.abs(raw[f * size + i] - raw[(f - 1) * size + i]);
    diffs.push(sum / size);
  }
  const fps = 30;
  console.log(`${id} ${lang} — ${n}프레임`);
  for (let s = 0; s < n; s += 3) {
    const peak = Math.max(...diffs.slice(s, s + 3));
    if (peak < 0.3) continue;
    console.log(`${(s / fps).toFixed(1).padStart(5)}s ${peak.toFixed(2).padStart(6)} ${"#".repeat(Math.min(60, Math.round(peak * 4)))}`);
  }
  if (!range) return;
  const [a, b] = range.split("-").map(Number);
  console.log(`\n${a}–${b}초 프레임별 — 차이 · 가장 잘 맞는 밀림(dx,dy) · 밀린 뒤 남은 차이`);
  for (let f = Math.max(1, Math.round(a * fps)); f <= Math.min(n - 1, Math.round(b * fps)); f++) {
    let best = { dx: 0, dy: 0, d: Infinity };
    for (let dy = -12; dy <= 12; dy++) {
      for (let dx = -12; dx <= 12; dx++) {
        let sum = 0;
        let cnt = 0;
        for (let y = 12; y < H - 12; y++) {
          for (let x = 12; x < W - 12; x++) {
            sum += Math.abs(raw[f * size + y * W + x] - raw[(f - 1) * size + (y - dy) * W + (x - dx)]);
            cnt++;
          }
        }
        const d = sum / cnt;
        if (d < best.d) best = { dx, dy, d };
      }
    }
    console.log(`${(f / fps).toFixed(2).padStart(6)}s ${diffs[f].toFixed(2).padStart(6)}  dx ${String(best.dx).padStart(3)} dy ${String(best.dy).padStart(3)}  남음 ${best.d.toFixed(2)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
