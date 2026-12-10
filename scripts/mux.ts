/**
 * mux.ts — 무음 렌더(mp4) + 내레이션(mp3) + 음악(mp3) → 최종 mp4.
 *
 * 필터그래프는 docs/03-shorts-spec.md "오디오" 확정값:
 * 내레이션 0.5초 딜레이, 음악 volume 0.20 + 사이드체인 더킹
 * (threshold .03, ratio 5, attack 40ms, release 500ms), 끝 3.5초 페이드아웃,
 * amix normalize=0. 오디오 믹스는 Remotion 밖(ffmpeg)에서 한다.
 *
 * 사용: npx tsx scripts/mux.ts <silent.mp4> <narration.mp3> <music.mp3> <out.mp4> <durationSec>
 */
import { execFileSync } from "node:child_process";

/**
 * 음악이 실제로 울리는 구간 — 들어오는 소리(페이드 인)와 끝나는 소리(곡의 마무리·페이드 아웃)를 뺀 곳.
 * 고정 트랙 다섯 개가 전부 45초 안에서 곡을 끝낸다 (playful은 39초에 끝나고 그 뒤 6초가 거의 무음).
 * 영상이 그보다 길 때 트랙을 통째로 반복하면, 음악이 멎었다가 곡 머리부터 다시 시작하는 게 들린다.
 * 0.25초씩 음량을 재서, 곡이 다 올라온 자리부터 마무리가 시작되기 전까지를 고른다.
 */
export function musicBody(music: string): { start: number; end: number; total: number } {
  const RATE = 8000;
  const pcm = execFileSync(
    FFMPEG,
    ["-v", "error", "-i", music, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2));
  const win = RATE / 4;
  const db: number[] = [];
  for (let i = 0; i + win <= samples.length; i += win) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += samples[j] * samples[j];
    db.push(10 * Math.log10(sum / win / 32768 / 32768 + 1e-12));
  }
  const total = samples.length / RATE;
  // 1초 평균으로 고른다 — 북 한 번 같은 순간 소리에 끌려가지 않게
  const smooth = db.map((_, i) => {
    const part = db.slice(Math.max(0, i - 2), i + 2);
    return part.reduce((a, b) => a + b, 0) / part.length;
  });
  const sorted = [...smooth].sort((a, b) => a - b);
  const full = sorted[Math.floor(sorted.length * 0.75)];
  // 이어 붙일 자리: 곡이 다 올라온 뒤(가장 큰 쪽 음량에서 4dB 안). 곡 머리로 돌아가면
  // 조용한 도입부가 다시 나와 음악이 꺼졌다 켜지는 것처럼 들린다 (ship-it 도입부는 12dB 작다)
  const first = smooth.findIndex((v) => v >= full - 4);
  // 끝: 곡의 마무리가 시작되기 전(가장 큰 쪽 음량에서 8dB 안인 마지막 자리)
  let last = smooth.length - 1;
  while (last > 0 && smooth[last] < full - 8) last--;
  if (first < 0 || last <= first) return { start: 0, end: total, total };
  return { start: first / 4, end: (last + 1) / 4, total };
}

/** 이어 붙이는 자리에서 겹쳐 넘기는 시간 */
const CROSSFADE = 1.5;

const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";

/** 음악 입력([2:a])을 영상 길이만큼 이어 붙이는 필터 — 끝에 쉼표를 붙여 다음 필터로 잇는다 */
function musicChain(music: string, durationSec: number): string {
  const DUR = durationSec.toFixed(3);
  const { start, end } = musicBody(music);
  // 곡의 마무리 전에 영상이 끝나면 그대로 쓴다 (끝 3.5초 페이드는 아래에서 따로 건다)
  if (durationSec <= end || end - start < CROSSFADE * 4) {
    return `[2:a]atrim=0:${DUR},asetpts=N/SR/TB,`;
  }
  const s0 = start.toFixed(3);
  const e0 = end.toFixed(3);
  return (
    `[2:a]asplit=2[mh][mb];` +
    `[mh]atrim=0:${e0},asetpts=N/SR/TB[mh2];` +
    `[mb]atrim=${s0}:${e0},asetpts=N/SR/TB,aloop=loop=-1:size=2147483647[mb2];` +
    `[mh2][mb2]acrossfade=d=${CROSSFADE}:c1=tri:c2=tri,atrim=0:${DUR},asetpts=N/SR/TB,`
  );
}

export function mux(
  silentVideo: string,
  narration: string,
  music: string,
  out: string,
  durationSec: number,
  /** 내레이션 시작 지연(초) — 기본 0.5, 커밋 콜드오픈이 있으면 +2.0 */
  narrationDelaySec = 0.5,
): void {
  const DUR = durationSec.toFixed(3);
  const DELAY = Math.round(narrationDelaySec * 1000);
  const filter =
    `[1:a]adelay=${DELAY}|${DELAY},apad=whole_dur=${DUR},asplit=2[n1][n2];` +
    // 음악은 45초짜리 고정 트랙이라 영상이 더 길면 거기서 끊긴다 — 그러면
    // -shortest가 영상까지 잘라 엔드카드가 통째로 날아간다 (apart 9/10에서
    // 50초 영상이 45초로 잘림). 그래서 이어 붙이는데, 통째로 반복하면 곡이 끝나 멎었다가
    // 머리부터 다시 시작한다. 영상이 곡의 마무리보다 길면, 마무리 직전에서 곡의 본문(들어오는
    // 소리 뒤)으로 겹쳐 넘긴다. 그래도 모자라면 무음으로 채워 오디오 길이가 영상과 같게 만든다.
    musicChain(music, durationSec) +
    `apad=whole_dur=${DUR},volume=0.20,` +
    `afade=t=out:st=${(durationSec - 3.5).toFixed(3)}:d=3.5[m];` +
    `[m][n1]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=500:makeup=1[d];` +
    `[d][n2]amix=inputs=2:duration=first:normalize=0[a]`;
  execFileSync(
    FFMPEG,
    [
      "-y",
      "-i", silentVideo,
      "-i", narration,
      "-i", music,
      "-filter_complex", filter,
      "-map", "0:v",
      "-map", "[a]",
      "-c:v", "copy",
      "-c:a", "aac",
      "-b:a", "192k",
      "-shortest",
      out,
    ],
    { stdio: "inherit" },
  );
  console.log(`믹스 완료: ${out}`);
}

if (process.argv[1]?.endsWith("mux.ts")) {
  const [video, narration, music, out, dur] = process.argv.slice(2);
  if (!video || !narration || !music || !out || !dur) {
    console.error(
      "사용: npx tsx scripts/mux.ts <silent.mp4> <narration.mp3> <music.mp3> <out.mp4> <durationSec>",
    );
    process.exit(1);
  }
  mux(video, narration, music, out, Number(dur));
}
