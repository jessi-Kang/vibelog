/**
 * 방문 기록 집계 (12/19) — 관리자 화면 /private/stats가 쓴다. 서버에서만 부른다.
 *
 * counted_events(lib/track-db.ts — events에서 만든 사람의 방문을 뺀 것)를 그 자리에서 묶어 센다. 날짜·요일·시각은 모두 한국 시간이다.
 * 방문은 탭 하나의 번호(sid)로 구분한다 — 같은 사람이 탭을 새로 열면 새 방문이 된다.
 * 머문 시간은 페이지마다 화면을 보고 있던 초를 30분에서 자른다(탭을 켜 둔 채 자리를 비운 것을 빼려고).
 */
import { hasDb } from "@/lib/db";
import { trackDb } from "@/lib/track-db";
import { getDevlogs } from "@/lib/content";
import { postPath } from "@/lib/post-id";
import { projectName } from "@/lib/project-name";
import { channelOf } from "@/lib/channels";
import channels from "@/content/channels.json";
import { labTopicOf } from "@/lib/lab";
import { fmtShort } from "@/lib/format";

/** 0은 전체 — 기록을 시작한 날부터 오늘까지 (12/19) */
export const STAT_RANGES = [7, 30, 90, 0] as const;
/** 전체 기간의 상한 — 기록은 13개월 지나면 지운다 */
const ALL_CAP = 400;
export type StatRange = (typeof STAT_RANGES)[number];

export type DayRow = {
  date: string; // YYYY-MM-DD (KST)
  visits: number;
  single: number; // 한 페이지만 보고 나간 방문
  views: number;
  sec: number; // 떠난 페이지들의 머문 초 합
  leaves: number;
  postViews: number; // 글 페이지를 연 (방문, 글) 쌍
  postEnds: number; // 그중 끝까지 내린 쌍
  post: boolean; // 그날 글이 나왔는가
};

export type Totals = Omit<DayRow, "date" | "post">;

export type Stats = {
  days: StatRange;
  from: string;
  to: string;
  daily: DayRow[];
  prevDaily: DayRow[];
  sources: { label: string; visits: number; views: number; single: number; sec: number; leaves: number }[];
  funnel: { visits: number; multi: number; post: number; half: number; end: number };
  ctr: { at: string; label: string; imp: number; click: number }[];
  heat: number[][]; // [월..일][0..23시] 방문 수
  pages: { path: string; label: string; views: number; people: number; sec: number; leaves: number; ends: number }[];
  media: { id: string; kind: string; label: string; opens: number; p25: number; p50: number; p75: number; p100: number }[];
  tabs: { key: string; n: number }[];
  shares: { key: string; n: number }[];
  search: { open: number; picked: number };
  lang: { switched: number; startEn: number; sessions: number };
};

const TZ = "Asia/Seoul";
const SEC_CAP = 1800;

/** 자리 이름 — components/*의 ev("자리", …)와 맞춘다. 목록에 없는 자리는 이름 그대로 보인다 */
const AT_LABEL: Record<string, string> = {
  "project-card": "홈 프로젝트 카드",
  "project-row": "쉬는 프로젝트 줄",
  "latest-log": "홈 최근 로그",
  "log-row": "글 목록 줄",
  "short-card": "쇼츠 카드",
  "channel-card": "홈 채널 카드",
  "channel-row": "쉬는 채널 줄",
  "lab-card": "홈 실험실 카드",
  "lab-row": "쉬는 주제 줄",
  "note-row": "메모 줄",
  "research-row": "리서치 줄",
  "post-card": "채널 게시물",
  "post-end-project": "글 끝 프로젝트 링크",
  "post-end-next": "글 끝 최근 데브로그",
  "post-same-source": "글 옆 같은 출처의 다른 날",
  "post-about": "글 머리 프로젝트 설명",
  "post-meta-source": "글 머리 출처 이름",
  "post-research": "랩로그 옆 리서치",
  tab: "탭",
  nav: "헤더 메뉴",
  "nav-bottom": "폰 아래 메뉴",
  logo: "로고",
  back: "돌아가기",
  "section-more": "칸 제목 옆 전체 보기",
  "card-link": "소개 카드 링크",
  "note-log": "메모에서 글로",
  "research-log": "리서치에서 글로",
  "research-topic": "리서치에서 주제로",
  "worklog-log": "작업 기록에서 글로",
  "share-landing": "공유 주소 안내에서 이동",
  "doc-link": "소개·규칙 페이지 링크",
  "not-found": "없는 페이지 안내",
};

