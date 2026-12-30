/**
 * art.ts — 대본의 art 필드(장면 은유 묘사)를 이미지 생성 API로 일러스트로 만든다.
 *
 * 텍스트+실제 화면 녹화 위에 얹는 "+알파" 그래픽이다. 데모 화면은 여전히
 * 실제 배포 사이트 녹화만 쓴다.
 *
 * Gemini와 OpenAI를 둘 다 쓴다 (10/11). 먼저 부르는 쪽은 ART_PROVIDER
 * (openai | gemini, 기본 openai)로 고르고, 그쪽이 실패하면 다른 쪽으로 넘어간다.
 * 쇼츠 그림은 테마 바탕 위에 얹으므로 투명 배경이어야 하는데, 투명 배경은 OpenAI만
 * 된다 (Gemini 최신 모델은 JPEG만 낸다). 그래서 투명 배경을 달라고 하면 OpenAI만 부르고,
 * 실패하면 그 장면은 그림 없이 간다 — 남색 바탕이 박힌 그림이 밝은 테마에 얹히는 것보다 낫다.
 * 각 회사 안에서는 최신 모델부터 부르고, 모델을 못 찾으면(404) 다음 모델로 간다.
 * 모델 이름은 2026-12-11 공식 문서 기준이다 — 바뀌면 아래 목록만 고친다.
 *
 * 출력: content/shorts/<repo>/<date>.art/<scene>.jpg (Gemini) 또는 .png (OpenAI)
 * 필요 환경변수: GEMINI_API_KEY, OPENAI_API_KEY (비밀값, 둘 다 없으면 통째로 건너뜀)
 *
 * 사용: npx tsx scripts/art.ts <repo> <date>
 *       npx tsx scripts/art.ts --try "<묘사>" [gemini|openai]   # 한 장만 만들어 보기
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { shortsDir, shortsJsonPath, type ShortsScript } from "./shorts-types";
import { blobDel, blobGet, blobPut } from "./blob-cache";
import { noteUsage } from "./usage";

/** Gemini — Interactions API. Nano Banana 2.1 → Nano Banana 2 */
const GEMINI_MODELS = ["gemini-nano-banana-2.1", "gemini-3.1-flash-image"];
/**
 * OpenAI — Image API. 2.6 Flare → 2.5 Flare → 2.5 Sunburst (12/11). OpenAI 문서는 2.5 Flare를 쓰던 곳에
 * 2.6 Flare를 시험해 보라고 한다. 이 키로 2.6을 못 찾으면(404) 예전 모델로 넘어간다
 */
