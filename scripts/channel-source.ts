/**
 * channel-source.ts — 채널로그를 Claude 세션이 직접 쓰는 명령 (12/19). 랩로그(scripts/lab-source.ts)와 같은 구조다.
 *
 * 채널로그는 개수가 아니라 맥락이 묶일 때 쓴다. 게시물 3개가 모이면 API(Opus)로 쓰던 때는 서로 이어지지 않는
 * 게시물도 개수만 차면 한 글이 됐고, 글마다 멤버십과 따로 API 비용이 들었다. 채널 기록은 채팅이 아니라
 * 자동화(Zapier)로 들어오므로, 매일 도는 예약 세션이 pending을 읽고 판단한다. 세션 환경에 BLOB_READ_WRITE_TOKEN이 있어야 한다.
 *
 *   npx tsx scripts/channel-source.ts pending [채널]
 *     글이 안 된 게시물(지난 글이 미룬 것 포함)·작업 기록·반응 판정을 채널마다 보여 준다. 재료 부분은 모델에 넘기던
 *     것과 같은 글이다(buildChannelPrompt). 채널을 주지 않으면 글이 안 된 게시물이 있는 채널을 모두 본다
 *   npx tsx scripts/channel-source.ts rules
 *     글 꼴·문장 규칙 — 모델 지시문(scripts/channel-log.ts CHANNEL_SYSTEM)을 그대로 찍는다. 세션도 이것을 따른다
 *   npx tsx scripts/channel-source.ts split <그림 주소> <저장할 파일.jpg> [조각 수]
 *     세로로 이어 붙은 캡처를 나란히 둔 모양을 미리 만든다 — 글.json images의 split과 같은 그림. marks를 이것을 보고 정한다
 *   npx tsx scripts/channel-source.ts post <채널> <글.json>
 *     글.json: {posts: [게시물 열쇠…], worklog?: [작업 기록 열쇠…], title, titleEn, summary, summaryEn, ko, en,
 *       captionsEn: [posts와 같은 순서의 캡션 첫 줄 영어], reactionCaptionsEn?: [반응 판정 순서의 캡션 영어],
 *       reactionTested?: [반응 판정 순서의 카드 세 줄 — {ko: {why?, did, watch?}, en: {why?, did, watch?}}, 하려던 것이 없는 게시물은 null].
 *         재료의 "하려던 것"을 읽고 이유, 한 것, 볼 것을 한 문장씩 쉬운 말로 쓴다. [근거]·[가설] 표기와 파일 이름을 옮기지 않고,
 *         원문에 없는 이유나 볼 것은 지어내지 않고 뺀다. 한 줄은 한국어 80자, 영어 170자까지,
 *       worklogEn?: {열쇠: {textEn, whyEn?}} (보낸 쪽 영어판이 없는 작업 기록만),
 *       images?: [캡처 — 기록에 딸린 그림에 테두리], figures?: [다이어그램] (꼴과 기준은 scripts/channel-pictures.ts)}
 *     세션이 쓰므로 번역도 세션이 한다 — 이 명령은 모델을 부르지 않는다.
 *     표현 검사·제목 꼴 검사·안전 검사를 거쳐 content/channel/<채널>/<날짜>.md를 쓰고
 *     content/channel-state.json·content/run.json을 고친다 — 셋을 main에 커밋한다. 쓰지 않은 게시물·작업 기록은 다음 글 재료로 미룬다.
 *     채널마다 하루 한 편이라(주소가 채널/날짜) 같은 날 글이 이미 있으면 거절한다.
 *
 * ## 맥락 기준 (무엇이 한 글로 묶이나) — 원본은 docs/02 "채널로그·랩로그 맥락 기준", 구글 드라이브 "바이브로그 기준"에 백업
 * 글의 줄기 하나를 한 문장으로 말할 수 있을 때 쓴다. 아래 가운데 하나면 묶인다:
 *  ① 같은 시도를 되풀이했다 — 두 게시물 이상이 같은 형식·같은 소재·같은 지시문 바꾸기를 해 봤다
 *  ② 작업 기록이 게시물을 설명한다 — 그 게시물을 만들며 고친 것·정한 것이 작업 기록에 있다(게시물 1개 + 작업 기록 1개 이상)
 *  ③ 앞 시도의 반응을 보고 바꿨다 — 앞 게시물이 반응 판정을 받았고, 이번 게시물이 그것을 보고 무엇을 바꿨는지 기록(의도·작업 기록)에 있다
 * 쓰지 않을 때: 게시물끼리 주제·형식·지시문 어느 것도 이어지지 않는다 / "왜"를 쓸 재료(의도·작업 기록)가 없다 /
 *   게시물이 하나뿐이고 그 게시물을 설명하는 작업 기록도 없다. 이때는 쓰지 않고 다음 재료를 기다린다 — 게시물은 이미 게시물 탭에 보인다.
 * 최소: 게시물 1개 이상, 게시물과 작업 기록을 합쳐 2개 이상. 반응 판정은 개수에 넣지 않는다(리서치가 랩로그 메모 수에 안 드는 것과 같다).
 * 줄기가 둘이면 하나만 쓰고 나머지는 미룬다(post에 넣지 않으면 미뤄진다). 줄기에 안 드는 게시물을 억지로 넣지 않는다.
 * 같은 영상을 두 채널(인스타·유튜브)에 올렸으면 그 이야기는 먼저 쓴 채널의 글 한 편에만 쓴다 (12/20). 다른 채널은 그 게시물만으로
 *   쓰지 않고, 그 채널에만 있는 게시물(유튜브의 가로 긴 영상 등)의 다음 글에 함께 묶는다. 그 채널에서 반응 판정이 나오면 ③으로 쓸 수 있다.
 * 반응 판정이 있으면 그 글에 함께 실린다 — 글에 "## 반응" 섹션이 있어야 한다.
 */
