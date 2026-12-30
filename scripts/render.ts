/**
 * render.ts — Remotion으로 무음 영상을 프레임 단위 결정론적으로 렌더하고
 * mux.ts로 오디오를 합쳐 최종 mp4를 만든다.
 *
 * 실시간 화면 녹화로 최종 영상을 만들지 않는 이유(스펙 문서): 헤드리스 크롬이
 * 버벅이면 영상이 늘어져 자막 싱크가 밀린다. Remotion은 가상 시간을 1/30초씩
 * 전진시키며 캡처하므로 싱크가 구조적으로 밀릴 수 없다.
 *
 * 사용: npx tsx scripts/render.ts <repo> <date> [ko|en|both]
 */
import { dropBadStages, renderStageProblems } from "./stage-plan";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { localCaptures } from "./capture";
import { mux } from "./mux";
import { musicPath, resolveMusic } from "./audio";
import {
  coldOpenKind,
  narrationPath,
  segmentsJsonPath,
  shortsDir,
  shortsJsonPath,
  timingJsonPath,
  type ShortsScript,
  type ShortsTiming,
} from "./shorts-types";

const VIDEO_DIR = path.join(process.cwd(), "video");
// video/src/theme.ts의 totalSeconds와 같은 식 — 영상 길이의 단일 진실
export const NARRATION_DELAY = 0.5;
const END_TAIL = 3.0;
// 커밋 콜드오픈 — script.commits가 있을 때만. video/src/theme.ts COLD_OPEN_SEC와 같은 값
export const COLD_OPEN_SEC = 2.0;

/** 화면 시간에서 내레이션이 시작되는 지점 — 포스터 추출 등 후속 단계가 쓴다 */
export function narrationOffsetSec(script: ShortsScript): number {
  return NARRATION_DELAY + (coldOpenKind(script) ? COLD_OPEN_SEC : 0);
}

/**
 * 썸네일(포스터) 추출 시각 — 훅이 다 켜진 뒤, 장면 페이드 전의 밝은 창.
 * 훅 끝 시각 그대로 쓰면 다음 장면과 간격이 짧은 대본에서 페이드 구간에
 * 걸려 어두운 썸네일이 나온다. shorts.ts·poster.ts 공용.
 */
export function posterAtSec(script: ShortsScript, timing: ShortsTiming): number {
  const s0 = timing.sentences[0];
  const s1 = timing.sentences[1];
  const cand = Math.min(
    s0?.end ?? 1.5,
    s1 ? s1.start - 0.5 : Number.POSITIVE_INFINITY,
  );
  return narrationOffsetSec(script) + Math.max(cand, (s0?.start ?? 0) + 0.6);
}

/**
 * 무대(움직임 연출) 렌더 전 검사 — 실제 단어 시각으로 배치를 다시 계산해, 부품이 화면 밖으로 잘리거나 자막 자리를 덮거나
 * 서로 겹치는 문장은 대본이 같이 낸 다른 그림으로 바꾼다(script를 고친다). 다른 그림이 없으면 멈춘다 — 경고만 찍던 때
 * 겹친 화면이 그대로 발행됐다 (12/27, duskgate 12/25). 쇼츠가 없는 날이 깨진 영상보다 낫다
 */