const OPENAI_MODELS = ["gpt-image-2.6-flare", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst"];

/** SVG를 옮겨 적는 모델 (12/11 SVG 시안용) */
const SVG_AUTHOR = process.env.ART_SVG_AUTHOR || "gpt-5.4-mini";

type Provider = "gemini" | "openai";

/**
 * 그림 스타일 — 둥근 평면 그림, 강조색 한 가지, 투명 배경 (10/11, 3차 시안 "한 색").
 * 종이 콜라주(2차 시안 B안)와 겨뤄 이쪽을 골랐다 — 형태가 단순해 쇼츠에서 작게 지나가도 읽힌다.
 * 회사 이름(듀오링고)은 지시문에 넣지 않는다 — 넣으면 그 마스코트를 그대로 그리기 쉽다.
 * 쇼츠 테마 바탕 위에 얹으므로 색은 그 레포의 테마를 따른다: 강조색 한 군데 + 무채색.
 */
/**
 * 그림 뒤 그림자·흐림 금지 (12/11). 면 안의 어두운 면(입체감)은 그림체라 남기고, 물건 바깥으로
 * 떨어지는 그림자·번짐·흐린 가장자리는 전부 막는다 — 쇼츠 바탕 위에 얹으면 뿌연 테로 보였다.
 * 지시문으로 막고, 그래도 남으면 hazyBackground의 셋째 기준이 버린다
 */
const NO_SHADOW =
  "No drop shadow, no cast shadow, no contact shadow, no shadow on the ground or behind the object, " +
  "no blur, no soft or feathered edges, no glow, no gradients. Every edge is crisp and fully opaque. ";

const STYLE_BASE =
  "Friendly flat vector illustration: chunky rounded geometric shapes, no outlines, " +
  "shading only as one flat darker shade of each color, soft rounded corners everywhere, playful slightly stubby proportions, " +
  "clean and simple like a modern learning app illustration. " +
  "Isolated object on a fully transparent background: no backdrop, no floor, no frame, no vignette. " +
  NO_SHADOW +
  "Absolutely no text, no letters, no numbers, no logos, no people, no hands, no animals, no mascots. " +
  "One centered subject with generous empty space around it. Square composition. ";

/**
 * 테마별 강조색·밝기 — video/src/theme.ts와 같은 값. theme.ts는 불러올 때 폰트를 받아 와서
 * 노드 스크립트에서 가져오지 않고 여기 적는다. 테마를 더하거나 색을 바꾸면 같이 고친다.
 */
export const THEME_PAPER: Record<string, { accent: string; light: boolean }> = {
  terminal: { accent: "#5EE1C3", light: false },
  blueprint: { accent: "#7FB0FF", light: false },
  signal: { accent: "#FF6B35", light: false },
  paper: { accent: "#0F7B5F", light: true },
  highlighter: { accent: "#FFD84D", light: false },
};

/**
 * 보관해 둔 그림체 — 오려 붙인 종이 콜라주 (10/11 2차 시안 B안). 지금은 쓰지 않는다.
 * 둥근 평면으로 정했지만 이것도 후보로 남겨 둔다. 켜려면 ART_STYLE=papercut.
 * 시안 그림은 docs/art-styles.html.
 */
const PAPERCUT_BASE =
  "Flat paper cutout collage: the subject is made of a few hand-cut paper shapes with slightly irregular scissor edges " +
  "and visible paper fiber texture, glued flat. " +
  "Isolated object on a fully transparent background: no backdrop, no floor, no frame, no vignette. " +
  NO_SHADOW +
  "Absolutely no text, no letters, no numbers, no logos, no people, no hands. " +
  "One centered subject with generous empty space around it. Square composition. ";

export type ArtStyle = "flat" | "papercut";

export function styleFor(
  theme?: string | null,
  style: ArtStyle = process.env.ART_STYLE === "papercut" ? "papercut" : "flat",
  { wide = false, neutrals: neutralsOverride }: { wide?: boolean; neutrals?: string } = {},
): string {
  const t = THEME_PAPER[theme ?? ""] ?? THEME_PAPER.terminal;
  // 밝은 테마는 흰 면에 강조색을 아주 옅게 푼 그림자 면이다 (10/17). 그 전에는 회색만 썼다 — 흰색이 밝은
  // 바탕(#EFF1F4)에 묻히고 먹색이 혼자 무겁게 떠서(10/11 두 번) 옅은 회색–중간 회색으로 좁혔는데, 회색 바탕
  // 위에 회색 물건이 놓여 칙칙하고 면끼리 명도가 비슷해 구분되지 않았다. 흰 면 + 옅은 회색 그림자도
  // 같았다. 흰 면에 옅은 초록 그림자를 붙이자 바탕에서 떠오르고 면도 갈렸다 (시안 docs/shorts-commit-art.html).
  // 이 색은 paper의 강조색(#0F7B5F)을 푼 것이라, 밝은 테마를 더하면 그 강조색으로 다시 정한다.
  // 색 후보는 그림을 만들기 전에 바탕 위에서 먼저 비교한다
  const neutrals = neutralsOverride ?? (t.light
    ? "pure white (#FFFFFF) main surfaces, darker side faces in a medium gray-green (#9FB5AD), " +
      "small details in a deeper gray-green (#6F8780)"
    : "off-white, light gray and slate gray");
  // 블로그 글에 넣는 그림은 가로로 긴 판형이다 — 쇼츠처럼 가운데 물건 하나를 세로로 세우면
  // 글 칼럼에서 위아래로 길쭉해졌다 (10/11). 글의 삽화(가로 390 × 세로 가운데값
  // 225, 약 16:9)와 같은 판에 같은 비율로 놓이므로 16:9로 그리고, 물건 두세 개를 옆으로 늘어놓는다
  const base = (style === "papercut" ? PAPERCUT_BASE : STYLE_BASE).replace(
    "One centered subject with generous empty space around it. Square composition. ",
    wide
      ? "A small scene of two or three related objects arranged side by side along a horizontal line, low and wide, " +
          "with generous empty space above and below. Very wide landscape composition (16:9), nothing tall or stacked high. "
      : "One centered subject with generous empty space around it. Square composition. ",
  );
  const what = style === "papercut" ? "papers" : "shapes";
  // 5개 테마 시안(10/11)에서 강조색이 아닌 색과 빛 번짐·반짝임 선이 끼어들었다
  return (
    `${base}Colors: ${neutrals} ${what}, with exactly one ${t.accent} colored part on the focal object. ` +
    "No other saturated colors anywhere. No glow, no light beams, no sparkle or motion lines. Subject: "
  );
}

export function artDir(repo: string, date: string): string {
  return path.join(process.cwd(), shortsDir(repo), `${date}.art`);
}

class ModelNotFound extends Error {}

type Image = { data: Buffer; ext: "png" | "jpg" | "svg" };

async function geminiOnce(model: string, prompt: string, wide = false): Promise<Image> {
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY as string,
    },
    body: JSON.stringify({
      model,
      input: prompt,
      // Nano Banana 2.1은 JPEG만 낸다 — PNG를 달라고 하면 400 (10/11 art-try에서 확인)
      response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: wide ? "16:9" : "1:1", image_size: "1K" },
    }),
  });
  if (res.status === 404) throw new ModelNotFound(`Gemini ${model} 없음`);
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as {
    steps?: { type?: string; content?: { type?: string; data?: string }[] }[];
    usage?: { total_input_tokens?: number; total_output_tokens?: number };
  };
  if (json.usage) {
    noteUsage("art", {
      input_tokens: json.usage.total_input_tokens ?? 0,
      output_tokens: json.usage.total_output_tokens ?? 0,
    });
  }
  // 마지막 이미지 블록을 쓴다 (공식 SDK의 output_image와 같은 기준)
  const images = (json.steps ?? [])
    .flatMap((st) => st.content ?? [])
    .filter((c) => c.type === "image" && c.data);
  const b64 = images.at(-1)?.data;
  if (!b64) throw new Error("Gemini 응답에 이미지가 없습니다");
  return { data: Buffer.from(b64, "base64"), ext: "jpg" };
}