import fs from "node:fs";
import path from "node:path";
import type { GeneratedDevlog } from "./generate";
import {
  buildChannelPrompt,
  CHANNEL_SYSTEM,
  CHANNELS_FILE,
  channelMaterials,
  channelPostText,
  isTestChannel,
  loadRecords,
  nextChannelState,
  postFile,
  recentChannelPosts,
  STATE_FILE,
  type ChannelState,
} from "./channel-log";
import { TESTED_KEYS, TESTED_MAX, type ReactionTested } from "../lib/channel-insights";
import { recentDevlogShapes } from "./recent-shapes";
import { recentOpenings } from "./repeat-intro";
import { headingsOf, postShapeHits, titlesBefore } from "./post-shape";
import { checkSafety } from "./safety";
import { headingGate, highlightGate, postLinkGate, repeatGate, shapeGate, styleGate } from "./session-gates";
import { writeRunSection } from "./run-log";
import { channelFigures, channelImages, splitStacked } from "./channel-pictures";

/** 맥락 기준의 최소 — 게시물과 작업 기록을 합친 수. 반응 판정은 세지 않는다 */
export const MIN_CHANNEL_SOURCES = 2;

/** 반응 카드의 세 줄을 확인한다 — 한국어와 영어가 같은 줄을 가져야 하고, 길거나 작업 메모 표기가 든 줄은 거절한다 (2027-01-02) */
function readTested(v: unknown, at: number): { ko: ReactionTested; en: ReactionTested } {
  const both = (v ?? {}) as { ko?: Record<string, unknown>; en?: Record<string, unknown> };
  const read = (lang: "ko" | "en"): ReactionTested => {
    const o = both[lang] ?? {};
    const out: Partial<ReactionTested> = {};
    for (const k of TESTED_KEYS) {
      const s = typeof o[k] === "string" ? (o[k] as string).trim() : "";
      if (!s) continue;
      const where = `reactionTested ${at + 1}번 ${lang}.${k}`;
      if (s.length > TESTED_MAX[lang]) throw new Error(`${where}가 ${s.length}자입니다 — ${TESTED_MAX[lang]}자까지, 한 문장으로 줄인다`);
      if (/\[[^\]]*\]|\b[\w-]+\.(md|json|ts|js|py|csv)\b/.test(s)) throw new Error(`${where}에 [근거] 같은 표기나 파일 이름이 있습니다 — 쉬운 말로 푼다`);
      out[k] = s;
    }
    if (!out.did) throw new Error(`reactionTested ${at + 1}번에 ${lang}.did가 없습니다`);
    return out as ReactionTested;
  };
  const r = { ko: read("ko"), en: read("en") };
  if (TESTED_KEYS.some((k) => Boolean(r.ko[k]) !== Boolean(r.en[k]))) throw new Error(`reactionTested ${at + 1}번은 한국어와 영어의 줄이 다릅니다`);
  return r;
}

