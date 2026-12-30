/**
 * capture.ts — 문장이 말하는 화면을 실제 사이트에서 찍는다.
 *
 * 말하는 글자를 화면에서 찾아 그것이 든 카드와 이웃을 자르지 않고 담는다(scripts/capture-page.js). 글자가 화면에
 * 없거나 여러 곳에 있으면 찍지 않고 이유를 돌려준다 — 엉뚱한 화면이 나가는 것보다 그림으로 대신하는 편이 낫다.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { CAPTURE_AREA, type CaptureFrame, type CaptureMark, type LineCapture } from "./capture-types";
import type { ShortsLine } from "./shorts-types";
import sharp from "sharp";
import type { StageCrop, StageItem } from "./stage-plan";

const PAGE_CODE = fs.readFileSync(path.join(__dirname, "capture-page.js"), "utf8");
/** 폰 폭과, 두 칸 배치를 보일 때의 폭 */
const NARROW = 390;
const WIDE = 720;
/** 영상에서 최대 2배쯤 키워 보이므로 그보다 촘촘히 찍는다 */
const SCALE = 4;
const RATIO_MAX = CAPTURE_AREA.h / CAPTURE_AREA.w;
/** 너무 납작하면 틀 위아래가 비므로 이웃을 더 담는다 */
const RATIO_MIN = 0.8;

export interface CaptureJob {
  capture: LineCapture;
  /** 사이트 주소 */
  base: string;
  /** 화면의 시계를 이 시각에 맞춘다 — 지난 화면을 다시 찍을 때만 */
  now?: string;
  /** 이웃을 더하지 않고 첫 표시가 든 카드만 오려 낸다 — 무대에 놓는 조각. 둘째 표시는 그 안에서 표시할 글자다 */
  crop?: boolean;
}

type Lang = "ko" | "en";
type Opened = { page: Page; run: <T>(fn: () => Promise<T>) => Promise<T> };
type Framed = { problems: string[] } | { clip: { x: number; y: number; w: number; h: number }; marks: CaptureFrame["marks"] };

/**
 * 사이트 화면을 열어 두고 찍는 쪽. 대본 하나를 쓰는 동안 화면 목록을 읽고, 찍고, 다시 쓴 뒤 또 찍는데 그때마다
 * 새로 열면 같은 사이트에 수십 번 접속하게 된다. 한 번 연 화면은 close()까지 다시 쓴다.
 */
export class Capturer {
  private browser?: Promise<Browser>;
  private pages = new Map<string, Promise<Opened | null>>();
  private queue: Promise<unknown>[] = [Promise.resolve(), Promise.resolve()];
  private turn = 0;

  /** 한 번에 둘까지만 연다 — 사이트에 요청을 몰아 보내지 않는다 */
  private open(job: { base: string; path: string; wide?: boolean; now?: string }, lang: Lang): Promise<Opened | null> {
    const key = JSON.stringify([job.base, job.path, !!job.wide, job.now, lang]);
    const had = this.pages.get(key);
    if (had) return had;
    const slot = this.turn++ % this.queue.length;
    const made = this.queue[slot].then(async () => {
      const first = await this.load(job, lang).catch(() => null);
      if (first) return first;
      // 잠깐 난 실패일 수 있어 조금 쉬고 한 번 더 연다
      await new Promise((r) => setTimeout(r, 4_000));
      return this.load(job, lang).catch(() => null);
    });
    this.queue[slot] = made;
    this.pages.set(key, made);
    return made;
  }

