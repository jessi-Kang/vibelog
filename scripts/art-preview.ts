/**
 * 그림 시안을 실제 쇼츠 장면에 얹어 본다 (12/11). 시안(art-try 아티팩트)은 투명 PNG라 링크로 열면
 * 보는 앱의 바탕 위에 나와서, 영상 바탕 위에서 어떻게 보이는지 고를 수 없었다.
 * 이미 발행된 쇼츠 한 편의 그림 장면에 시안을 끼워 Remotion으로 한 장씩 찍는다. 그림을 새로 그리지 않는다.
 *   npx tsx scripts/art-preview.ts <시안 폴더> <repo/date> <출력 폴더> <이름 앞부분...>
 * 이름 앞부분(예: paper-whitedeep)마다 -review·-ledger 두 장을 그 편의 그림 장면 앞 두 곳에 넣는다.
 * 그림마다 반투명 비율과 네 모서리가 칠해졌는지도 찍는다 — 그림 안에 바탕을 칠했는지 보려고.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { hazeOf } from "./art";

const VIDEO_DIR = path.join(process.cwd(), "video");

/** 네 모서리 8×8 칸의 평균 불투명도(0–255) — 0에 가까워야 바탕이 투명하다 */
function cornerAlpha(file: string): number {
  const side = 64;
  const a = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-vf", `alphaextract,scale=${side}:${side}`, "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"],
    { maxBuffer: 1 << 20 },
  );
  let sum = 0;
  let n = 0;
  for (const [x0, y0] of [[0, 0], [side - 8, 0], [0, side - 8], [side - 8, side - 8]])
    for (let y = y0; y < y0 + 8; y++)
      for (let x = x0; x < x0 + 8; x++) {
        sum += a[y * side + x];
        n++;
      }
  return Math.round(sum / n);
}

async function main() {
  const [srcDir, id, outDir, ...prefixes] = process.argv.slice(2);
  if (!srcDir || !id || !outDir || prefixes.length === 0) throw new Error("시안 폴더·repo/date·출력 폴더·이름 앞부분을 주세요");
  const [repo, date] = id.split("/");
  const base = path.join(process.cwd(), "content", "shorts", repo, date);
  const script = JSON.parse(fs.readFileSync(`${base}.json`, "utf8"));
  const timing = JSON.parse(fs.readFileSync(`${base}.ko.timing.json`, "utf8"));

  // 그림을 쓰는 장면 — art.ts가 그리는 조건과 같다
  const artLines: number[] = script.lines
    .map((l: { art?: string; scene: string; diagram?: unknown; screen?: unknown; find?: unknown }, i: number) =>
      l.art && !["hook", "end", "fail"].includes(l.scene) && !l.diagram && !l.screen && !l.find ? i : -1,
    )
    .filter((i: number) => i >= 0)
    .slice(0, 2);
  if (artLines.length < 2) throw new Error(`${id}에 그림 장면이 둘 없습니다`);

  // 커밋 그래프가 있는 편은 첫 문장 전에 2초가 더 있다 (scripts/hook 스틸과 같은 계산)
  const cold =
    (script.template === "fail" && script.failCard?.before) ||
    (script.template === "before-after" && script.failCard?.before && script.failCard?.after) ||
    script.commits?.length
      ? 2
      : 0;
  const frameOf = (idx: number) => {
    const s = timing.sentences.find((x: { index: number }) => x.index === idx);
    return Math.floor((0.5 + cold + (s.start + s.end) / 2) * 30);
  };

  const files = (fs.readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => f.endsWith(".png"));
  const find = (name: string) => {
    const f = files.find((x) => path.basename(x) === `${name}.png`);
    if (!f) throw new Error(`${name}.png 없음`);
    return path.join(srcDir, f);
  };

  fs.mkdirSync(outDir, { recursive: true });
  const publicDir = path.join(VIDEO_DIR, "public", "preview");
  fs.mkdirSync(publicDir, { recursive: true });
  const commitSrc = path.join(VIDEO_DIR, "assets", "commit", `${script.theme ?? "terminal"}.png`);

  for (const prefix of prefixes) {
    const artFiles: Record<string, string> = {};
    ["review", "ledger"].forEach((scene, k) => {
      const file = find(`${prefix}-${scene}`);
      const h = hazeOf(fs.readFileSync(file));
      console.log(
        `${prefix}-${scene} 모서리 불투명도 ${cornerAlpha(file)}/255` +
          (h ? ` · 반투명 ${(h.canvas * 100).toFixed(1)}% · 그림자·흐림 ${(h.spread * 100).toFixed(1)}%` : ""),
      );
      const name = `preview/${prefix}-${scene}.png`;
      fs.copyFileSync(file, path.join(VIDEO_DIR, "public", name));
      artFiles[`line-${artLines[k]}`] = name;
    });
    if (fs.existsSync(commitSrc)) {
      fs.copyFileSync(commitSrc, path.join(publicDir, "commit-art.png"));
      artFiles.commit = "preview/commit-art.png";
    }
    const props = path.join(publicDir, `${prefix}.props.json`);
    fs.writeFileSync(
      props,
      JSON.stringify({ script, timing, lang: "ko", videoFile: null, artFiles, theme: script.theme ?? null }),
    );
    for (const [k, idx] of artLines.entries()) {
      const out = path.join(process.cwd(), outDir, `${prefix}-${k === 0 ? "review" : "ledger"}-in-video.png`);
      execFileSync(
        "npx",
        ["remotion", "still", "src/index.ts", "ShipIt", out, `--props=${props}`, `--frame=${frameOf(idx)}`],
        { cwd: VIDEO_DIR, stdio: "inherit" },
      );
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
