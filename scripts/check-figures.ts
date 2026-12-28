/**
 * 글 삽화 검사기 — `npx tsx scripts/check-figures.ts`
 *
 * 두 가지를 본다.
 *   ① content/ 에 저장된 삽화가 지금 규칙을 지키는지 (손으로 고쳤거나 옛
 *      형식이 남아 있어도 화면에 나가기 전에 잡는다)
 *   ② 허용 목록이 여전히 무는지 — 고정된 공격 입력을 매번 다시 먹인다.
 *      규칙을 느슨하게 고치면 여기서 바로 드러난다.
 *
 * 브라우저가 필요한 검사(넘침·겹침·대비·좁은 화면 글자 크기)는 여기 없다.
 * 그건 렌더해서 재야 하므로 QA 스킬의 qa-render가 본다 (.claude/skills/qa).
 *
 * 파일을 읽으므로 **figure-types.ts가 아니라 여기에** 둔다 — figure-types는
 * 브라우저로 번들되는 코드가 가져가므로 node 전용 모듈이 들어가면 안 된다.
 */
import { splitHeading } from "../lib/content";
import fs from "node:fs";
import path from "node:path";
import {
  FigError,
  checkRoot,
  figureText,
  inventedNumbers,
  splitParas,
  toFigure,
  type FigNode,
  type PostFigure,
  FIG_SECTIONS,
  captionEchoesBody,
} from "./figure-types";
import { figureStyleHits, nodeTexts, parseFigureReply } from "./figures";
import { alignFigure, OPTICAL_MID } from "./figure-align";
import { evenMargins } from "./figure-margin";

const ROOT = process.cwd();
const DEVLOG = path.join(ROOT, "content", "devlog");
// 세션이 쓰는 채널로그도 다이어그램을 넣는다 (12/20, scripts/channel-pictures.ts) — 섹션 순서가 달라(반응 섹션) 이름으로 찾는다
const CHANNEL = path.join(ROOT, "content", "channel");
const FIXTURE = path.join(ROOT, "scripts", "fixtures", "figure-sample.svg");

/** 저장된 트리를 다시 문자열로 — 검사를 원문과 같은 길로 태우기 위해 */
function toSvg(n: FigNode): string {
  const attrs = Object.entries(n.attrs ?? {})
    .map(([k, v]) => ` ${k}="${String(v).replace(/[<>&"]/g, "")}"`)
    .join("");
  const kids = (n.children ?? []).map(toSvg).join("");
  const text = n.text ?? "";
  if (!text && !kids) return `<${n.tag}${attrs} />`;
  return `<${n.tag}${attrs}>${text}${kids}</${n.tag}>`;
}

let fail = 0;
const say = (ok: boolean, msg: string) => {
  if (!ok) fail++;
  console.log(`  ${ok ? "✓" : "✗"} ${msg}`);
};