async function openaiOnce(model: string, prompt: string, transparent = false, wide = false, svg = false): Promise<Image> {
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      prompt,
      // OpenAI의 가장 넓은 판형이 3:2라 위아래를 비우게 그리고, 화면은 16:9 판에 맞춰 넣는다
      size: wide ? "1536x1024" : "1024x1024",
      // SVG는 2.6부터 낸다 (12/11 시안용). SVG는 바탕을 그리지 않으면 그대로 투명이라 background를 보내지 않는다
      output_format: svg ? "svg" : "png",
      n: 1,
      ...(transparent && !svg ? { background: "transparent" } : {}),
      // SVG는 그림을 먼저 그린 뒤 다른 모델이 벡터로 옮겨 적는다 — 그 모델을 정해 줘야 한다(없으면 400).
      // 값은 OpenAI 문서의 예시 그대로, 단순한 그림이라 생각은 low로 둔다
      ...(svg ? { svg: { model: SVG_AUTHOR, reasoning: { effort: "low" } } } : {}),
    }),
  });
  if (res.status === 404) throw new ModelNotFound(`OpenAI ${model} 없음`);
  const text = await res.text();
  // 없는 모델은 400 model_not_found로 오기도 한다
  if (!res.ok && /model_not_found|does not exist/.test(text)) throw new ModelNotFound(`OpenAI ${model} 없음`);
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text) as {
    data?: { b64_json?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  if (json.usage) {
    noteUsage("art", { input_tokens: json.usage.input_tokens ?? 0, output_tokens: json.usage.output_tokens ?? 0 });
  }
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) throw new Error("OpenAI 응답에 이미지가 없습니다");
  return { data: Buffer.from(b64, "base64"), ext: svg ? "svg" : "png" };
}

