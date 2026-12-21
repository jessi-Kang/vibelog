/**
 * 목소리 설정 비교 (12/11) — 같은 영어 문장을 설정별로 녹음해 단어 사이 쉼을 잰다.
 * 12/10 Eleven v4 설정(안정성 1·유사성 1·복제 강도 0)으로 바꾼 뒤 세 편의 영어 음성에서 단어 사이 쉼이
 * 지난 40편(45–65ms)의 2–3배(98–151ms)로 늘어 뚝뚝 끊겨 들렸다. 어느 설정이 원인인지 가린다.
 * 두 가지를 같이 잰다: ① ElevenLabs가 돌려준 글자 시각으로 낸 단어 사이 쉼 ② 실제 소리의 무음 구간
 * (ffmpeg silencedetect) — 시각 기록만 어긋난 것인지, 소리에도 멎음이 있는지 구분한다.
 * 녹음 파일은 out/voice-try/에 남기고 워크플로가 아티팩트로 올린다. 커밋하지 않는다.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const API = "https://api.elevenlabs.io/v1";
const TEXT = [
  "Blocked comments now count toward the 3 too.",
  "Past 3, it blocks right away without checking.",
  "For blocked comments, I keep only who sent them and when.",
].join("\n\n");

const CONFIGS: { name: string; model: string; settings: Record<string, number | boolean> }[] = [
  { name: "v4-now", model: "eleven_v4", settings: { stability: 1, similarity_boost: 1, use_speaker_boost: true, clone_strength: 0 } },
  { name: "v4-stability-0.5", model: "eleven_v4", settings: { stability: 0.5, similarity_boost: 1, use_speaker_boost: true, clone_strength: 0 } },
  {
    name: "v2",
    model: "eleven_multilingual_v2",
    settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 1.0 },
  },
];

type Alignment = { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };

function wordGaps(a: Alignment): { gapMs: number; share: number } {
  // 문장마다 단어로 묶어 단어 사이 쉼과 말하는 몫을 잰다 (문장 사이 쉼은 빼고)
  const words: { s: number; e: number; sent: number }[] = [];
  let sent = 0;
  let cur: { s: number; e: number } | null = null;
  let newlines = 0;
  a.characters.forEach((c, i) => {
    if (/\s/.test(c)) {
      if (cur) words.push({ ...cur, sent });
      cur = null;
      if (c === "\n") newlines++;
      if (newlines >= 2) {
        sent++;
        newlines = 0;
      }
      return;
    }
    newlines = 0;
    const s = a.character_start_times_seconds[i];
    const e = a.character_end_times_seconds[i];
    cur = cur ? { s: cur.s, e } : { s, e };
  });
  if (cur) words.push({ ...(cur as { s: number; e: number }), sent });
  const gaps: number[] = [];
  let spoken = 0;
  let span = 0;
  for (let k = 0; k <= sent; k++) {
    const w = words.filter((x) => x.sent === k);
    if (!w.length) continue;
    for (let i = 1; i < w.length; i++) gaps.push(w[i].s - w[i - 1].e);
    spoken += w.reduce((t, x) => t + (x.e - x.s), 0);
    span += w[w.length - 1].e - w[0].s;
  }
  return { gapMs: (gaps.reduce((t, g) => t + g, 0) / (gaps.length || 1)) * 1000, share: span ? spoken / span : 0 };
}

function silences(mp3: string): { count: number; totalSec: number } {
  // 0.15초 넘게 -35dB 아래로 멎은 곳 — 맨 앞 무음은 뺀다. silencedetect는 stderr에 쓴다
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", mp3, "-af", "silencedetect=noise=-35dB:d=0.15", "-f", "null", "-"], {
    encoding: "utf8",
  });
  return parseSilence(r.stderr ?? "");
}

function parseSilence(log: string): { count: number; totalSec: number } {
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const durs = [...log.matchAll(/silence_duration: ([\d.]+)/g)].map((m) => Number(m[1]));
  const inner = durs.filter((_, i) => starts[i] > 0.05);
  return { count: inner.length, totalSec: inner.reduce((t, d) => t + d, 0) };
}

async function main() {
  const key = process.env.ELEVENLABS_API_KEY;
  const voice = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voice) throw new Error("ELEVENLABS_API_KEY·ELEVENLABS_VOICE_ID가 없습니다");
  const dir = path.join(process.cwd(), "out", "voice-try");
  fs.mkdirSync(dir, { recursive: true });
  console.log(`문장 ${TEXT.split("\n\n").length}개, ${TEXT.length}자`);
  for (const c of CONFIGS) {
    const res = await fetch(`${API}/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text: TEXT, model_id: c.model, voice_settings: c.settings }),
    });
    if (!res.ok) {
      console.log(`${c.name}: 실패 ${res.status} ${(await res.text()).slice(0, 200)}`);
      continue;
    }
    const data = (await res.json()) as { audio_base64: string; alignment: Alignment };
    const mp3 = path.join(dir, `${c.name}.mp3`);
    fs.writeFileSync(mp3, Buffer.from(data.audio_base64, "base64"));
    const g = wordGaps(data.alignment);
    const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3]).toString());
    const sil = silences(mp3);
    console.log(
      `${c.name.padEnd(18)} 길이 ${dur.toFixed(2)}초 · 단어 사이 쉼(시각 기록) ${g.gapMs.toFixed(0)}ms · 말하는 몫 ${(g.share * 100).toFixed(0)}% · 실제 무음 ${sil.count}곳 ${sil.totalSec.toFixed(2)}초`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
