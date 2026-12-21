/**
 * 쇼츠 소리 끊김 검사 (12/11) — 저장된 원본 녹음(Blob 내레이션)과 완성 영상의 소리를 같은 자로 재서
 * 끊김이 어느 단계에서 생기는지 구분한다. 12/10 세 편의 영어 음성이 렉 걸린 것처럼 중간에 뚝뚝 끊겼다.
 * 끊김: 말소리(-30dB 위) 사이에 20–150ms짜리 깊은 무음(-50dB 아래)이 끼어든 곳. 자연스러운 말에도
 * 자음 앞에서 잠깐 멎는 곳이 있어서, 이전 모델(v2)로 만든 편을 기준으로 함께 잰다.
 * 녹음을 새로 만들지 않는다 — 저장된 파일만 받아 잰다 (비용 없음). 아무것도 커밋하지 않는다.
 *   npx tsx scripts/audio-check.ts vibelog/2026-12-10 apart/2026-12-10 vibelog/2026-11-14
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const RATE = 16000;
const FRAME = 160; // 10ms

export function frames(file: string): number[] {
  const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], {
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

export function dropouts(db: number[]): { at: number; ms: number }[] {
  const out: { at: number; ms: number }[] = [];
  let i = 0;
  while (i < db.length) {
    if (db[i] >= -50) {
      i++;
      continue;
    }
    let j = i;
    while (j < db.length && db[j] < -50) j++;
    const len = j - i;
    const before = db.slice(Math.max(0, i - 5), i);
    const after = db.slice(j, j + 5);
    const loud = (xs: number[]) => xs.length === 5 && Math.max(...xs) > -30;
    if (len >= 2 && len <= 15 && loud(before) && loud(after)) out.push({ at: i / 100, ms: len * 10 });
    i = j;
  }
  return out;
}

/** 소리가 갑자기 뚝 끊기는 곳 — 10ms 사이에 30dB 넘게 떨어진 곳 (페이드 없이 잘림) */
export function cliffs(db: number[]): number[] {
  const at: number[] = [];
  for (let i = 1; i < db.length; i++) if (db[i - 1] > -25 && db[i - 1] - db[i] > 30) at.push(i / 100);
  return at;
}

function report(label: string, file: string): void {
  const db = frames(file);
  const sec = db.length / 100;
  const d = dropouts(db);
  const c = cliffs(db);
  console.log(
    `${label.padEnd(46)} ${sec.toFixed(1).padStart(5)}초 · 깊은 무음 끼어듦 ${String(d.length).padStart(3)}곳 (분당 ${((d.length / sec) * 60).toFixed(0).padStart(3)}) · 뚝 잘림 ${String(c.length).padStart(3)}곳${c.length ? ` (${c.map((x) => `${x.toFixed(2)}s`).join(" ")})` : ""}` +
      (d.length ? ` · 예: ${d.slice(0, 6).map((x) => `${x.at.toFixed(2)}s/${x.ms}ms`).join(" ")}` : ""),
  );
}

type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };

/**
 * 글자 시각이 실제 소리와 맞는가. 문장 사이를 늘릴 때 녹음을 "앞 문장 끝과 다음 문장 시작의 가운데"에서
 * 자르는데, 그 시각은 ElevenLabs가 돌려준 글자 시각이다. 시각이 소리보다 밀려 있으면 말하는 도중에 잘린다.
 * 문장 사이로 잡은 자리마다 ±30ms 안에 말소리(-40dB 위)가 있는지 보고, 마지막 글자 시각과 실제 말이
 * 끝나는 시각의 차이를 잰다
 */
function alignCheck(db: number[], a: Alignment): string {
  const cuts: number[] = [];
  const ch = a.characters;
  for (let i = 0; i + 1 < ch.length; i++) {
    if (ch[i] === "\n" && ch[i + 1] === "\n") {
      let p = i - 1;
      while (p >= 0 && /\s/.test(ch[p])) p--;
      let q = i + 2;
      while (q < ch.length && /\s/.test(ch[q])) q++;
      if (p >= 0 && q < ch.length) cuts.push((a.character_end_times_seconds[p] + a.character_start_times_seconds[q]) / 2);
    }
  }
  const onSpeech = cuts.filter((t) => {
    const f = Math.round(t * 100);
    return Math.max(...db.slice(Math.max(0, f - 3), f + 4)) > -40;
  });
  let lastLetter = ch.length - 1;
  while (lastLetter > 0 && !/[\p{L}\p{N}]/u.test(ch[lastLetter])) lastLetter--;
  const alignEnd = a.character_end_times_seconds[lastLetter];
  let k = db.length - 1;
  while (k > 0 && db[k] < -40) k--;
  const soundEnd = k / 100;
  return `자를 자리 ${cuts.length}곳 중 말소리 위 ${onSpeech.length}곳${onSpeech.length ? ` (${onSpeech.map((t) => t.toFixed(2)).join(" ")})` : ""} · 말 끝 소리 ${soundEnd.toFixed(2)}초 / 글자 시각 ${alignEnd.toFixed(2)}초`;
}

async function download(url: string, to: string): Promise<boolean> {
  const res = await fetch(url);
  if (!res.ok) return false;
  fs.writeFileSync(to, Buffer.from(await res.arrayBuffer()));
  return true;
}

async function main() {
  const targets = process.argv.slice(2);
  const dir = path.join(process.cwd(), "out", "audio-check");
  fs.mkdirSync(dir, { recursive: true });
  const { list } = await import("@vercel/blob");
  for (const t of targets) {
    const [repo, date] = t.split("/");
    const json = JSON.parse(fs.readFileSync(`content/shorts/${repo}/${date}.json`, "utf8"));
    for (const lang of ["ko", "en"] as const) {
      // ① 원본 녹음 — ElevenLabs에서 받은 그대로 (저장본 전부, 오래된 것부터)
      const page = await list({ prefix: `shorts/${repo}/${date}.${lang}.narration.`, limit: 100 });
      const mp3s = page.blobs.filter((b) => b.pathname.endsWith(".mp3")).sort((a, b) => +a.uploadedAt - +b.uploadedAt);
      for (const b of mp3s) {
        const f = path.join(dir, path.basename(b.pathname));
        if (!(await download(b.url, f))) continue;
        report(`${repo} ${date} ${lang} 원본 녹음 ${b.pathname.split(".").at(-2)} (${b.uploadedAt.toISOString().slice(5, 16)})`, f);
        const jb = page.blobs.find((x) => x.pathname === b.pathname.replace(/\.mp3$/, ".json"));
        if (jb) {
          const res = await fetch(jb.url);
          if (res.ok) console.log(`    └ ${alignCheck(frames(f), (await res.json()) as Alignment)}`);
        }
      }
      // ② 완성 영상 — 섞기(mux)까지 끝난 소리, ③ 팝업용 작은 사본
      for (const key of [lang, `${lang}Sm`]) {
        const url = json.media?.[key];
        if (!url) continue;
        const f = path.join(dir, `${repo}-${date}-${key}.mp4`);
        if (await download(url, f)) report(`${repo} ${date} ${lang} 완성 영상${key.endsWith("Sm") ? " 작은 사본" : ""}`, f);
      }
    }
  }
}

if (process.argv[1]?.endsWith("audio-check.ts")) main().catch((err) => {
  console.error(err);
  process.exit(1);
});