/** 한 회사 안에서 최신 모델부터 — 모델을 못 찾을 때만 다음 모델로 */
async function fromProvider(
  provider: Provider,
  prompt: string,
  transparent: boolean,
  wide = false,
  svg = false,
): Promise<Image & { model: string }> {
  // SVG는 2.6만 낸다 — 예전 모델로 넘어가 PNG를 받으면 시안 비교가 틀어진다
  const models = provider === "gemini" ? GEMINI_MODELS : svg ? OPENAI_MODELS.filter((m) => m.includes("2.6")) : OPENAI_MODELS;
  let last: unknown;
  for (const model of models) {
    try {
      const img = provider === "gemini" ? await geminiOnce(model, prompt, wide) : await openaiOnce(model, prompt, transparent, wide, svg);
      return { ...img, model };
    } catch (err) {
      last = err;
      if (!(err instanceof ModelNotFound)) throw err;
      console.warn(`[art] ${err.message} — 다음 모델로`);
    }
  }
  throw last;
}

/** 키가 있는 회사들을 정한 순서로. 한쪽이 어떤 이유로든 실패하면 다른 쪽으로 넘어간다 */
export function providerOrder(): Provider[] {
  const first: Provider = process.env.ART_PROVIDER === "gemini" ? "gemini" : "openai";
  const order: Provider[] = first === "gemini" ? ["gemini", "openai"] : ["openai", "gemini"];
  return order.filter((p) => (p === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY));
}

export async function generateImage(
  prompt: string,
  order: Provider[] = providerOrder(),
  { transparent = false, wide = false, svg = false }: { transparent?: boolean; wide?: boolean; svg?: boolean } = {},
): Promise<Image & { provider: Provider; model: string }> {
  // 투명 배경과 SVG는 OpenAI만 된다
  const usable = transparent || svg ? order.filter((p) => p === "openai") : order;
  if (usable.length === 0) throw new Error(transparent ? "투명 배경은 OPENAI_API_KEY가 있어야 합니다" : "GEMINI_API_KEY·OPENAI_API_KEY가 둘 다 없습니다");
  let last: unknown;
  for (const provider of usable) {
    try {
      const r = await fromProvider(provider, prompt, transparent, wide, svg);
      return { ...r, provider };
    } catch (err) {
      last = err;
      console.warn(`[art] ${provider} 실패 — 다른 쪽으로:`, err instanceof Error ? err.message : err);
    }
  }
  throw last;
}