const todayKST = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
const daysAgo = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

function channelNames(): Map<string, string> {
  return new Map(readJson<{ slug: string; name: string }[]>(CHANNELS_FILE, []).map((c) => [c.slug, c.name]));
}

async function materialsFor(date: string, only?: string) {
  const records = await loadRecords();
  const state = readJson<Record<string, ChannelState>>(STATE_FILE, {});
  const names = channelNames();
  const slugs = [...new Set(records.map((r) => r.channel))].filter((s) => !isTestChannel(s) && (!only || s === only)).sort();
  return { records, state, list: slugs.map((s) => channelMaterials(s, records, state[s], date, names.get(s))).filter((m) => m !== null) };
}

async function pending(only?: string) {
  const date = todayKST();
  const { list } = await materialsFor(date, only);
  const open = list.filter((m) => m.picked.length);
  if (!open.length) return console.log(only ? `${only}: 글이 안 된 게시물이 없습니다` : "글이 안 된 게시물이 있는 채널이 없습니다");
  for (const m of open) {
    const taken = fs.existsSync(postFile(m.slug, date));
    console.log(`\n==================== ${m.slug} (${m.name}) ====================`);
    console.log(`게시물 ${m.picked.length}개 (미룬 것 ${m.picked.filter((r) => m.heldBefore.includes(r.key)).length}개) · 작업 기록 ${m.worklog.length}개 · 반응 판정 ${m.reactions.length}개${taken ? ` · 오늘(${date}) 글이 이미 있어 내일 올린다` : ""}`);
    console.log("\n열쇠 (글.json의 posts·worklog에 쓴다):");
    m.picked.forEach((r, i) => console.log(`  게시물 ${i + 1}  ${r.key}  ${kst(r.postedAt)} (${daysAgo(r.postedAt)}일 전)  ${(r.title || r.caption).split("\n")[0].slice(0, 80)}`));
    m.worklog.forEach((r) => console.log(`  작업 기록  ${r.key}  ${kst(r.postedAt)}  ${r.caption.split("\n")[0].slice(0, 80)}${r.captionEn?.trim() ? "" : "  (영어판 없음 — worklogEn에 적는다)"}`));
    // 글에 넣을 수 있는 그림 — 내려받아 보고 marks를 정한다 (scripts/channel-pictures.ts)
    const pics = [...m.picked, ...m.worklog].filter((r) => r.images.length);
    if (pics.length) {
      console.log("\n그림 (글.json images의 from·pic):");
      pics.forEach((r) => r.images.forEach((u, i) => console.log(`  ${r.key}  pic ${i + 1}  ${u}`)));
    }
    if (m.reactions.length) console.log(`  반응 판정 ${m.reactions.length}개는 이 글에 함께 실린다 — "## 반응" 섹션과 reactionCaptionsEn(${m.reactions.length}개), 카드 세 줄 reactionTested(${m.reactions.length}개)가 필요하다`);
    console.log("\n---------- 재료 ----------");
    console.log(buildChannelPrompt(m.name, m.platform, m.picked, date, recentChannelPosts(m.slug, date), [...recentDevlogShapes(date), ...recentOpenings(m.slug, date)], m.reactions, m.worklog));
  }
  console.log("\n맥락 기준은 이 파일 맨 위 설명, 글 꼴·문장 규칙은 `npx tsx scripts/channel-source.ts rules`");
}

