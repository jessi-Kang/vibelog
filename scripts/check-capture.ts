/**
 * check-capture.ts — 쇼츠 캡처 검사기. 고정 화면 한 장을 띄워 두고 찍는 범위, 가리키는 자리, 못 찍는 경우를 본다.
 * 사이트에 접속하지 않고 모델도 부르지 않아 비용이 없다. scripts/capture*.ts·capture-page.js를 고치면 커밋 전에 돈다.
 *
 * 사용: npx tsx scripts/check-capture.ts
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Capturer, shootLines } from "./capture";
import { CAPTURE_AREA, captureNeeds, validCapture } from "./capture-types";
import { captureMix } from "./script";
import type { ShortsLine } from "./shorts-types";

const card = (name: string, kind: string, day: string) =>
  `<a class="card" href="#"><b>${name}</b><i>${kind}</i><p>${name}에 대한 설명 문장이 두 줄쯤 이어집니다. 이 문장은 칸을 채웁니다.</p><small>${day}</small></a>`;
const PAGE = `<!doctype html><html><body><nav><a href="/">채널</a></nav><h2>만들고 있는 것</h2>
${card("바이브 로그", "프로젝트", "오늘")}${card("스터디노트", "채널", "어제")}${card("더스크게이트", "프로젝트", "3일 전")}
<ul class="list"><li class="row"><b>쉬는 하나</b><i>8일 전</i></li><li class="row"><b>쉬는 둘</b><i>9일 전</i></li><li class="row"><b>쉬는 셋</b><i>2주 전</i></li></ul>
<div style="height:1600px"></div>${card("맨 아래 카드", "실험실", "9주 전")}
<style>body{margin:0;padding:16px;font:15px/1.6 sans-serif;background:#0b0e13;color:#fff}.card{display:block;margin:0 0 14px;padding:18px;border:1px solid #333;border-radius:12px;background:#151a22;color:#fff}i{float:right}.list{margin:0;padding:0;list-style:none;border:1px solid #333;border-radius:12px;background:#151a22}.row{display:block;padding:12px 18px;border-top:1px solid #333}</style></body></html>`;

const line = (scene: ShortsLine["scene"], extra: Partial<ShortsLine> = {}): ShortsLine =>
  ({ scene, ko: "문장", en: "line", keywords: [], keywordsEn: [], ...extra }) as ShortsLine;

let failed = 0;
const ok = (name: string, pass: boolean, got?: unknown) => {
  if (pass) return;
  failed++;
  console.error(`✗ ${name}`, got ?? "");
};

async function main() {
  const server = http.createServer((q, r) => {
    r.writeHead(q.url === "/" ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    r.end(PAGE);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "capture-"));
  const cam = new Capturer();
  const to = (p: string) => (p === "/" || p === "/none" ? p : null);
  const cap = (marks: object[], p = "/") => validCapture({ path: p, marks }, to);
  try {
    const list = await cam.outline(base, "/", "ko", 20);
    ok("화면 목록에 카드가 나온다", list.filter((x) => x.startsWith("[카드]")).length === 5, list);
    ok("메뉴는 목록에서 빠진다", !list.some((x) => x === "채널"), list);

    const lines = [
      line("build", { capture: cap([{ find: "오늘", in: "바이브 로그" }]) }),
      line("build", { capture: cap([{ find: "스터디노트", box: true }]), stage: { items: [], beats: [] } }),
      line("build", { capture: cap([{ find: "없는 글자" }]) }),
      line("build", { capture: cap([{ find: "프로젝트" }]) }),
      line("build", { capture: cap([{ find: "바이브 로그", box: true }, { find: "맨 아래 카드", box: true }]) }),
      line("build", { capture: cap([{ find: "오늘" }], "/none") }),
      line("build", { stage: { items: [{ id: "a", kind: "shot", label: "가", src: { path: "/", find: "더스크게이트" } }, { id: "b", kind: "shot", label: "나", src: { path: "/", find: "없는 카드" } }, { id: "c", kind: "shot", label: "다", src: { path: "/", find: "쉬는 둘" } }, { id: "d", kind: "shot", label: "라", src: { path: "/", find: "스터디노트", mark: "어제" } }], beats: [] } }),
    ];
    const bad = await shootLines(cam, lines, base, dir);
    const [a, b] = [lines[0].capture?.shot?.ko, lines[1].capture?.shot?.ko];
    ok("이어진 두 문장이 한 장에 담긴다", !!a && a.img === b?.img, [a, b]);
    ok("찍은 문장은 무대를 뺀다", !lines[1].stage);
    ok("영어 글자가 없으면 한국어로 찾는다", !!lines[0].capture?.shot?.en);
    for (const f of [a, b]) {
      if (!f) continue;
      ok("캡처가 영상 자리 비율을 넘지 않는다", f.h / f.w <= CAPTURE_AREA.h / CAPTURE_AREA.w + 0.01, f);
      for (const m of f.marks) {
        ok("가리킨 자리가 캡처 안에 있다", [m, m.to].every((r) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= f.w + 0.5 && r.y + r.h <= f.h + 0.5), m);
      }
    }
    ok("카드를 가리키면 카드 폭이다", !!b && b.marks[0].w > b.w * 0.8, b?.marks);
    ok("없는 글자는 이유와 함께 못 찍는다", !!bad.get(2)?.length && !lines[2].capture?.shot, bad.get(2));
    ok("여러 곳에 있는 글자는 못 찍는다", !!bad.get(3)?.length, bad.get(3));
    ok("멀리 떨어진 카드 둘은 못 찍는다", !!bad.get(4)?.length, bad.get(4));
    ok("열리지 않는 화면은 못 찍는다", !!bad.get(5)?.length, bad.get(5));
    const items = lines[6].stage!.items;
    ok("무대 조각을 오려 낸다", !!items[0].crop && !!items[0].cropEn, items[0]);
    const { crop: list3 } = items[2], { crop: day } = items[3];
    ok("목록의 한 줄은 목록째 오린다", !!list3?.spot?.row && list3.h > list3.spot.h * 2.5, list3);
    ok("고른 줄은 목록의 가운데 줄이다", !!list3?.spot && Math.abs(list3.spot.y + list3.spot.h / 2 - list3.h / 2) < 4, list3);
    ok("카드 안에서 켤 글자의 자리를 잰다", !!day?.spot && !day.spot.row && day.spot.w < day.w / 2, day);
    const to2 = day?.spot?.to;
    ok("커진 글자가 카드 테두리에 닿지 않는다", !!day && !!to2 && to2.x >= 7 && to2.y >= 7 && to2.x + to2.w <= day.w - 7 && to2.y + to2.h <= day.h - 7, day);
    const two = [line("build", { capture: cap([{ find: "오늘" }, { find: "어제" }]) })];
    await shootLines(cam, two, base, dir);
    const pair = two[0].capture?.shot?.ko?.marks ?? [];
    ok("한 화면의 글자는 같은 배율로 커진다", pair.length === 2 && Math.abs(pair[0].to.w / pair[0].w - pair[1].to.w / pair[1].w) < 0.02, pair);
    ok("못 오린 조각은 글자 카드가 된다", items[1].kind === "card" && !items[1].src, items[1]);
  } finally {
    await cam.close();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  ok("목록에 없는 경로는 받지 않는다", !cap([{ find: "오늘" }], "/admin"));
  ok("가리킬 글자가 없으면 받지 않는다", !cap([]));
  const c = line("build", { capture: { path: "/", marks: [] } });
  const s = line("build");
  ok("캡처 없는 편을 찾는다", captureMix([line("hook"), s, s, s, s]) === "none");
  ok("캡처뿐인 편을 찾는다", captureMix([line("hook"), c, c, c, c]) === "all");
  ok("섞인 편은 지나간다", captureMix([line("hook"), c, s, c, s]) === null);
  ok("늦게 말한 단어까지 기다린다", captureNeeds(0, 3, 2) > captureNeeds(0, undefined, 2));
  if (failed) process.exit(1);
  console.log("캡처 검사 통과");
}

void main();