/**
 * 배경이 덜 지워진 그림인가 (10/18). 투명 배경을 시켜도 가끔 뿌연 연기 같은 반투명 배경이 남는다 —
 * 거짓말 탐정 10/18 편의 초상화 두 장 그림이 회색 안개 판 위에 놓여 나갔다. 깨끗한 그림은 픽셀이 거의
 * 다 완전히 투명하거나 완전히 불투명하고, 반투명은 가장자리뿐이다. 그때 재 보니 반투명 픽셀이 문제
 * 그림은 58%, 나머지 그림은 0.2–2%, 은은한 빛 번짐이 있는 그림이 12%였다 — 25%를 넘으면 버린다.
 *
 * 둘째 기준 (12/11): 그림 둘레에 빛 번짐이 두껍게 둘린 것도 버린다. portfolio 12/10 편의 퍼즐 그림이
 * 둘레에 뿌연 테가 두껍게 둘린 채 나갔다. 테는 그림 크기만 하지 않아서 전체 칸의 25%에는 못 미친다.
 * 그래서 그림이 차지한 자리(반투명 + 불투명) 가운데 반투명 몫으로 다시 잰다. 깨끗하게 오린 그림은
 * 가장자리 한두 픽셀뿐이라 그 몫이 작다. 시험 그림으로 재 보니 깨끗하게 오린 그림 3%, 얇은 그림자 10%, 두꺼운 번짐 26%였다.
 * 15%를 넘으면 버린다. 알파는 256×256으로 줄여 센다 — 128로 줄이면 가장자리가 뭉개져 반투명 몫이 커진다.
 *
 * 셋째 기준 (12/11): 그림 뒤 그림자·흐림은 아주 옅어도 버린다. 위 두 값은 가장자리를 매끄럽게 하는
 * 반투명 한두 픽셀까지 세서 깨끗한 그림도 0이 되지 않았고(3–5%), 옅은 그림자(10%)가 15% 아래로 지나갔다.
 * 가장자리 픽셀은 불투명 픽셀 바로 옆에 붙어 있고, 그림자·흐림은 불투명 픽셀에서 떨어진 곳까지 번진다.
 * 그래서 불투명 픽셀에서 2픽셀(256 기준) 넘게 떨어진 반투명 픽셀만 따로 센다 — 깨끗한 그림은 0에 가깝다.
 * 그림이 차지한 자리의 1%를 넘으면 버린다.
 * ffmpeg으로 알파만 뽑는다 (러너에 이미 있다). 알파가 없는 그림(jpg)은 재지 않는다
 */
const HAZE_MAX = 0.25;
const HALO_MAX = 0.15;
const SPREAD_MAX = 0.01;
const SIDE = 256;
/** 가장자리로 치는 거리 — 불투명 픽셀에서 이만큼 안의 반투명은 매끄럽게 하는 가장자리다 */
const EDGE_PX = 2;

export function hazeOf(data: Buffer): { canvas: number; halo: number; spread: number } | null {
  const alpha = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", "pipe:0", "-vf", `alphaextract,scale=${SIDE}:${SIDE}`, "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"],
    { input: data, maxBuffer: 1 << 20 },
  );
  if (alpha.length !== SIDE * SIDE) return null;
  let half = 0;
  let solid = 0;
  for (const v of alpha) {
    if (v > 10 && v < 217) half++;
    else if (v >= 217) solid++;
  }
  // 불투명 픽셀 둘레 EDGE_PX 안을 가장자리로 칠하고, 그 밖에 남은 반투명을 센다
  const near = new Uint8Array(alpha.length);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      if (alpha[y * SIDE + x] < 217) continue;
      for (let dy = -EDGE_PX; dy <= EDGE_PX; dy++)
        for (let dx = -EDGE_PX; dx <= EDGE_PX; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < SIDE && xx >= 0 && xx < SIDE) near[yy * SIDE + xx] = 1;
        }
    }
  let far = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 2 && alpha[i] < 217 && !near[i]) far++;
  const body = half + solid;
  return { canvas: half / alpha.length, halo: body ? half / body : 0, spread: body ? far / body : 0 };
}

/** 실행 기록에 남기는 잰 값 — 기준을 다시 정할 때 쓴다 */
export function hazeNote(data: Buffer, ext: string): string {
  if (ext !== "png") return "";
  try {
    const h = hazeOf(data);
    return h
      ? ` 반투명 ${(h.canvas * 100).toFixed(1)}% · 가장자리 포함 ${(h.halo * 100).toFixed(1)}% · 그림자·흐림 ${(h.spread * 100).toFixed(1)}%`
      : "";
  } catch {
    return "";
  }
}

export function hazyBackground(data: Buffer, ext: string): boolean {
  if (ext !== "png") return false;
  try {
    const h = hazeOf(data);
    return !!h && (h.canvas > HAZE_MAX || h.halo > HALO_MAX || h.spread > SPREAD_MAX);
  } catch {
    // 잴 수 없으면 막지 않는다 — 예전처럼 쓴다
    return false;
  }
}