  private async load(job: { base: string; path: string; wide?: boolean; now?: string }, lang: Lang): Promise<Opened | null> {
    this.browser ??= chromium.launch();
    const ctx = await (await this.browser).newContext({
      viewport: { width: job.wide ? WIDE : NARROW, height: 900 },
      deviceScaleFactor: SCALE,
      locale: lang === "en" ? "en-US" : "ko-KR",
      timezoneId: "Asia/Seoul",
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    if (job.now) await page.clock.setFixedTime(new Date(job.now));
    // 캡처는 읽기만 한다 — 서버에 쓰는 요청은 보내지 않는다
    await page.route("**/*", (r) => (["GET", "HEAD", "OPTIONS"].includes(r.request().method()) ? r.continue() : r.abort()));
    // 사이트가 언어를 저장해 두는 자리 — 녹화(record.ts)와 같은 방법이다
    await page.addInitScript((l) => {
      try {
        localStorage.setItem("vibelog-lang", l);
        localStorage.setItem("lang", l);
      } catch {
        // 저장소를 막은 사이트는 브라우저 언어만 따른다
      }
    }, lang);
    const res = await page.goto(new URL(job.path, job.base).toString(), { waitUntil: "load", timeout: 30_000 });
    // 접속 확인이나 오류 화면은 찍지 않는다
    if (!res?.ok() || !(res.headers()["content-type"] ?? "").includes("html")) {
      await ctx.close();
      return null;
    }
    await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
    // 화면을 한 번 끝까지 내려 늦게 그리는 것(그림, 스크롤에 맞춰 나타나는 칸)을 불러온다
    await page.evaluate(async () => {
      for (let y = 0; y < Math.min(document.body.scrollHeight, 12_000); y += 700) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
      scrollTo(0, 0);
      await document.fonts.ready;
    });
    await page.waitForTimeout(500);
    await page.evaluate(PAGE_CODE);
    await page.evaluate("window.__cap.settle()");
    // 같은 화면을 여러 일이 함께 쓰지 않게 차례로 돌린다
    let last: Promise<unknown> = Promise.resolve();
    return {
      page,
      run: (fn) => {
        const p = last.then(fn);
        last = p.catch(() => {});
        return p;
      },
    };
  }

  /** 화면에 보이는 글자를 카드와 줄 단위로 — 대본이 가리킬 글자를 고르는 근거. 못 연 화면은 빈 목록이다 */
  async outline(base: string, path: string, lang: Lang, max: number): Promise<string[]> {
    const o = await this.open({ base, path }, lang);
    if (!o) return [];
    return o.run(() => o.page.evaluate(`window.__cap.outline(${max})`) as Promise<string[]>).catch(() => []);
  }

  /**
   * 캡처들을 두 언어로 찍는다. 이어진 문장이 같은 화면을 가리키면 가능한 한 한 장에 담아, 화면이 바뀌지 않고
   * 가리키는 곳만 옮겨 가게 한다. 돌려주는 값은 못 찍은 캡처의 이유이고, 찍은 캡처에는 shot이 채워진다.
   */
  async shoot(jobs: Map<number, CaptureJob>, outDir: string, log: (s: string) => void = () => {}): Promise<Map<number, string[]>> {
    const bad = new Map<number, string[]>();
    const add = (i: number, probs: string[]) => bad.set(i, [...new Set([...(bad.get(i) ?? []), ...probs])]);
    fs.mkdirSync(outDir, { recursive: true });
    const keyOf = (j: CaptureJob) => JSON.stringify([j.base, j.capture.path, !!j.capture.wide, j.now, !!j.crop]);
    const groups = new Map<string, number[]>();
    for (const [i, j] of jobs) groups.set(keyOf(j), [...(groups.get(keyOf(j)) ?? []), i]);
    const shots = new Map<number, Partial<Record<Lang, CaptureFrame>>>();

    const one = async (ids: number[], lang: Lang) => {
      const job = jobs.get(ids[0])!;
      const o = await this.open({ base: job.base, path: job.capture.path, wide: job.capture.wide, now: job.now }, lang);
      if (!o) {
        for (const i of ids) add(i, ["화면을 열지 못함"]);
        return;
      }
      await o.run(async () => {
        const frameOf = (marks: CaptureMark[]) =>
          o.page.evaluate(([m, x]) => (window as unknown as { __cap: { frame: (m: unknown, x: unknown) => unknown } }).__cap.frame(m, x), [
            marks,
            { ratioMin: RATIO_MIN, ratioMax: RATIO_MAX, margin: 10, growMax: 2.4, crop: !!job.crop, cropMax: 1.2 },
          ] as const) as Promise<Framed>;
        const ok: { i: number; marks: CaptureMark[]; f: Extract<Framed, { clip: unknown }> }[] = [];
        for (const i of ids) {
          const own = jobs.get(i)!.capture.marks;
          let marks = lang === "en" ? own.map(english) : own;
          let f = await frameOf(marks);
          // 영어 화면이 없는 사이트는 한국어 글자로 찾는다
          if ("problems" in f && lang === "en") {
            const same = await frameOf(own);
            if (!("problems" in same)) [f, marks] = [same, own];
          }
          if ("problems" in f) add(i, f.problems.map((p) => (lang === "en" ? `영어 화면: ${p}` : p)));
          else ok.push({ i, marks, f });
        }
        for (let k = 0; k < ok.length; ) {
          // 바로 이어진 문장끼리 한 장에 담기는 데까지 묶는다
          let end = k + 1;
          let joint = ok[k].f;
          while (!job.crop && end < ok.length && ok[end].i === ok[end - 1].i + 1) {
            const f = await frameOf(ok.slice(k, end + 1).flatMap((x) => x.marks));
            if ("problems" in f) break;
            joint = f;
            end++;
          }
          const name = `${ok[k].i}.${lang}.png`;
          const c = joint.clip;
          await o.page.screenshot({ path: path.join(outDir, name), fullPage: true, clip: { x: c.x, y: c.y, width: c.w, height: c.h } });
          await centerInk(path.join(outDir, name), joint.marks);
          let at = 0;
          for (const x of ok.slice(k, end)) {
            shots.set(x.i, { ...shots.get(x.i), [lang]: { img: name, w: c.w, h: c.h, marks: joint.marks.slice(at, at + x.marks.length) } });
            at += x.marks.length;
          }
          log(`${lang} #${ok.slice(k, end).map((x) => x.i).join(", #")} ${Math.round(c.w)}×${Math.round(c.h)}`);
          k = end;
        }
      }).catch(() => {
        for (const i of ids) add(i, ["화면을 찍지 못함"]);
      });
    };
    await Promise.all([...groups.values()].flatMap((ids) => [one(ids, "ko"), one(ids, "en")]));
    for (const [i, j] of jobs) {
      const s = shots.get(i);
      if (s?.ko && s.en && !bad.has(i)) j.capture.shot = { ko: s.ko, en: s.en };
      else delete j.capture.shot;
    }
    return bad;
  }

  async close(): Promise<void> {
    await Promise.allSettled(this.pages.values());
    await (await this.browser?.catch(() => undefined))?.close();
  }
}

/**
 * 글자 표시를 찍힌 그림에 맞춰 옮긴다. 브라우저가 글자를 화면 픽셀에 맞춰 그리느라 계산한 자리와 1px 안쪽으로
 * 어긋나는데, 여섯 배쯤 키워 보여 주면 위아래 여백이 다르게 보인다 (12/31). 그림에서 칠해진 줄을 찾아 가운데에 둔다.
 */
async function centerInk(file: string, marks: CaptureFrame["marks"]): Promise<void> {
  const texts = marks.filter((m) => m.text && m.pad);
  if (!texts.length) return;
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => [0, 1, 2].map((c) => data[(y * info.width + x) * info.channels + c]);
  for (const m of texts) {
    // 옆 글자가 끼지 않게 글자 폭 안에서만 본다
    const [l, r] = [Math.ceil((m.x + m.pad! - 0.5) * SCALE), Math.floor((m.x + m.w - m.pad! + 0.5) * SCALE)];
    const [t, b] = [Math.max(0, Math.round(m.y * SCALE)), Math.min(info.height, Math.round((m.y + m.h) * SCALE))];
    const back = px(Math.max(0, l), t);
    const rows: number[] = [];
    for (let y = t; y < b; y++) {
      for (let x = Math.max(0, l); x < Math.min(info.width, r); x++) {
        if (px(x, y).reduce((s, v, c) => s + Math.abs(v - back[c]), 0) > 90) {
          rows.push(y);
          break;
        }
      }
    }
    if (!rows.length) continue;
    const move = (rows[0] + rows[rows.length - 1] + 1) / 2 / SCALE - (m.y + m.h / 2);
    if (Math.abs(move) < 1.5) m.y += move;
  }
}

const english = (m: CaptureMark): CaptureMark => ({ ...m, find: m.findEn || m.find, ...(m.in ? { in: m.inEn || m.in } : {}) });

/** 무대 조각의 번호 — 문장 캡처의 번호와 겹치지 않게 띄운다 */
const pieceId = (line: number, item: number) => 1000 + line * 10 + item;
const pieceMarks = (s: NonNullable<StageItem["src"]>): CaptureMark[] => [
  { find: s.find, findEn: s.findEn, box: true },
  ...(s.mark ? [{ find: s.mark, findEn: s.markEn, in: s.find, inEn: s.findEn }] : []),
];

/**
 * 대본 한 편의 캡처와 무대 조각을 찍어 대본에 채운다. 찍힌 문장은 무대를 뺀다 — 화면은 하나만 맡는다.
 * 못 찍은 문장의 이유를 돌려준다. 무대 조각을 못 찍으면 이름을 적은 글자 카드로 바꾼다.
 */
export async function shootLines(cam: Capturer, lines: ShortsLine[], base: string, outDir: string): Promise<Map<number, string[]>> {
  const jobs = new Map<number, CaptureJob>();
  lines.forEach((l, i) => l.capture && jobs.set(i, { base, capture: l.capture }));
  lines.forEach((l, i) =>
    l.stage?.items.forEach((it, j) => {
      if (!l.capture && it.src) jobs.set(pieceId(i, j), { base, crop: true, capture: { path: it.src.path, marks: pieceMarks(it.src) } });
    }),
  );
  if (!jobs.size) return new Map();
  fs.rmSync(outDir, { recursive: true, force: true });
  const bad = await cam.shoot(jobs, outDir, (s) => console.log(`[capture] ${s}`));
  lines.forEach((l, i) => {
    if (l.capture?.shot) delete l.stage;
    l.stage?.items.forEach((it, j) => {
      const shot = jobs.get(pieceId(i, j))?.capture.shot;
      const crop = (f: CaptureFrame): StageCrop => {
        const m = f.marks[0];
        return { img: f.img, iw: f.w, x: 0, y: 0, w: f.w, h: f.h, ...(m ? { spot: { x: m.x, y: m.y, w: m.w, h: m.h, to: m.to, row: !m.text, pad: m.pad, bg: m.bg } } : {}) };
      };
      if (it.kind !== "shot") return;
      if (shot) Object.assign(it, { crop: crop(shot.ko), cropEn: crop(shot.en) });
      else {
        it.kind = "card";
        delete it.src;
      }
    });
  });
  return new Map([...bad].filter(([i]) => i < 1000));
}

/** 대본에 든 그림 자리 모두 — 주소를 바꿔 적을 때 쓴다 */
function images(lines: ShortsLine[]): { img: string }[] {
  return lines.flatMap((l) => [
    ...(l.capture?.shot ? [l.capture.shot.ko, l.capture.shot.en] : []),
    ...(l.stage?.items ?? []).flatMap((it) => [it.crop, it.cropEn].filter((c): c is StageCrop => !!c)),
  ]);
}

/**
 * 찍은 그림을 Blob에 올리고 대본에 주소를 적는다. 다시 만들기가 그날 찍은 화면을 그대로 쓰게 하려는 것이다.
 * Blob이 없으면 영상 폴더에 두고 그 자리 이름을 적는다.
 */
export async function storeCaptures(lines: ShortsLine[], dir: string, key: string): Promise<void> {
  const stamp = Date.now().toString(36);
  const done = new Map<string, string>();
  for (const o of images(lines)) {
    if (/^https?:/.test(o.img) || o.img.includes("/")) continue;
    let to = done.get(o.img);
    if (!to) {
      const file = path.join(dir, o.img);
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        const { put } = await import("@vercel/blob");
        to = (await put(`shorts/${key}.${stamp}.cap/${o.img}`, fs.readFileSync(file), { access: "public", addRandomSuffix: false, allowOverwrite: true })).url;
      } else {
        to = `cap/${key.replace(/\//g, "-")}-${o.img}`;
        fs.mkdirSync(path.join("video", "public", "cap"), { recursive: true });
        fs.copyFileSync(file, path.join("video", "public", to));
      }
      done.set(o.img, to);
    }
    o.img = to;
  }
}

/** 렌더가 쓸 그림을 영상 폴더로 받아 둔다 — 프레임마다 내려받다 한 장이 늦어 렌더가 멈추지 않게 */
export async function localCaptures(lines: ShortsLine[], publicDir: string): Promise<void> {
  const done = new Map<string, string>();
  for (const o of images(lines)) {
    if (!/^https?:/.test(o.img)) continue;
    let to = done.get(o.img);
    if (!to) {
      to = `cap/${new URL(o.img).pathname.split("/").slice(-2).join("-")}`;
      const file = path.join(publicDir, to);
      if (!fs.existsSync(file)) {
        const res = await fetch(o.img, { signal: AbortSignal.timeout(30_000) });
        if (!res.ok) throw new Error(`캡처를 받지 못했습니다 (${res.status})`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      }
      done.set(o.img, to);
    }
    o.img = to;
  }
}