const SHARE_LABEL: Record<string, string> = {
  post: "글",
  short: "쇼츠",
  cpost: "게시물",
  note: "메모",
  research: "리서치",
  project: "프로젝트",
  channel: "채널",
  lab: "주제",
  home: "홈",
  worklog: "작업 기록",
};

const SOURCE_LABEL: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "인스타그램"],
  [/^instagram$|^ig$/i, "인스타그램"],
  [/(^|\.)youtube\.com$|^youtu\.be$/, "유튜브"],
  [/^youtube$/i, "유튜브"],
  [/(^|\.)google\.[a-z.]+$/, "구글"],
  [/(^|\.)naver\.com$/, "네이버"],
  [/(^|\.)bing\.com$/, "빙"],
  [/(^|\.)github\.com$/, "GitHub"],
  [/^t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, "X"],
  [/(^|\.)threads\.(net|com)$/, "스레드"],
  [/(^|\.)facebook\.com$/, "페이스북"],
  [/(^|\.)linkedin\.com$|^lnkd\.in$/, "링크드인"],
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, "ChatGPT"],
  [/(^|\.)perplexity\.ai$/, "퍼플렉시티"],
];

function sourceLabel(src: string): string {
  const s = src.trim().toLowerCase();
  if (!s) return "바로 들어옴";
  if (s === "post-end") return "글 끝 링크";
  for (const [re, label] of SOURCE_LABEL) if (re.test(s)) return label;
  return s;
}

const KIND_WORD = { project: "데브로그", channel: "채널로그", lab: "랩로그" } as const;

/** 채널 이름 — 인스타그램과 유튜브에 같은 이름의 채널이 있으면 어느 쪽인지 붙인다 */
function channelName(slug: string): string {
  const c = channelOf(slug);
  if (!c) return slug;
  const twin = channels.some((x) => x.slug !== slug && x.name === c.name);
  return twin ? `${c.name} ${c.platform === "youtube" ? "유튜브" : "인스타그램"}` : c.name;
}