async function post(slug: string, file: string) {
  if (!slug || isTestChannel(slug)) throw new Error(`글을 쓰지 않는 채널입니다: ${slug}`);
  const draft = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<GeneratedDevlog> & {
    posts?: unknown;
    worklog?: unknown;
    captionsEn?: unknown;
    reactionCaptionsEn?: unknown;
    reactionTested?: unknown;
    worklogEn?: Record<string, { textEn?: string; whyEn?: string }>;
    images?: unknown;
    figures?: unknown;
  };
  for (const k of ["title", "titleEn", "summary", "summaryEn", "ko", "en"] as const)
    if (typeof draft[k] !== "string" || !String(draft[k]).trim()) throw new Error(`${k}가 비었습니다`);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const postKeys = strings(draft.posts);
  const worklogKeys = strings(draft.worklog);
  const date = todayKST();
  // 채널로그는 채널마다 하루 한 편이다(주소가 채널/날짜) — 같은 날 두 번째 글은 앞 글을 덮으므로 다음 날 올린다
  if (fs.existsSync(postFile(slug, date))) throw new Error(`${slug}/${date} 채널로그가 이미 있습니다 — 덮어쓰지 않는다. 글.json을 두고 다음 날 올린다`);

  const { state, list } = await materialsFor(date, slug);
  const m = list[0];
  if (!m) throw new Error(`${slug} 채널의 기록이 없습니다`);
  const byKey = new Map([...m.picked, ...m.worklog].map((r) => [r.key, r] as const));
  const bad = [...postKeys, ...worklogKeys].filter((k) => !byKey.has(k));
  if (bad.length) throw new Error(`글이 안 된 기록이 아닙니다: ${bad.join(", ")} — pending으로 확인한다`);
  const posts = m.picked.filter((r) => postKeys.includes(r.key));
  const worklog = m.worklog.filter((r) => worklogKeys.includes(r.key));
  if (posts.length !== postKeys.length || worklog.length !== worklogKeys.length) throw new Error("posts에 작업 기록 열쇠를, worklog에 게시물 열쇠를 넣었습니다");
  if (!posts.length) throw new Error("게시물이 하나도 없습니다 — 작업 기록만으로는 채널로그를 쓰지 않는다");
  if (posts.length + worklog.length < MIN_CHANNEL_SOURCES)
    throw new Error(`게시물과 작업 기록을 합쳐 ${MIN_CHANNEL_SOURCES}개 이상이어야 한다 (반응 판정은 세지 않는다) — 다음 재료를 기다린다`);

  const captionsEn = strings(draft.captionsEn);
  if (captionsEn.length !== posts.length || captionsEn.some((c) => !c.trim())) throw new Error(`captionsEn은 posts와 같은 순서로 ${posts.length}개여야 한다`);
  const reactionCaptionsEn = strings(draft.reactionCaptionsEn);
  if (m.reactions.length) {
    if (reactionCaptionsEn.length !== m.reactions.length) throw new Error(`반응 판정 ${m.reactions.length}개가 함께 실린다 — reactionCaptionsEn도 ${m.reactions.length}개여야 한다`);
    if (!/^##\s*반응/m.test(draft.ko!) || !/^##\s*Reactions/m.test(draft.en!)) throw new Error("반응 판정이 실리는 글이다 — 한국어 \"## 반응\", 영어 \"## Reactions\" 섹션을 쓴다");
  }
  // 반응 카드의 이유, 한 것, 볼 것 — 빠지면 카드에 숫자만 나온다
  const testedIn = Array.isArray(draft.reactionTested) ? draft.reactionTested : [];
  if (m.reactions.some((r) => r.intent) && testedIn.length !== m.reactions.length)
    throw new Error(`reactionTested는 반응 판정과 같은 순서로 ${m.reactions.length}개여야 한다 — 하려던 것이 없는 게시물은 null로 둔다`);
  const reactions = m.reactions.map((r, i) => {
    if (!r.intent) return r;
    const t = readTested(testedIn[i], i);
    return { ...r, tested: t.ko, testedEn: t.en };
  });
  const testedTexts = reactions.flatMap((r) => [r.tested, r.testedEn].flatMap((t) => TESTED_KEYS.map((k) => t?.[k] ?? ""))).filter(Boolean);
  const wEn = draft.worklogEn ?? {};
  const worklogEn = worklog.flatMap((r) => {
    const given = wEn[r.key];
    const textEn = r.captionEn?.trim() || given?.textEn?.trim() || "";
    const whyEn = r.intent?.trim() ? r.intentEn?.trim() || given?.whyEn?.trim() || "" : "";
    if (!textEn || (r.intent?.trim() && !whyEn)) throw new Error(`작업 기록 ${r.key}의 영어판이 없습니다 — worklogEn에 textEn${r.intent?.trim() ? "·whyEn" : ""}을 적는다`);
    return [textEn, whyEn];
  });

  const d: GeneratedDevlog = { title: draft.title!, titleEn: draft.titleEn!, summary: draft.summary!, summaryEn: draft.summaryEn!, ko: draft.ko!, en: draft.en! } as GeneratedDevlog;
  // 그림 — 캡처는 이 글에 넣는 기록에 딸린 것만, 다이어그램은 데브로그 삽화와 같은 검증기 (scripts/channel-pictures.ts)
  const images = await channelImages(draft.images, [...posts, ...worklog], d.ko, d.en, slug);
  const figures = channelFigures(draft.figures, d.ko, d.en);
  const picTexts = [...images.flatMap((x) => [x.caption, x.captionEn ?? ""]), ...figures.flatMap((f) => [f.caption, f.captionEn, f.alt, f.altEn])].filter(Boolean);
  styleGate("채널로그", d.title, d.summary, d.ko, d.titleEn, d.summaryEn, d.en, ...captionsEn, ...reactionCaptionsEn, ...testedTexts, ...worklogEn, ...picTexts);
  highlightGate("채널로그", d.ko, d.en);
  postLinkGate("채널로그", `${slug}/${date}`, d.ko, d.en);
  repeatGate("채널로그", "channel", slug, date, d.ko, d.en);
  headingGate("채널로그", d.ko);
  shapeGate("채널로그", postShapeHits({ title: d.title, titleEn: d.titleEn, headings: headingsOf(d.ko) }, titlesBefore(date), titlesBefore(date, { en: true })));
  const out = await checkSafety([d.title, d.titleEn, d.summary ?? "", d.summaryEn ?? "", d.ko, d.en, ...captionsEn, ...reactionCaptionsEn, ...testedTexts, ...worklogEn, ...picTexts].join("\n\n"));
  if (out.flags.length) throw new Error(`안전 검사에 걸렸습니다: ${out.flags.join(", ")} — 고쳐서 다시 올린다`);

  const target = postFile(slug, date);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, channelPostText(slug, date, m.name, m.platform, d, posts, captionsEn, reactions, reactionCaptionsEn, worklog, worklogEn, images));
  if (figures.length) fs.writeFileSync(target.replace(/\.md$/, ".figures.json"), `${JSON.stringify(figures, null, 1)}\n`);
  state[slug] = nextChannelState(state[slug], m, date, posts, worklog);
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
  const held = m.picked.length - posts.length + m.worklog.length - worklog.length;
  writeRunSection("channel", [
    {
      text: `channel  · ${slug}/${date} 게시물 ${posts.length}개${worklog.length ? `, 작업 기록 ${worklog.length}개` : ""}로 채널로그 (ko, en)${m.reactions.length ? ` · 반응 판정 ${m.reactions.length}개` : ""} · 맥락을 본 세션이 씀${held ? ` · ${held}개는 다음 글로` : ""}`,
      textEn: `channel  · ${slug}/${date} channel log from ${posts.length} post${posts.length === 1 ? "" : "s"} (ko, en) · written by a session that read the context${held ? ` · ${held} held for later` : ""}`,
    },
  ]);
  console.log(`채널로그 ${path.relative(process.cwd(), target)} 씀`);
  if (images.length || figures.length) console.log(`그림 — 캡처 ${images.length}장, 다이어그램 ${figures.length}장`);
  console.log("content/channel/…·content/channel-state.json·content/run.json을 main에 커밋한다");
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "pending") await pending(a);
  else if (cmd === "rules") console.log(CHANNEL_SYSTEM);
  else if (cmd === "post") await post(a, b);
  else if (cmd === "split") {
    // 세로로 이어 붙은 캡처를 나란히 둔 모양을 미리 본다 — marks를 이 그림을 보고 정한다
    const made = await splitStacked(a, Number(process.argv[5] ?? 2));
    fs.writeFileSync(b, made.bytes);
    console.log(`${b} ${made.width}×${made.height}`);
  }
  else throw new Error("쓰는 법: pending [채널] | rules | split <그림 주소> <파일.jpg> [조각 수] | post <채널> <글.json> (파일 맨 위 설명)");
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