export async function generateArt(repo: string, date: string): Promise<void> {
  if (providerOrder().length === 0) {
    console.log("[art] 이미지 API 키 없음 — 그래픽 없이 진행");
    return;
  }
  const script: ShortsScript = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), shortsJsonPath(repo, date)), "utf8"),
  );
  // 타이틀(훅)에는 그래픽을 넣지 않는다 — next 장면 전용
  // 하나를 크게 보여 줄 문장마다 (10/11 — 예전엔 "다음 할 것"에만). 제 카드가 있는 장면과,
  // 화면·다이어그램을 고른 문장은 그쪽이 이기므로 만들지 않는다 (돈만 든다)
  const targets = script.lines
    .map((l, index) => ({ l, index }))
    .filter(
      ({ l }) =>
        l.art && !["hook", "end", "fail"].includes(l.scene) && !l.diagram && !l.capture?.shot && !l.screen && !l.find,
    );
  if (targets.length === 0) {
    console.log("[art] 대본에 art 묘사가 없음 — 건너뜀");
    return;
  }
  const dir = artDir(repo, date);
  fs.mkdirSync(dir, { recursive: true });
  const theme = script.theme ?? "terminal";
  const style: ArtStyle = process.env.ART_STYLE === "papercut" ? "papercut" : "flat";
  const index = await loadArtIndex();
  let added = false;
  // 이번 실행이 더하고 지운 것만 따로 적어 두었다가, 저장할 때 목록을 새로 받아 거기에 얹는다
  const putHere: ArtEntry[] = [];
  const goneHere = new Set<string>();
  // 이 편에서 이미 쓴 그림 — 한 편 안에서는 같은 그림을 두 번 쓰지 않는다 (12/10). 비슷하면 다시 쓰는
  // 목록에는 방금 이 편에서 그린 그림도 들어가서, 묘사가 비슷한 다음 문장이 그 그림을 그대로 받아
  // 같은 그림이 한 편에 두 번 나왔다
  const usedHere = new Set<string>();
  // 바로 앞 문장과 묘사가 같은 그림 — 렌더는 앞 장면을 이어 두고 이 문장의 그림을 쓰지 않는다(ShipIt
  // buildSegments). 그런데도 새로 그리면 돈만 들고, 같은 묘사라 id가 같아 앞 그림을 덮어써서 다시 만들
  // 때마다 또 그렸다 (12/11 — 다섯 편을 다시 렌더하자 6장을 새로 그렸다). 앞 문장의 파일을 그대로 쓴다
  let prevDone: { lineIndex: number; art: string; file: string } | null = null;
  for (const { l, index: lineIndex } of targets) {
    const name = `line-${lineIndex}`;
    const art = l.art as string;
    if (prevDone && prevDone.lineIndex === lineIndex - 1 && prevDone.art === art) {
      const ext = path.extname(prevDone.file);
      fs.copyFileSync(path.join(dir, prevDone.file), path.join(dir, `${name}${ext}`));
      console.log(`[art] ${name}${ext} 앞 문장과 같은 그림이라 이어 씀`);
      prevDone = { lineIndex, art, file: `${name}${ext}` };
      continue;
    }
    // 비슷한 그림을 이미 만들었으면 그것을 다시 쓴다 — 같은 테마·그림체에서 묘사의 단어가 많이 겹치면
    const hit = findSimilarArt(index.filter((e) => !usedHere.has(e.id)), theme, style, art);
    if (hit) {
      const data = await blobGet(`${ART_DIR}/${hit.entry.id}.${hit.entry.ext}`);
      if (data && hazyBackground(data, hit.entry.ext)) {
        // 흐림·번짐으로 뭉그러진 그림은 다시 쓰지 않을 뿐 아니라 목록과 Blob에서 지운다 (12/11) —
        // 목록에 남겨 두면 다음 편도 같은 그림을 골랐다가 또 버리고, 검사 기준이 느슨하던 때
        // 만든 그림이 계속 후보로 남는다
        console.warn(`[art] ${name} 다시 쓰려던 그림이 흐릿해 지우고 새로 그립니다 —${hazeNote(data, hit.entry.ext)}`);
        const at = index.findIndex((e) => e.id === hit.entry.id);
        if (at >= 0) index.splice(at, 1);
        goneHere.add(hit.entry.id);
        await blobDel(`${ART_DIR}/${hit.entry.id}.${hit.entry.ext}`);
        added = true;
      } else if (data) {
        fs.writeFileSync(path.join(dir, `${name}.${hit.entry.ext}`), data);
        usedHere.add(hit.entry.id);
        prevDone = { lineIndex, art, file: `${name}.${hit.entry.ext}` };
        console.log(`[art] ${name}.${hit.entry.ext} 비슷한 그림을 다시 씀 (단어 겹침 ${hit.score.toFixed(2)}${hazeNote(data, hit.entry.ext)})`);
        continue;
      }
    }
    try {
      let r = await generateImage(styleFor(theme) + art, undefined, { transparent: true });
      // 배경이 덜 지워졌으면 한 번 더 그린다. 두 번째도 그러면 그 문장은 함께 고른 아이콘·모티프로 간다
      if (hazyBackground(r.data, r.ext)) {
        console.warn(`[art] ${name} 배경이 덜 지워져 한 번 더 그립니다 —${hazeNote(r.data, r.ext)}`);
        r = await generateImage(styleFor(theme) + art, undefined, { transparent: true });
        if (hazyBackground(r.data, r.ext)) throw new Error("두 번 그려도 배경이 덜 지워졌습니다");
      }
      fs.writeFileSync(path.join(dir, `${name}.${r.ext}`), r.data);
      prevDone = { lineIndex, art, file: `${name}.${r.ext}` };
      console.log(`[art] ${name}.${r.ext} 생성 (${r.provider} ${r.model}${hazeNote(r.data, r.ext)})`);
      const id = createHash("sha256").update(`${theme}|${style}|${art}`).digest("hex").slice(0, 16);
      usedHere.add(id);
      await blobPut(`${ART_DIR}/${id}.${r.ext}`, r.data);
      // 같은 묘사로 다시 그린 그림은 같은 id라 Blob 파일을 덮어쓴다 — 목록에도 한 줄만 남긴다
      const at = index.findIndex((e) => e.id === id);
      if (at >= 0) index.splice(at, 1);
      const entry: ArtEntry = { id, ext: r.ext, theme, style, art, palette: paletteOf(theme) };
      index.push(entry);
      putHere.push(entry);
      goneHere.delete(id);
      added = true;
    } catch (err) {
      // 그 문장은 함께 고른 아이콘·모티프로 간다
      console.warn(`[art] ${name} 생성 실패 — 그 문장은 아이콘·모티프로:`, err instanceof Error ? err.message : err);
    }
  }
  if (added) {
    // 처음 받은 목록을 그대로 덮어쓰면, 그사이 다른 실행(밤 발행과 다시 만들기는 따로 돈다)이 올린
    // 그림이 목록에서 빠져 다음 실행이 같은 그림을 또 그린다 — 목록을 새로 받아 이번에 바뀐 줄만 얹는다
    const fresh = (await loadArtIndex()).filter(
      (e) => !goneHere.has(e.id) && !putHere.some((p) => p.id === e.id),
    );
    await blobPut(ART_INDEX, JSON.stringify([...fresh, ...putHere]));
  }
}

