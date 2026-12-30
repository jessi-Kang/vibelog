/**
 * 쇼츠 무대 배치 검사기 — `npx tsx scripts/check-stage.ts`
 *
 * 문장마다 따로 보면 멀쩡한데 이어 놓으면 겹치는 무대를 고정 대본으로 다시 태운다 (12/27, duskgate 12/25 편의
 * 겹침이 문장별 검사를 지나 발행됐다). 모델·음성·렌더를 쓰지 않아 비용이 들지 않는다.
 */
import type { ShortsLine, ShortsTiming } from "./shorts-types";
import { arrivalAt, dropBadStages, labelAt, opacityAt, previewStageProblems, rectAt, renderStageProblems, stageBlocks, stagePlanFor, validStage, type ShortsStage, type StageItem } from "./stage-plan";

let fail = 0;
const say = (ok: boolean, msg: string) => {
  if (!ok) fail++;
  console.log(`  ${ok ? "✓" : "✗"} ${msg}`);
};
const line = (ko: string, stage: ShortsStage, more: Partial<ShortsLine> = {}) => ({ scene: "build", ko, en: ko, stage, ...more }) as ShortsLine;
const map = { id: "map", kind: "box", label: "맵" } as const;
const boss = { id: "boss", kind: "card", label: "대장" } as const;
const app = { id: "app", kind: "phone", label: "앱" } as const;
/** 문장 하나에 4초씩, 단어를 고르게 놓은 시각 */
const timingOf = (lines: ShortsLine[]): ShortsTiming => ({
  lang: "ko",
  duration: lines.length * 5,
  sentences: lines.map((l, index) => {
    const w = l.ko.split(" ");
    return { index, start: index * 5, end: index * 5 + 4, words: w.map((text, k) => ({ text, start: index * 5 + (k / w.length) * 4, end: index * 5 + ((k + 1) / w.length) * 4 })) };
  }),
});
const planOf = (lines: ShortsLine[]) => {
  const timing = timingOf(lines);
  return stagePlanFor({ lines }, timing, "ko", stageBlocks({ lines }, timing)[0]);
};
const stored = line("맵마다 대장이 하나씩 나옵니다", { items: [map, boss], beats: [{ at: "맵마다", do: "enter", item: "map" }, { at: "대장이", do: "enter", item: "boss" }, { at: "하나씩", do: "store", item: "boss", to: "map" }] });
const clean = (lines: ShortsLine[]) => {
  const bad = [...previewStageProblems(lines), ...renderStageProblems({ lines }, timingOf(lines), "ko")];
  return { ok: bad.length === 0, why: bad.map(([i, p]) => `#${i} ${p.join(" / ")}`).join(", ") };
};

console.log("담은 부품이 나간 뒤");
for (const [name, lines] of [
  ["다음 문장에서 담은 부품이 사라져도 담겼던 부품이 제자리를 받는다", [stored, line("켤 때마다 대장을 그립니다", { items: [app, boss], beats: [{ at: "대장을", do: "mark", item: "boss" }] })]],
  ["새 부품이 들어올 때 한 번에 바뀌어도 같다", [stored, line("그런데 앱에는 나오지 않습니다", { items: [boss, app], beats: [{ at: "앱에는", do: "enter", item: "app" }] })]],
  [
    "exit로 나갔다가 담겼던 부품만 다시 들어와도 같다",
    [stored, line("맵을 나가면 앱만 남습니다", { items: [map, boss, app], beats: [{ at: "나가면", do: "exit", item: "map" }] }), line("앱에 대장을 다시 부릅니다", { items: [app, boss], beats: [{ at: "대장을", do: "enter", item: "boss" }] })],
  ],
] as [string, ShortsLine[]][]) {
  const r = clean(lines);
  say(r.ok, `${name}${r.ok ? "" : ` — ${r.why}`}`);
}

console.log("나갔다가 다시 들어올 때");
{
  const p = planOf([
    line("대장이 앱에 있습니다", { items: [boss, app] }),
    line("앱만 남았습니다", { items: [app] }),
    line("맵에 들어가면 대장이 나옵니다", { items: [app, map, boss], beats: [{ at: "맵에", do: "enter", item: "map" }, { at: "대장이", do: "enter", item: "boss" }] }),
  ]);
  const at = p.spans.get("boss")![1][0];
  const a = rectAt(p, "boss", at)!, b = rectAt(p, "boss", 14)!;
  say(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1, "앞서 있던 자리에서 미끄러져 오지 않고 새 자리에서 나타난다");
}