export function settleStages(script: ShortsScript, timing: ShortsTiming, lang: "ko" | "en"): void {
  const { dropped, left } = dropBadStages(script.lines, () => renderStageProblems(script, timing, lang));
  for (const [i, probs] of dropped) console.warn(`[render] ${lang} #${i} 무대 검사: ${probs.join(" / ")} — 다른 그림으로 그린다`);
  if (left.size > 0) {
    throw new Error(`무대 검사에 걸렸는데 대신 그릴 그림이 없습니다 — 영상을 만들지 않습니다 (${lang}): ${[...left].map(([i, p]) => `#${i} ${p.join(" / ")}`).join(", ")}`);
  }
}

export async function renderShort(
  repo: string,
  date: string,
  lang: "ko" | "en",
): Promise<string> {
  const script: ShortsScript = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), shortsJsonPath(repo, date)), "utf8"),
  );
  const timing: ShortsTiming = JSON.parse(
    fs.readFileSync(
      path.join(process.cwd(), timingJsonPath(repo, date, lang)),
      "utf8",
    ),
  );
  const offset = narrationOffsetSec(script);
  const durationSec = offset + timing.duration + END_TAIL;

  // 데모 녹화를 Remotion의 public/으로 (staticFile 접근용).
  // en 렌더는 영어 모드로 찍은 en.webm을 우선 쓴다 — 없으면(구버전) ko 녹화 폴백
  const enWebm = path.join(process.cwd(), shortsDir(repo), `${date}.en.webm`);
  const webm =
    lang === "en" && fs.existsSync(enWebm)
      ? enWebm
      : path.join(process.cwd(), shortsDir(repo), `${date}.webm`);
  const publicDir = path.join(VIDEO_DIR, "public");
  fs.mkdirSync(publicDir, { recursive: true });
  let videoFile: string | null = null;
  let videoStartSec = 0;
  if (fs.existsSync(webm)) {
    videoFile = `demo.${lang}.webm`;
    fs.copyFileSync(webm, path.join(publicDir, videoFile));
    try {
      videoStartSec = JSON.parse(
        fs.readFileSync(`${webm}.meta.json`, "utf8"),
      ).readyAt;
    } catch {
      // 메타가 없으면 처음부터 재생
    }
  } else {
    console.warn("데모 녹화(webm)가 없어 플레이스홀더로 렌더합니다");
  }

  // 화면별 녹화 구간 — 있으면 렌더가 문장의 screen과 구간을 매칭한다
  let segments: unknown = null;
  try {
    segments = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), segmentsJsonPath(repo, date, lang)),
        "utf8",
      ),
    ).screens;
  } catch {
    // 구버전 녹화 — 시간순 자르기 폴백
  }

  // +알파 그래픽(art.ts 산출물)도 public/으로 — 장면별 {scene: 파일명}
  const artFiles: Record<string, string> = {};
  const artSrc = path.join(process.cwd(), shortsDir(repo), `${date}.art`);
  if (fs.existsSync(artSrc)) {
    // Gemini는 jpg, OpenAI는 png로 낸다 (scripts/art.ts)
    for (const f of fs.readdirSync(artSrc).filter((f) => /\.(png|jpg)$/.test(f))) {
      const name = `art.${f}`;
      fs.copyFileSync(path.join(artSrc, f), path.join(publicDir, name));
      artFiles[f.replace(/\.(png|jpg)$/, "")] = name;
    }
  }

  // 커밋 장면 그림 — git 아이콘 하나만 뜨던 장면을 대신한다. 테마마다 한 장을 만들어 고정해 두었다
  // (video/assets/commit/<테마>.png, 시안 docs/shorts-commit-art.html). 그 테마 그림이 없으면 아이콘 그대로
  const commitSrc = path.join(VIDEO_DIR, "assets", "commit", `${script.theme ?? "terminal"}.png`);
  if (fs.existsSync(commitSrc)) {
    fs.copyFileSync(commitSrc, path.join(publicDir, "commit-art.png"));
    artFiles.commit = "commit-art.png";
  }

  settleStages(script, timing, lang);
  await localCaptures(script.lines, publicDir);

  const propsFile = path.join(publicDir, `props.${lang}.json`);
  fs.writeFileSync(
    propsFile,
    JSON.stringify({
      script,
      timing,
      lang,
      videoFile,
      videoStartSec,
      segments,
      artFiles,
      // 레포가 고른 영상 테마 — 대본 JSON에 박혀 있어 재생성에도 유지된다
      theme: script.theme ?? null,
    }),
  );

  const silent = path.join(
    process.cwd(),
    shortsDir(repo),
    `${date}.${lang}.silent.mp4`,
  );
  const args = [
    "remotion", "render", "ShipIt", silent,
    `--props=${propsFile}`,
    "--muted",
  ];
  if (process.env.REMOTION_IGNORE_CERT === "1") {
    args.push("--ignore-certificate-errors");
  }
  execFileSync("npx", args, { cwd: VIDEO_DIR, stdio: "inherit" });

  const out = path.join(process.cwd(), shortsDir(repo), `${date}.${lang}.mp4`);
  mux(
    silent,
    path.join(process.cwd(), narrationPath(repo, date, lang)),
    // 템플릿 트랙이 없으면 audio.ts와 같은 규칙으로 다른 고정 트랙을 재사용
    resolveMusic(script) ?? musicPath(script.template),
    out,
    durationSec,
    // 콜드오픈만큼 내레이션 시작을 늦춘다 — 화면과 오디오의 오프셋을 맞추는 단일 지점
    offset,
  );
  fs.rmSync(silent, { force: true });
  return out;
}

if (process.argv[1]?.endsWith("render.ts")) {
  const [repo, date, langArg] = process.argv.slice(2);
  if (!repo || !date) {
    console.error("사용: npx tsx scripts/render.ts <repo> <date> [ko|en|both]");
    process.exit(1);
  }
  const langs: ("ko" | "en")[] =
    langArg === "ko" ? ["ko"] : langArg === "en" ? ["en"] : ["ko", "en"];
  (async () => {
    for (const lang of langs) {
      console.log(`렌더: ${repo}/${date} (${lang})`);
      console.log(`완료: ${await renderShort(repo, date, lang)}`);
    }
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