/**
 * 만든 그림 목록 — Blob에 그림과 함께 둔다. 쇼츠 그림은 한 장에 돈이 들고, 대본은 비슷한 장면을
 * 자주 쓴다(돋보기, 문 앞의 경비, 쌓인 서류…). 비슷하면 다시 쓰자고 했다 (10/11).
 */
const ART_DIR = "shorts/art";
const ART_INDEX = `${ART_DIR}/index.json`;
type ArtEntry = { id: string; ext: string; theme: string; style: ArtStyle; art: string; palette?: number };

/**
 * 그림 색 규칙의 판. 밝은 테마 색을 10/17에 회색에서 흰 면 + 옅은 강조색 그림자로 바꿨다 — 그 전에 만든
 * 회색 그림을 "비슷하다"고 다시 쓰면 바꾼 색이 나오지 않는다. 판이 다른 그림은 다시 쓰지 않는다
 */
function paletteOf(theme: string): number {
  // 밝은 테마는 12/11에 그림자 면 색을 바꿨다(옅은 민트 → 짙은 회녹색) — 그 전 그림은 다시 쓰지 않는다
  return THEME_PAPER[theme]?.light ? 3 : 1;
}

/**
 * 그림 목록에서 ids의 그림을 지운다 — 파일과 목록의 줄(그림 설명이 적혀 있다) 둘 다. 지운 개수.
 * 목록은 고정 주소의 공개 파일이라, 내린 글의 그림 설명이 거기 남아 있으면 그대로 읽힌다 (10/23).
 * 다음 대본이 비슷한 장면을 고를 때 그 그림을 다시 쓰는 일도 막는다.
 */
