/**
 * 자동화 화면의 값을 모은다 — 관리자만 (app/api/private/automation). 볼 때마다 새로 읽는다.
 *
 * 읽는 곳: 밤 실행의 단계 기록과 Claude 작업 기록(lib/automation-log.ts), GitHub Actions 실행과 배포 상태,
 * content/run.json, 성과 파일, Blob의 게시물·메모. 한 곳을 못 읽어도 나머지는 보여 주고, 못 읽은 곳을 missing에 적는다.
 * 모르는 값은 짐작해 채우지 않고 비운다.
 */
import { CLAUDE_TASKS, kstDay, LANES, nextRun, nextUp, whenText, type AutomationNow, type StepNow, type StepState } from "./automation";
import { readClaude, readSteps, type ClaudeRecord, type StepRecord } from "./automation-log";
import { pendingChannelPosts } from "./channel-pending";
import { readChannelInsights, readChannelPlan, readChannelSearch } from "./channel-insights-file";
import { allChannels } from "./channels";
import { getAllProjects, getDevlogs, getRunLog, getShorts, type DevlogEntry } from "./content";
import { ghGet } from "./github-server";
import { allLabTopics } from "./lab";
import { pendingSources, reviewLogs } from "./lab-sources";
import { postPath } from "./post-id";
import { overrideOf } from "./visibility";

const REPO = "/repos/jessi-Kang/vibelog";

interface Run {
  path: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  head_branch: string;
}

/** 이 화면이 실패로 세는 워크플로 — PR 검사와 손으로 돌리는 시안 실행은 빼고 */
const WATCH: Record<string, string> = {
  "devlog.yml": "밤 실행",
  "projects.yml": "매시간 확인",
  "visibility.yml": "숨김, 공개 반영",
};

async function runs(file: string): Promise<Run[]> {
  const r = await ghGet(`${REPO}/actions/workflows/${file}/runs?branch=main&per_page=10`);
  return ((await r.json()) as { workflow_runs: Run[] }).workflow_runs;
}

async function deployStatus(): Promise<AutomationNow["deploy"]> {
  const r = await ghGet(`${REPO}/commits/main/status`);
  const s = ((await r.json()) as { statuses: { context: string; state: string; updated_at: string }[] }).statuses.find((x) => x.context.startsWith("Vercel"));
  if (!s) return { state: "wait" };
  return { state: s.state === "success" ? "done" : s.state === "pending" ? "run" : "bad", at: s.updated_at };
}

/** 화면이 1분마다 다시 받는다 — 자주 바뀌지 않고 읽을 파일이 많은 것은 잠깐 기억해 둔다 */
const kept = new Map<string, { until: number; v: unknown }>();
async function keep<T>(key: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const had = kept.get(key);
  if (had && had.until > Date.now()) return had.v as T;
  const v = await fn();
  kept.set(key, { until: Date.now() + ms, v });
  return v;
}

const latest = (xs: (string | undefined)[]) => xs.filter((x): x is string => Boolean(x)).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
const published = (d: DevlogEntry | undefined) => d?.publishedAt ?? d?.date;