/* ① 저장된 삽화 */
console.log("저장된 삽화");
let checked = 0;
for (const ROOT_DIR of [DEVLOG, CHANNEL].filter((d) => fs.existsSync(d))) {
  const byName = ROOT_DIR === CHANNEL;
  for (const repo of fs.readdirSync(ROOT_DIR)) {
    const dir = path.join(ROOT_DIR, repo);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".figures.json"))) {
      const date = f.replace(".figures.json", "");
      const md = path.join(dir, `${date}.md`);
      let figs: PostFigure[];
      try {
        figs = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      } catch (e) {
        say(false, `${repo}/${date} — JSON을 못 읽었다: ${(e as Error).message}`);
        continue;
      }
      if (!fs.existsSync(md)) {
        say(false, `${repo}/${date} — 글이 없는데 삽화만 있다`);
        continue;
      }
      const raw = fs.readFileSync(md, "utf8");
      const [ko, en] = raw.split(/<!--\s*en\s*-->/);
      const sectionText = (body: string, key: string): string => {
        const parts = body.split(/^##\s+/m).slice(1);
        if (byName) return parts.find((p) => splitHeading(p.slice(0, p.indexOf("\n"))).key === key) ?? "";
        const order = ["did", "why", "fail", "next"];
        const i = order.indexOf(key);
        return parts[i] ?? "";
      };
      for (const [i, fig] of figs.entries()) {
        const at = `${repo}/${date} #${i}`;
        if (!FIG_SECTIONS.includes(fig.section)) {
          say(false, `${at} — 모르는 섹션: ${fig.section}`);
          continue;
        }
        const koSec = sectionText(ko, fig.section);
        const enSec = en ? sectionText(en, fig.section) : "";
        const paras = splitParas(koSec.split("\n").slice(1).join("\n"));
        if (!(fig.after >= 0 && fig.after < paras.length))
          say(false, `${at} — after ${fig.after}가 문단 수(${paras.length}) 밖이다`);
        for (const [lang, node, sec] of [
          ["ko", fig.node, koSec],
          ["en", fig.nodeEn, enSec],
        ] as const) {
          try {
            checkRoot(node);
            // 저장된 트리를 다시 문자열로 만들어 원문과 같은 길로 태운다
            toFigure(toSvg(node), sec || koSec);
            if (!figureText(node).length) throw new FigError("라벨이 없다");
            say(true, `${at} (${lang}) — 라벨 ${figureText(node).length - 1}개`);
          } catch (e) {
            say(false, `${at} (${lang}) — ${(e as Error).message}`);
          }
        }
        if (!fig.alt) say(false, `${at} — alt가 비었다`);
        if (fig.caption && captionEchoesBody(fig.caption, koSec))
          say(false, `${at} — caption이 본문 문장을 되풀이한다: ${fig.caption.slice(0, 40)}`);
        for (const h of figureStyleHits(
          [fig.alt, fig.caption, ...nodeTexts(fig.node)],
          [fig.altEn, fig.captionEn, ...nodeTexts(fig.nodeEn)],
        ))
          say(false, `${at} — 그림 글자·설명에 쓰지 않는 말: ${h.match}`);
        checked++;
      }
    }
  }
}
if (!checked) console.log("  (저장된 삽화 없음)");

/* ② 허용 목록이 여전히 무는지 */
console.log("\n허용 목록");
const good = fs.readFileSync(FIXTURE, "utf8");
const 본문 =
  "같은 밤에 두 번 나가는 것을 막는 장치는 있었습니다. 이 시스템은 새벽 6시를 " +
  "하루의 경계로 씁니다. 6시 6분에 시작된 실행은 새 날의 첫 발행으로 계산됐습니다. " +
  "12시간 안에 이미 한 편이 나갔으면 같은 밤으로 보고 멈춥니다.";

try {
  toFigure(good, 본문);
  say(true, "정상 삽화는 통과한다");
} catch (e) {
  say(false, `정상 삽화가 거절됐다: ${(e as Error).message}`);
}

const attacks: [string, string][] = [
  ["script 태그", good.replace("<title>", "<script>x()</script><title>")],
  ["on* 속성", good.replace("<svg ", '<svg onload="x()" ')],
  ["foreignObject", good.replace("<line", "<foreignObject><b>x</b></foreignObject><line")],
  ["바깥 이미지", good.replace("<line", '<image href="//x/a.png" /><line')],
  ["use + href", good.replace("<line", '<use href="#x" /><line')],
  ["style 속성", good.replace("<rect ", '<rect style="x" ')],
  ["class 속성", good.replace("<rect ", '<rect class="c" ')],
  ["생색(hex)", good.replace('fill="var(--color-accent)"', 'fill="#ff0000"')],
  ["없는 토큰", good.replace("var(--color-accent)", "var(--color-hack)")],
  ["작은 글자", good.replace('font-size="15"', 'font-size="9"')],
  ["본문에 없는 숫자", good.replace(">6:06<", ">9:99<")],
  ["주석", good.replace("<title>", "<!-- x --><title>")],
  ["CDATA", good.replace("<title>", "<![CDATA[x]]><title>")],
  ["숫자 엔티티", good.replace("<title>", "<title>&#60;")],
  ["닫히지 않은 태그", good.replace("</svg>", "")],
  ["짝 안 맞는 태그", good.replace("</text>", "</rect>")],
  ["viewBox 폭 변조", good.replace('viewBox="0 0 390', 'viewBox="0 0 680')],
  ["svg 뒤에 덧붙이기", `${good}<p>hi</p>`],
  ["한글 수사 (네 회차)", good.replace(">예정<", ">예정 네 회차<")],
];
for (const [name, src] of attacks) {
  let 막았나 = false;
  try {
    toFigure(src, 본문);
  } catch {
    막았나 = true;
  }
  say(막았나, `${name} — ${막았나 ? "막았다" : "통과해 버렸다"}`);
}