export async function purgeArt(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const index = await loadArtIndex();
  const gone = index.filter((e) => ids.includes(e.id));
  for (const e of gone) await blobDel(`${ART_DIR}/${e.id}.${e.ext}`);
  if (gone.length) await blobPut(ART_INDEX, JSON.stringify(index.filter((e) => !ids.includes(e.id))));
  return gone.length;
}

async function loadArtIndex(): Promise<ArtEntry[]> {
  const raw = await blobGet(ART_INDEX);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw.toString("utf8"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** 뜻이 없는 단어는 빼고 센다 — "a", "the", "on"이 겹친다고 비슷한 그림이 아니다 */
const STOP = new Set(
  "a an the of on in at to by for from with and or its their his her into onto over under beside next small single one two three side".split(" "),
);
export function artWords(art: string): Set<string> {
  return new Set(
    art
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .map((w) => w.replace(/(ies)$/, "y").replace(/([^s])s$/, "$1"))
      .filter((w) => w.length > 1 && !STOP.has(w)),
  );
}

/** 단어 겹침(자카드) 이 값 이상이면 같은 그림으로 친다 */
const SIMILAR_AT = 0.6;

export function findSimilarArt(
  index: ArtEntry[],
  theme: string,
  style: ArtStyle,
  art: string,
): { entry: ArtEntry; score: number } | null {
  const a = artWords(art);
  let best: { entry: ArtEntry; score: number } | null = null;
  for (const e of index) {
    if (e.theme !== theme || e.style !== style || (e.palette ?? 1) !== paletteOf(theme)) continue;
    const b = artWords(e.art);
    let both = 0;
    for (const w of a) if (b.has(w)) both++;
    const score = both / (a.size + b.size - both || 1);
    if (score >= SIMILAR_AT && (!best || score > best.score)) best = { entry: e, score };
  }
  return best;
}

if (process.argv[1]?.endsWith("art.ts") && process.argv[2] === "--try") {
  // 한 장만 만들어 본다 — 키·모델 이름이 맞는지 확인할 때
  const prompt = process.argv[3] ?? "a small lighthouse on a calm sea at night";
  const only = process.argv[4] as Provider | undefined;
  generateImage(styleFor() + prompt, only ? [only] : undefined)
    .then((r) => {
      const out = path.join(process.cwd(), `art-try-${r.provider}.${r.ext}`);
      fs.writeFileSync(out, r.data);
      console.log(`${r.provider} ${r.model} → ${out}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
} else if (process.argv[1]?.endsWith("art.ts")) {
  const [repo, date] = process.argv.slice(2);
  if (!repo || !date) {
    console.error("사용: npx tsx scripts/art.ts <repo> <date>");
    process.exit(1);
  }
  generateArt(repo, date).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