export async function getAutomation(now = Date.now()): Promise<AutomationNow> {
  const missing: string[] = [];
  const read = async <T,>(name: string, fallback: T, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch {
      if (!missing.includes(name)) missing.push(name);
      return fallback;
    }
  };

  const channels = allChannels().filter((c) => !c.slug.endsWith("-worklog") && !c.slug.startsWith("test-"));
  const [rec, claude, flows, deploy, posts, lab] = await Promise.all([
    read<Record<string, StepRecord>>("단계 기록", {}, readSteps),
    read<ClaudeRecord[]>("Claude 작업 기록", [], readClaude),
    read<Record<string, Run[]>>("GitHub 실행", {}, async () => Object.fromEntries(await Promise.all(Object.keys(WATCH).map(async (f) => [f, await runs(f)] as const)))),
    read<AutomationNow["deploy"]>("배포 상태", { state: "wait" }, deployStatus),
    read<string[] | null>("게시물", null, () => keep("posts", 180_000, async () => (await Promise.all(channels.map((c) => pendingChannelPosts(c.slug)))).flat().map((p) => p.postedAt))),
    read("메모", null, () =>
      keep("lab", 180_000, async () => {
        const reviews = await reviewLogs();
        const src = await Promise.all(allLabTopics().map((t) => pendingSources(t.slug, reviews)));
        return { reviews, notes: src.flatMap((x) => x.notes), research: src.flatMap((x) => x.research) };
      }),
    ),
  ]);

  const steps: Record<string, StepNow> = {};
  const set = (id: string, state: StepState, text: string, at?: string, more: Partial<StepNow> = {}) => {
    steps[id] = { state, text, ...(at ? { at } : {}), ...more };
  };
  const busy = (f: string) => (flows[f] ?? []).some((r) => r.status !== "completed");
  const nightBusy = busy("devlog.yml");
  const hourBusy = busy("projects.yml");

  // ── 데브로그, 쇼츠: 밤 실행의 단계 ─────────────────────────
  const run = getRunLog({ all: true });
  const lines = (run?.lines ?? []).filter((l) => (l.log ?? "devlog") === "devlog").map((l) => l.text);
  const names = new Map(getAllProjects().map((p) => [p.slug, p.name ?? p.slug]));
  const has = (tag: string) => lines.filter((l) => l.startsWith(tag));
  const num = (l: string | undefined, re: RegExp) => Number(l?.match(re)?.[1]?.replace(/,/g, "") ?? NaN);
  const start = rec.commit?.start;
  // run.json은 실행이 끝나고 배포된 뒤에야 새것이 된다 — 도는 중에 지난밤 결과를 오늘 단계 옆에 적지 않는다
  const settled = !start || Date.parse(run?.at ?? "") >= Date.parse(start);
  const [, repos, active] = (has("collect")[0]?.match(/(\d+) repos?, (\d+) active/) ?? []) as string[];
  const wrote = has("generate").map((l) => l.match(/· (\S+)\/\d{4}-\d{2}-\d{2}/)?.[1]).filter((x): x is string => Boolean(x));
  const wroteText = wrote.length > 1 ? `글 ${wrote.length}편` : wrote.length ? `${names.get(wrote[0]) ?? wrote[0]} 1편` : "";
  const inputs = has("safety").map((l) => num(l, /재료 (\d+)개 통과/)).filter((n) => n > 0);
  const left = has("review").map((l) => num(l, /남은 것 (\d+)개/));
  const figs = has("figures").map((l) => num(l, /(\d+)장/)).filter((n) => n > 0);
  const noShot = has("photos").some((l) => l.includes("제목에 나온 화면"));
  const noShort = has("skip").find((l) => l.includes("쇼츠를 만들지") || l.includes("만들지 않습니다"));
  const lastShort = getShorts({ all: true })[0]?.date;
  const shortText = lastShort ? `${whenText(lastShort, 0)} 글이 마지막` : "";
  const facts: Record<string, { hit: boolean; text: string }> = {
    commit: { hit: Boolean(run), text: repos ? `${repos}곳 중 ${active}곳에 글감` : "" },
    safe: { hit: has("safety").length > 0, text: inputs.length ? `재료 ${inputs.reduce((a, b) => a + b, 0)}개 통과` : "" },
    write: { hit: wrote.length > 0, text: wroteText },
    read: { hit: has("review").length > 0, text: left.some((n) => n > 0) ? `막힌 문장 ${left.reduce((a, b) => a + (b || 0), 0)}개 남음` : left.length ? "막힌 문장 없음" : "" },
    fig: { hit: wrote.length > 0, text: [figs.length ? `다이어그램 ${figs.reduce((a, b) => a + b, 0)}장` : "", noShot ? "제목 캡처 없음" : ""].filter(Boolean).join(", ") },
    judge: { hit: Boolean(noShort) || has("shorts").length > 0, text: noShort ? (noShort.includes("달라진 것이 없어") ? "화면에서 달라진 것이 없음" : "앞 쇼츠에서 7일이 지나지 않음") : has("shorts").length ? "만들기로 함" : "" },
    script: { hit: has("shorts").length > 0, text: shortText },
    voice: { hit: has("shorts").length > 0, text: shortText },
    rec: { hit: has("shorts").length > 0, text: shortText },
  };
  for (const [id, f] of Object.entries(facts)) {
    const r = rec[id];
    if (start && r && Date.parse(r.start) >= Date.parse(start)) {
      // 끝났다는 기록 없이 실행이 멈췄으면 그 단계에서 죽은 것이다
      const state: StepState = r.state === "ok" ? "done" : r.state === "fail" ? "bad" : nightBusy ? "run" : "bad";
      set(id, state, state === "done" && settled ? f.text : state === "run" ? "도는 중" : state === "bad" ? "여기서 멈춤" : "", r.at);
    } else if (start) set(id, nightBusy ? "wait" : "skip", settled && !nightBusy ? (["script", "voice", "rec"].includes(id) ? shortText : "글감이 없는 밤") : "");
    else set(id, f.hit ? "done" : "skip", f.text, f.hit ? run?.at : undefined);
  }

  const taskOf = (step: string) => CLAUDE_TASKS.find((t) => t.step === step)!;
  const fromClaude = (step: string, none: string, at?: string) => {
    const t = taskOf(step);
    const r = claude.find((x) => x.task === t.id);
    const next = new Date(nextRun(t.clock, now)).toISOString();
    if (r) set(step, r.ok ? "done" : "bad", r.text, r.at, { next });
    else set(step, at ? "done" : "wait", none, at, { next });
  };
  fromClaude("fix", "아직 기록이 없음");

  // ── 채널로그 ──────────────────────────────────────────
  const all = getDevlogs(undefined, { all: true });
  const lastPost = latest(posts ?? []) ?? latest(all.filter((d) => d.channel).flatMap((d) => d.channel?.posts ?? []).map((p) => p.postedAt));
  set("post", "done", posts ? (posts.length ? `글이 안 된 게시물 ${posts.length}개` : "모두 글에 들어감") : "읽지 못함", lastPost);
  const hour = (flows["projects.yml"] ?? []).find((r) => r.status === "completed");
  set("work", hourBusy ? "run" : hour && hour.conclusion !== "success" ? "bad" : hour ? "done" : "wait", "매시간 확인", hour?.updated_at);
  fromClaude("ctx", "아직 기록이 없음");
  const lastCh = published(all.find((d) => d.channel));
  const ctxDay = steps.ctx.at ? kstDay(Date.parse(steps.ctx.at)) : 0;
  // 글쓰기는 맥락이 묶인 날만 있다 — 맥락 보기와 같은 날 글이 나왔으면 끝난 단계다
  set("cw", lastCh && kstDay(Date.parse(lastCh)) >= ctxDay && ctxDay ? "done" : "wait", lastCh ? `${whenText(lastCh, 0)}이 마지막` : "", lastCh);

  // ── 랩로그 ────────────────────────────────────────────
  const notes = lab?.notes.filter((n) => !n.logHref) ?? [];
  const lastLab = published(all.find((d) => d.lab));
  const review = (lab?.reviews ?? []).filter((d) => d.lab?.reviewUntil && !overrideOf("post", `${d.repo}/${d.date}`));
  const releasing = (lab?.reviews ?? []).filter((d) => overrideOf("post", `${d.repo}/${d.date}`) === "public");
  const memoAt = latest((lab?.notes ?? []).map((n) => n.at));
  const resAt = latest((lab?.research ?? []).map((n) => n.at));
  set("memo", memoAt ? "done" : "wait", lab ? (notes.length ? `글이 안 된 메모 ${notes.length}개` : "모두 글에 들어감") : "읽지 못함", memoAt);
  set("res", resAt ? "done" : "wait", lab?.research.length ? `리서치 ${lab.research.length}개` : "다음 메모를 기다림", resAt);
  const first = review[0] ?? releasing[0];
  const wroteAt = published(first);
  set("lctx", first ? "done" : "wait", first ? "메모가 한 글로 묶임" : "다음 메모를 기다림", wroteAt);
  set("lw", first ? "done" : "wait", first ? `랩로그 ${review.length + releasing.length}편` : lastLab ? `${whenText(lastLab, 0)}가 마지막` : "", first ? wroteAt : undefined);
  if (review[0]) {
    const d = review[0];
    set("rev", "ask", `${whenText(d.lab!.reviewUntil!, now, true)}에 저절로 공개`, wroteAt, {
      review: { href: `/private${postPath(d)}`, id: `${d.repo}/${d.date}`, title: d.title },
    });
  } else set("rev", releasing.length ? "done" : "wait", releasing.length ? "공개하기로 함" : "기다리는 글 없음");
  set("open", "wait", releasing.length ? "다음 확인 때 공개" : "매시간 확인");

  // ── 성과 ──────────────────────────────────────────────
  const saved: Record<string, string | undefined> = {
    ig: latest(channels.filter((c) => c.platform === "instagram").map((c) => readChannelInsights(c.slug)?.updatedAt)),
    yt: latest(channels.filter((c) => c.platform === "youtube").map((c) => readChannelInsights(c.slug)?.updatedAt)),
    gs: latest(channels.map((c) => readChannelSearch(c.slug)?.updatedAt)),
  };
  for (const id of ["ig", "yt", "gs"]) {
    const r = rec[id];
    const fresh = saved[id];
    const text = fresh ? `새 값 ${whenText(fresh, now)}` : "";
    if (!r) set(id, fresh ? "done" : "wait", fresh ? "새 값 저장" : "", fresh);
    else if (r.state === "run") set(id, nightBusy || hourBusy ? "run" : "bad", nightBusy || hourBusy ? "읽는 중" : "여기서 멈춤", r.at);
    else set(id, r.state === "ok" ? "done" : "bad", r.state === "ok" ? text : "값을 받지 못함", r.at);
  }
  steps.yt.next = new Date(nextRun({ minute: 0 }, now)).toISOString();
  const plans = channels.map((c) => readChannelPlan(c.slug)).filter((p) => p !== undefined);
  const items = plans.reduce((a, p) => a + p.items.length, 0);
  fromClaude("plan", items ? `제안 ${items}개` : "아직 없음", latest(plans.map((p) => p.at)));

  // ── 묶어 보기 ──────────────────────────────────────────
  const step = (id: string) => steps[id];
  const nameOf = new Map(LANES.flatMap((l) => l.steps.map((x) => [x.id, x.name] as const)));
  const sum = (ids: string[], calm: string) => {
    const bad = ids.find((i) => step(i).state === "bad");
    const on = ids.find((i) => step(i).state === "run");
    return bad ? `${nameOf.get(bad)}에서 실패` : on ? `${nameOf.get(on)} 도는 중` : calm;
  };
  const ids = (lane: string) => LANES.find((l) => l.id === lane)!.steps.map((x) => x.id);
  const lanes = {
    dev: sum(ids("dev"), step("write").state === "done" ? (settled && wrote.length ? `글 ${wrote.length}편 발행` : "") : step("write").state === "skip" ? "글감이 없는 밤" : ""),
    short: sum(ids("short"), step("rec").state === "done" ? "새 쇼츠 발행" : step("judge").state === "done" && settled && noShort?.includes("달라진 것이 없어") ? "화면에 달라진 것이 없어 건너뜀" : "건너뜀"),
    ch: sum(ids("ch"), step("post").text),
    lab: review.length ? `글 ${review.length}편이 검수를 기다림` : step("memo").text,
    ins: sum(ids("ins"), saved.yt ? `유튜브 새 값 ${whenText(saved.yt, now)}` : ""),
  };

  const today = kstDay(now);
  const isToday = (at?: string) => Boolean(at) && Date.parse(at!) >= today;
  const log: AutomationNow["log"] = [];
  const add = (at: string | undefined, text: string, more: { name?: string; claude?: boolean; bad?: boolean } = {}) => {
    if (isToday(at)) log.push({ at: at!, text, claude: more.claude ?? false, ...(more.name ? { name: more.name } : {}), ...(more.bad ? { bad: true } : {}) });
  };
  add(hour?.updated_at, "작업 기록과 새 프로젝트 확인");
  if (settled && run) add(run.at, wrote.length ? `데브로그 ${wrote.length}편 발행` : "글감이 없어 데브로그를 쓰지 않음");
  add(saved.ig, "인스타그램 성과 새 값 저장");
  add(saved.yt, "유튜브 성과 새 값 저장");
  add(saved.gs, "구글 검색 성과 새 값 저장");
  for (const c of claude) add(c.at, c.text, { name: CLAUDE_TASKS.find((t) => t.id === c.task)?.name ?? c.task, claude: true, bad: !c.ok });
  for (const id of Object.keys(steps)) if (step(id).state === "bad" && !CLAUDE_TASKS.some((t) => t.step === id)) add(step(id).at, `${nameOf.get(id)} 실패`, { bad: true });
  // 뒤에 다시 돌아 성공한 실행은 실패로 남기지 않는다
  for (const [f, name] of Object.entries(WATCH)) {
    const r = (flows[f] ?? []).find((x) => x.status === "completed" && x.conclusion !== "cancelled");
    if (r && r.conclusion !== "success" && f !== "projects.yml") add(r.updated_at, `${name} 실패`, { bad: true });
  }
  log.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  return {
    now: new Date(now).toISOString(),
    steps,
    lanes,
    deploy,
    next: nextUp(now),
    log: log.slice(0, 12),
    checks: CLAUDE_TASKS.filter((t) => !t.step).map((t) => {
      const r = claude.find((x) => x.task === t.id);
      return { id: t.id, next: new Date(nextRun(t.clock, now)).toISOString(), ...(r ? { last: r.at, text: r.text, ok: r.ok } : {}) };
    }),
    missing,
  };
}