/** 주소 → 사람이 읽는 이름. 모르는 주소는 주소 그대로 */
function labeler(): (path: string) => string {
  const posts = new Map<string, string>();
  for (const d of getDevlogs(undefined, { all: true })) {
    const name = d.channel ? channelName(d.repo) : d.lab ? (labTopicOf(d.repo)?.name ?? d.repo) : projectName(d.repo);
    const word = d.channel ? KIND_WORD.channel : d.lab ? KIND_WORD.lab : d.intro ? "소개 글" : KIND_WORD.project;
    posts.set(postPath(d), `${fmtShort(d.date)} ${name} ${word}`);
  }
  const fixed: Record<string, string> = {
    "/": "홈",
    "/about": "소개",
    "/about/rules": "커밋 규칙",
    "/about/privacy": "개인정보 안내",
    "/projects": "프로젝트 목록",
    "/channels": "채널 목록",
    "/lab": "실험실",
    "/log": "전체 글",
    "/shorts": "쇼츠 모음",
  };
  return (raw: string) => {
    const path = raw.split(/[?#]/)[0].replace(/\/$/, "") || "/";
    if (fixed[path]) return fixed[path];
    if (posts.has(path)) return posts.get(path)!;
    const m = path.match(/^\/(projects|channels|lab)\/([^/]+)(?:\/([^/]+))?/);
    if (m) {
      const name = m[1] === "projects" ? projectName(m[2]) : m[1] === "channels" ? channelName(m[2]) : (labTopicOf(m[2])?.name ?? m[2]);
      const tab: Record<string, string> = { shorts: "쇼츠", posts: "게시물", insights: "성과", worklog: "작업 기록", notes: "메모", research: "리서치", r: "리서치", design: "디자인 가이드" };
      return m[3] ? `${name} ${tab[m[3]] ?? m[3]}` : name;
    }
    const s = path.match(/^\/s\/c\/([^/]+)\//);
    if (s) return `${channelName(s[1])} 게시물`;
    return path;
  };
}

function mediaLabel(id: string, kind: string, label: (p: string) => string): string {
  if (id.startsWith("/")) {
    const base = label(id);
    return kind === "short" && id.startsWith("/p/") ? `${base} 쇼츠` : base;
  }
  return id.length > 40 ? `${id.slice(0, 40)}…` : id;
}

/** KST 오늘에서 n일 전 날짜 (YYYY-MM-DD) */
function kstDate(offsetDays: number): string {
  const now = new Date(Date.now() + 9 * 3600_000 - offsetDays * 86_400_000);
  return now.toISOString().slice(0, 10);
}
const kstStart = (d: string) => new Date(`${d}T00:00:00+09:00`);

function publishDays(): Set<string> {
  const out = new Set<string>();
  for (const d of getDevlogs(undefined, { all: true })) {
    out.add(d.publishedAt ? new Date(new Date(d.publishedAt).getTime() + 9 * 3600_000).toISOString().slice(0, 10) : d.date);
  }
  return out;
}

const n = (v: unknown) => Number(v ?? 0) || 0;

export function isStatRange(v: unknown): v is StatRange {
  return STAT_RANGES.includes(Number(v) as StatRange);
}

export async function getStats(range: StatRange): Promise<Stats | null> {
  if (!hasDb()) return null;
  const s = await trackDb();
  const to = kstDate(0);
  // 전체는 첫 기록 날부터 센다. 비교할 앞 기간이 없으므로 앞 기간은 비운다
  let days: number = range;
  if (range === 0) {
    const [first] = await s`select (min(at) at time zone ${TZ})::date::text d from counted_events`;
    const d = first?.d as string | undefined;
    days = d ? Math.min(ALL_CAP, Math.max(1, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86_400_000) + 1)) : 1;
  }
  const from = kstDate(days - 1);
  const pfrom = range === 0 ? from : kstDate(days * 2 - 1);
  const start = kstStart(from);
  const pstart = kstStart(pfrom);
  const label = labeler();
  const pubs = publishDays();
  const dayList = (a: string, count: number) =>
    Array.from({ length: count }, (_, i) => new Date(kstStart(a).getTime() + i * 86_400_000 + 9 * 3600_000).toISOString().slice(0, 10));
  const blank = (date: string): DayRow => ({ date, visits: 0, single: 0, views: 0, sec: 0, leaves: 0, postViews: 0, postEnds: 0, post: pubs.has(date) });
  const empty: Stats = {
    days: range,
    from,
    to,
    daily: dayList(from, days).map(blank),
    prevDaily: range === 0 ? [] : dayList(pfrom, days).map(blank),
    sources: [],
    funnel: { visits: 0, multi: 0, post: 0, half: 0, end: 0 },
    ctr: [],
    heat: Array.from({ length: 7 }, () => Array(24).fill(0)),
    pages: [],
    media: [],
    tabs: [],
    shares: [],
    search: { open: 0, picked: 0 },
    lang: { switched: 0, startEn: 0, sessions: 0 },
  };

  const [visitDays, viewDays, leaveDays, readDays, sources, funnel, ctr, heat, pages, media, misc] = await Promise.all([
    s`
      with v as (select sid, min(at) f, count(*) c from counted_events where name = 'view' and at >= ${pstart} group by sid)
      select (f at time zone ${TZ})::date::text d, count(*)::int visits, count(*) filter (where c = 1)::int single
      from v group by 1`,
    s`select (at at time zone ${TZ})::date::text d, count(*)::int views from counted_events where name = 'view' and at >= ${pstart} group by 1`,
    s`
      select (at at time zone ${TZ})::date::text d,
        coalesce(sum(least(greatest((props->>'sec')::numeric, 0), ${SEC_CAP})), 0)::float sec, count(*)::int leaves
      from counted_events where name = 'leave' and at >= ${pstart} and props ? 'sec' group by 1`,
    s`
      with pv as (
        select distinct sid, path, (at at time zone ${TZ})::date::text d from counted_events
        where name = 'view' and path like '/p/%' and at >= ${pstart}),
      pe as (
        select distinct sid, path from counted_events
        where name = 'depth' and props->>'pct' = '100' and path like '/p/%' and at >= ${pstart})
      select pv.d, count(*)::int post_views, count(pe.sid)::int post_ends from pv left join pe using (sid, path) group by pv.d`,
    s`
      with ss as (
        select distinct on (sid) sid, coalesce(nullif(props->>'utm_source', ''), props->>'ref', '') src
        from counted_events where name = 'session' and at >= ${start} order by sid, at),
      v as (select sid, count(*) c from counted_events where name = 'view' and at >= ${start} group by sid),
      l as (
        select sid, sum(least(greatest((props->>'sec')::numeric, 0), ${SEC_CAP}))::float sec, count(*) c
        from counted_events where name = 'leave' and at >= ${start} and props ? 'sec' group by sid)
      select ss.src, count(*)::int visits, sum(v.c)::int views, count(*) filter (where v.c = 1)::int single,
        coalesce(sum(l.sec), 0)::float sec, coalesce(sum(l.c), 0)::int leaves
      from ss join v using (sid) left join l using (sid) group by ss.src`,
    s`
      with v as (select sid, count(*) c from counted_events where name = 'view' and at >= ${start} group by sid),
      p as (
        select sid, bool_or(name = 'view') opened,
          bool_or(name = 'depth' and (props->>'pct')::numeric >= 50) half,
          bool_or(name = 'depth' and props->>'pct' = '100') ended
        from counted_events where path like '/p/%' and name in ('view', 'depth') and at >= ${start} group by sid)
      select count(*)::int visits, count(*) filter (where v.c >= 2)::int multi,
        count(*) filter (where p.opened)::int post, count(*) filter (where p.opened and p.half)::int half,
        count(*) filter (where p.opened and p.ended)::int ended
      from v left join p using (sid)`,
    s`
      select props->>'at' as place, count(*) filter (where name = 'imp')::int imp, count(*) filter (where name = 'click')::int click
      from counted_events where name in ('imp', 'click') and at >= ${start} and props->>'at' <> 'tab' group by 1`,
    s`
      with v as (select sid, min(at) f from counted_events where name = 'view' and at >= ${start} group by sid)
      select extract(isodow from f at time zone ${TZ})::int dow, extract(hour from f at time zone ${TZ})::int hr, count(*)::int c
      from v group by 1, 2`,
    s`
      with pv as (
        select path, count(*)::int views, count(distinct sid)::int people from counted_events
        where name = 'view' and at >= ${start} group by path order by views desc limit 12),
      lv as (
        select path, sum(least(greatest((props->>'sec')::numeric, 0), ${SEC_CAP}))::float sec, count(*)::int c
        from counted_events where name = 'leave' and at >= ${start} and props ? 'sec' and path in (select path from pv) group by path),
      dv as (
        select path, count(distinct sid)::int ends from counted_events
        where name = 'depth' and props->>'pct' = '100' and at >= ${start} and path in (select path from pv) group by path)
      select pv.path, pv.views, pv.people, coalesce(lv.sec, 0)::float sec, coalesce(lv.c, 0)::int leaves, coalesce(dv.ends, 0)::int ends
      from pv left join lv using (path) left join dv using (path) order by pv.views desc`,
    s`
      with o as (
        select props->>'kind' kind, props->>'id' id, count(distinct sid)::int opens from counted_events
        where name = 'media_open' and props->>'kind' in ('short', 'youtube') and at >= ${start}
        group by 1, 2 order by opens desc limit 5),
      p as (
        select props->>'id' id, (props->>'pct')::int pct, count(distinct sid)::int c from counted_events
        where name = 'media_progress' and at >= ${start} and props->>'id' in (select id from o) group by 1, 2)
      select o.kind, o.id, o.opens,
        coalesce(max(p.c) filter (where p.pct = 25), 0)::int p25, coalesce(max(p.c) filter (where p.pct = 50), 0)::int p50,
        coalesce(max(p.c) filter (where p.pct = 75), 0)::int p75, coalesce(max(p.c) filter (where p.pct = 100), 0)::int p100
      from o left join p using (id) group by o.kind, o.id, o.opens order by o.opens desc`,
    s`
      select 'tab' g, props->>'id' k, count(*)::int c from counted_events where name = 'click' and props->>'at' = 'tab' and at >= ${start} group by 2
      union all
      select 'share', props->>'kind', count(*)::int from counted_events where name = 'share' and at >= ${start} group by 2
      union all
      select 'search_open', '', count(*)::int from counted_events where name = 'search_open' and at >= ${start}
      union all
      select 'search_pick', '', count(distinct sid)::int from counted_events where name = 'search_pick' and at >= ${start}
      union all
      select 'lang', '', count(*)::int from counted_events where name = 'lang' and props->>'to' = 'en' and at >= ${start}
      union all
      select 'start_en', '', count(*)::int from counted_events where name = 'session' and props->>'lang' = 'en' and at >= ${start}
      union all
      select 'sessions', '', count(*)::int from counted_events where name = 'session' and at >= ${start}`,
  ]);

  const byDay = new Map<string, DayRow>();
  for (const d of [...empty.prevDaily, ...empty.daily]) byDay.set(d.date, { ...d });
  for (const r of visitDays) {
    const d = byDay.get(r.d);
    if (d) Object.assign(d, { visits: n(r.visits), single: n(r.single) });
  }
  for (const r of viewDays) {
    const d = byDay.get(r.d);
    if (d) d.views = n(r.views);
  }
  for (const r of leaveDays) {
    const d = byDay.get(r.d);
    if (d) Object.assign(d, { sec: n(r.sec), leaves: n(r.leaves) });
  }
  for (const r of readDays) {
    const d = byDay.get(r.d);
    if (d) Object.assign(d, { postViews: n(r.post_views), postEnds: n(r.post_ends) });
  }

  // 같은 이름으로 묶이는 들어온 곳(l.instagram.com·instagram.com 등)을 합친다
  const src = new Map<string, Stats["sources"][number]>();
  for (const r of sources) {
    const key = sourceLabel(String(r.src ?? ""));
    const cur = src.get(key) ?? { label: key, visits: 0, views: 0, single: 0, sec: 0, leaves: 0 };
    cur.visits += n(r.visits);
    cur.views += n(r.views);
    cur.single += n(r.single);
    cur.sec += n(r.sec);
    cur.leaves += n(r.leaves);
    src.set(key, cur);
  }

  const heatGrid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of heat) heatGrid[n(r.dow) - 1][n(r.hr)] = n(r.c);

  const f = funnel[0] ?? {};
  const pick = (g: string) => misc.filter((r) => r.g === g);
  const one = (g: string) => n(pick(g)[0]?.c);

  return {
    ...empty,
    daily: empty.daily.map((d) => byDay.get(d.date)!),
    prevDaily: empty.prevDaily.map((d) => byDay.get(d.date)!),
    sources: [...src.values()].sort((a, b) => b.visits - a.visits),
    funnel: { visits: n(f.visits), multi: n(f.multi), post: n(f.post), half: n(f.half), end: n(f.ended) },
    ctr: ctr
      .filter((r) => r.place)
      .map((r) => ({ at: String(r.place), label: AT_LABEL[String(r.place)] ?? String(r.place), imp: n(r.imp), click: n(r.click) }))
      .sort((a, b) => b.imp - a.imp),
    heat: heatGrid,
    pages: pages.map((r) => ({
      path: String(r.path),
      label: label(String(r.path)),
      views: n(r.views),
      people: n(r.people),
      sec: n(r.sec),
      leaves: n(r.leaves),
      ends: n(r.ends),
    })),
    media: media.map((r) => ({
      id: String(r.id),
      kind: String(r.kind),
      label: mediaLabel(String(r.id), String(r.kind), label),
      opens: n(r.opens),
      p25: n(r.p25),
      p50: n(r.p50),
      p75: n(r.p75),
      p100: n(r.p100),
    })),
    tabs: pick("tab")
      .map((r) => ({ key: String(r.k ?? ""), n: n(r.c) }))
      .sort((a, b) => b.n - a.n),
    shares: pick("share")
      .map((r) => ({ key: SHARE_LABEL[String(r.k)] ?? String(r.k ?? "기타"), n: n(r.c) }))
      .sort((a, b) => b.n - a.n),
    search: { open: one("search_open"), picked: one("search_pick") },
    lang: { switched: one("lang"), startEn: one("start_en"), sessions: one("sessions") },
  };
}