/* 지어낸 숫자 검사가 실제로 무는지 (규칙이 느슨해지면 여기서 드러난다) */
try {
  const n = toFigure(good, 본문);
  say(
    inventedNumbers(n, "숫자가 하나도 없는 본문").length > 0,
    "본문에 숫자가 없으면 그림의 숫자를 지적한다",
  );
  say(inventedNumbers(n, 본문).length === 0, "본문에 있는 숫자는 지적하지 않는다");
} catch (e) {
  say(false, `고정 삽화가 규칙에 안 맞는다: ${(e as Error).message}`);
}

/* ③ 모델 답을 받는 길 — 고정 답으로 매번 다시 태운다 (API 없이) */
console.log("\n모델 답 처리");
const replyFixture = fs.readFileSync(
  path.join(ROOT, "scripts", "fixtures", "figure-reply.json"),
  "utf8",
);
const sections = {
  // why를 두 문단으로 — 고정 답의 after: 1이 가리키는 자리다
  ko: { why: 본문.replace("이 시스템은", "\n\n이 시스템은"), fail: "화면 점검에서 지적이 54건 떴습니다.\n\n둘째 문단.", next: "한 문단뿐." },
  en: { why: "At 6:06 the post went out. 12 hours.", fail: "54 problems.\n\nSecond.", next: "One." },
};
const r = parseFigureReply(replyFixture, sections);
say(r.figures.length === 1, `정상 항목 1개만 통과 (통과 ${r.figures.length})`);
say(r.dropped.length === 3, `걸린 항목 3개 (${r.dropped.length}): ${r.dropped.map((d) => d.reason.slice(0, 28)).join(" / ")}`);
say(
  r.dropped.some((d) => /9|99/.test(d.reason)) &&
    r.dropped.some((d) => /script/.test(d.reason)) &&
    r.dropped.some((d) => /문단 수/.test(d.reason)),
  "이유가 각각 숫자·태그·문단 번호를 가리킨다",
);
say(
  parseFigureReply("이건 JSON이 아닙니다", sections).dropped[0]?.index === -1,
  "JSON이 아니면 전체를 한 번에 거절한다",
);

/* ⑤ 광학 정렬 (scripts/figure-align.ts) — 그리기 전에 맞추는 것이 제대로 맞는가 */
console.log("\n광학 정렬");
{
  const t = (x: number, y: number, text: string, anchor = "start"): FigNode => ({
    tag: "text",
    attrs: { x: String(x), y: String(y), "font-size": "15", "text-anchor": anchor, fill: "var(--color-muted)" },
    text,
  });
  const rect: FigNode = { tag: "rect", attrs: { x: "20", y: "40", width: "350", height: "40" } };
  const out = alignFigure({ tag: "svg", attrs: { viewBox: "0 0 390 120" }, children: [rect, t(36, 66, "제목"), t(350, 63, "▸", "end"), t(195, 105, "가 → 나", "middle")] });
  const kids = out.children ?? [];
  const title = kids.find((k) => k.text === "제목");
  say(Number(title?.attrs.y) === 60 + OPTICAL_MID * 15, `한 줄 칸 글자를 칸 세로 가운데에 (y ${title?.attrs.y})`);
  const paths = kids.filter((k) => k.tag === "path");
  say(paths.length === 2 && !kids.some((k) => /[▸→]/.test(k.text ?? "")), "글자 화살표·꺾쇠가 선으로 바뀐다");
  const chev = paths[0]?.attrs.d ?? "";
  const xs = [...chev.matchAll(/[ML]([\d.]+) /g)].map((m) => Number(m[1]));
  say(Math.max(...xs) === 354.5, `꺾쇠 잉크 오른쪽 여백이 위아래 여백과 같게 (${Math.max(...xs)})`);
  let leftover = 0;
  for (const dir of [DEVLOG, CHANNEL].filter((d) => fs.existsSync(d)))
    for (const repo of fs.readdirSync(dir))
      for (const f of fs.readdirSync(path.join(dir, repo)).filter((n) => n.endsWith(".figures.json")))
        for (const fig of JSON.parse(fs.readFileSync(path.join(dir, repo, f), "utf8")))
          for (const n of [fig.node, fig.nodeEn])
            leftover += nodeTexts(alignFigure(n)).filter((s: string) => /[▸▾▶▼◀▲►→←↓↑]/.test(s)).length;
  say(leftover === 0, `저장된 삽화에 글자 화살표가 남지 않는다 (${leftover}곳)`);
}