console.log("보내는 쪽과 받는 쪽");
{
  const shot = { id: "card", kind: "shot", label: "카드" } as StageItem;
  const commit = { id: "commit", kind: "doc", label: "커밋" } as StageItem;
  const repo = { id: "repo", kind: "browser", label: "레포" } as StageItem;
  const p = planOf([line("커밋이 레포에 들어가면 카드가 바뀝니다", { layout: "column", items: [shot, repo, commit], beats: [{ at: "레포에", do: "send", item: "commit", to: "repo" }, { at: "카드가", do: "send", item: "repo", to: "card" }] })]);
  const [a, b, c] = ["commit", "repo", "card"].map((id) => rectAt(p, id, 4)!);
  say(a.y < b.y && b.y < c.y, "대본이 거꾸로 적어도 원인이 위, 결과가 아래에 놓인다");
  say(c.w > b.w, "실제 화면 조각이 옆 부품보다 크게 나온다");
  const [sent] = p.events.filter((e) => e.beat.to === "card");
  const end = p.lineStarts.find((x) => x > sent.t) ?? p.to;
  const room = { ...p, to: sent.t + 6 }, tight = { ...p, to: sent.t + 1.6 };
  say(arrivalAt(room, "card", sent.t + 3) === 1 && end > sent.t, "문서가 닿으면 카드 안 글자가 켜진다");
  say([1.3, 1.5, 1.7, 2].every((d) => arrivalAt(tight, "card", sent.t + d) === 0), "닿자마자 문장이 끝나면 켜지 않는다");
  const q = planOf([
    line("카드와 레포가 있습니다", { layout: "column", items: [shot, repo] }),
    line("레포가 카드를 바꿉니다", { layout: "column", items: [shot, repo], beats: [{ at: "바꿉니다", do: "send", item: "repo", to: "card" }] }),
  ]);
  say(rectAt(q, "card", 4)!.y < rectAt(q, "repo", 4)!.y === rectAt(q, "card", 9.5)!.y < rectAt(q, "repo", 9.5)!.y, "이미 놓인 두 부품은 자리를 바꾸지 않는다");
}

console.log("확대한 뒤");
{
  const p = planOf([
    line("대장이 나올 때 화면이 멈춰요", { items: [boss, app], beats: [{ at: "나올", do: "focus", item: "boss" }, { at: "화면이", do: "enter", item: "app" }] }),
    line("그래서 맵에 들어갈 때 그립니다", { items: [boss, map], beats: [{ at: "맵에", do: "enter", item: "map" }] }),
  ]);
  say(opacityAt(p, "app", 4.5) > 0.9, "같은 문장에서 뒤에 들어온 부품이 보인다");
  say(opacityAt(p, "map", 9.5) > 0.9, "다음 문장에 들어온 부품이 보인다");
}

console.log("부품의 글자");
{
  const count = { ...boss, label: "대장 #" };
  const p = planOf([line("대장이 있습니다", { items: [boss] }), line("그림도 모두 12개였어요", { items: [count], beats: [{ at: "12개였어요", do: "count", item: "boss", value: 12 }] }), line("그중 하나도 없습니다", { items: [count] })]);
  const ev = p.events.find((e) => e.beat.do === "count")!;
  say(labelAt(p, "boss", 1) === "대장", "뒤 문장의 라벨이 앞 문장에 나오지 않는다");
  say(labelAt(p, "boss", ev.t - 0.1) === "대장", "세기 전에 0을 적지 않는다");
  say(labelAt(p, "boss", 14) === "대장 12", "센 숫자는 다음 문장에도 남는다");
  const st = validStage({ items: [{ id: "c", kind: "clock", label: "#초" }], beats: [{ at: "2.8초", do: "count", item: "c", value: 2.8 }] })!;
  const q = planOf([line("이제 2.8초 걸립니다", st)]);
  say(labelAt(q, "c", 4) === "2.8초", "소수로 말한 숫자를 반올림하지 않는다");
}

console.log("걸린 문장");
{
  // 자막 자리까지 내려오는 무대를 흉내 낸다 — 검사 결과만 고정해 흐름을 본다
  const lines = [line("하나", { items: [map] }, { motif: "loop" } as Partial<ShortsLine>), line("둘", { items: [app] })];
  const r = dropBadStages(lines, () => new Map(lines.flatMap((l, i) => (l.stage ? [[i, ["겹침"]] as [number, string[]]] : []))));
  say(!lines[0].stage && r.dropped.has(0), "대신 그릴 그림이 있으면 무대를 뺀다");
  say(!!lines[1].stage && [...r.left.keys()].join() === "1", "대신 그릴 그림이 없으면 고치지 못한 문장으로 돌려준다");
}

console.log(fail ? `\n✗ ${fail}건` : "\n✓ 통과");
process.exit(fail ? 1 : 0);