/* 위아래 여백 (scripts/figure-margin.ts) */
console.log("\n위아래 여백");
{
  const box = (x: number): FigNode => ({ tag: "rect", attrs: { x: String(x), y: "40", width: "165", height: "86" } });
  const t = (x: number, y: number): FigNode => ({ tag: "text", attrs: { x: String(x), y: String(y), "font-size": "15", "text-anchor": "middle" }, text: "글자" });
  const root = (kids: FigNode[]): FigNode => ({ tag: "svg", attrs: { viewBox: "0 0 390 200" }, children: kids });
  const ys = (n: FigNode) => (n.children ?? []).filter((k) => k.tag === "text").map((k) => Number(k.attrs.y));
  const gaps = (n: FigNode) => { const y = ys(n); return [Math.min(...y) - 12 - 40, 126 - Math.max(...y) - 1.8]; };
  const two = evenMargins(root([box(20), t(102, 62), t(102, 88), t(102, 112), box(205), t(287, 62), t(287, 88)]));
  say(Math.abs(gaps(two)[0] - gaps(two)[1]) < 0.1 && ys(two)[0] === ys(two)[3], "여러 줄 칸의 위아래 여백이 같고 이웃 칸의 첫 줄이 맞는다");
  say(two.attrs.viewBox === "0 39 390 88", `그림 위아래를 그려진 끝에서 자른다 (${two.attrs.viewBox})`);
  const mixed = evenMargins(root([box(20), t(102, 62), { tag: "circle", attrs: { cx: "102", cy: "100", r: "10" } }]));
  say(ys(mixed)[0] === 62, "도형이 같이 든 칸의 글자는 옮기지 않는다");
}

/* ⑥ 라벨과 도형 사이 간격 (scripts/figure-gap.ts) */
console.log("\n라벨 간격");
{
  const bar = (label: string, x: number, extra = "") =>
    `<svg viewBox="0 0 390 120"><title>막대</title><text x="20" y="66" font-size="15">${label}</text>` +
    `<rect x="${x}" y="50" width="${370 - x}" height="22" />${extra}</svg>`;
  const passes = (svg: string) => {
    try {
      toFigure(svg, "");
      return true;
    } catch {
      return false;
    }
  };
  say(!passes(bar("전", 190)), "줄 이름과 막대가 멀면 거절한다");
  say(!passes(bar("전", 190, '<rect x="0" y="0" width="390" height="120" />')), "전체 바탕판이 있어도 거절한다");
  say(passes(bar("전", 50)), "막대가 이름 옆에서 시작하면 통과한다");
  say(passes(bar("전", 190, '<line x1="50" y1="61" x2="190" y2="61" />')), "이름과 막대를 선으로 이으면 통과한다");
}

console.log(fail ? `\n지적 ${fail}건` : "\n삽화 규칙 이상 없음");
process.exit(fail ? 1 : 0);
