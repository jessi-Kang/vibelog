"use client";
/**
 * 홈 통계 칸 + 잔디 — 한 덩어리다. 통계는 메뉴 갈래마다 원료·글의 최근 7일 수, 잔디는 그 7일의 커밋.
 *
 * 수치는 방문 시점 실시간이다. 낮에 커밋해도 숫자가 올라야 한다. 페이지는 정적 빌드라 서버 값이 굳으므로 숫자만 따로 받아 온다.
 *
 * 받아 오는 곳은 우리 `/api/commits`다. 전에는 여기서 GitHub 공개 API를 직접
 * 불렀는데 그게 IP당 시간당 60회라 새로고침 몇 번에 403이 떨어지고 화면이
 * 조용히 저장값으로 되돌아갔다 (브라우저 콘솔에서 드러났다). 서버가 5분에 한 번
 * 세서 나눠주면 요청 수가 방문자 수와 무관해진다.
 *
 * 한 응답에 오늘 수·이번 주 수·오늘의 시간별 줄이 함께 온다. 숫자와 잔디의
 * 오늘 줄이 같은 목록에서 나오므로 둘이 어긋날 수가 없다.
 *
 * 못 받으면(오프라인·GitHub 장애) 파이프라인이 밤에 정산해 둔 저장값으로
 * 폴백하되, countsDate가 어제 것이면 "오늘"은 0으로 본다 (KST 자정 리셋).
 *
 * 배치: 좁은 화면에선 통계가 한 줄로 흐르고 잔디가 아래. md부터는 통계가
 * 2×2 격자로 서고 잔디가 옆에 선다 — 넓은 화면에서 왼쪽이
 * 한 줄만 있으면 빈약해 보였다.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addDays,
  HEATMAP_DAYS,
  hourRows,
  todayKst,
  type CommitHours,
  type LiveCounts,
  type PostMark,
} from "@/lib/commit-hours";
import { fmtNum } from "@/lib/format";
import { CommitHeatmap } from "./commit-heatmap";
import { T } from "./lang";
import { loadLiveChannelPosts } from "./live-channel-posts";
import { usePrivate } from "./private-data";
import type { RecordTimes } from "@/lib/content";

export interface FactSource {
  /** 저장된 카운트의 기준 날짜(KST) — 오늘이 아니면 todayCommits는 어제 것 */
  countsDate?: string;
  todayCommits?: number;
  weekCommits?: number;
}

function Fact({ n, label }: { n: number | string; label: ReactNode }) {
  const zero = n === 0 || n === "—";
  return (
    <span className="inline-flex items-baseline gap-1.5 md:flex-col md:items-start md:gap-1">
      <b
        suppressHydrationWarning // 실시간 값은 클라이언트에서 갱신된다
        className={`font-alnum text-md font-bold leading-none tabular-nums tracking-[-.02em] md:text-xl lg:text-2xl ${
          zero ? "text-muted" : "text-accent"
        }`}
      >
        {typeof n === "number" ? fmtNum(n) : n}
      </b>
      {/* 통계 줄만 영문·숫자를 고정폭으로 그린다(--font-alnum, 한글은 Noto Sans KR) (12/11).
          font-mono로 두면 띄어쓰기까지 고정폭이라 한글 이름의 단어 사이가 벌어졌다.
          데스크톱은 숫자를 키운 만큼 이름도 키운다 */}
      <span className="font-alnum md:text-2xs lg:text-sm">{label}</span>
    </span>
  );
}

export function HomeStats({
  sources,
  hours,
  buildDate,
  posts = [],
  records,
}: {
  sources: FactSource[];
  /** 갈래별 원료·글의 날짜 — 최근 7일로 센다 (lib/content.ts getRecordTimes) */
  records: RecordTimes;
  /** 채널 게시물 — 잔디의 그 시간 칸에 밑줄로 */
  posts?: PostMark[];
  hours: CommitHours;
  /** 빌드 시점의 오늘(KST) — 마운트 전 첫 렌더용 (홈은 정적 빌드다) */
  buildDate: string;
}) {
  const [today, setToday] = useState(buildDate);
  const [live, setLive] = useState<LiveCounts | null>(null);

  useEffect(() => setToday(todayKst()), []);

  useEffect(() => {
    let dead = false;
    const load = async () => {
      try {
        const res = await fetch("/api/commits");
        if (!res.ok) return;
        const data = (await res.json()) as LiveCounts | { error: string };
        // 서버가 못 셌으면 error만 온다 — 그때는 저장값을 그대로 쓴다
        if (dead || !("today" in data)) return;
        setLive(data);
      } catch {
        // 오프라인 — 저장값 폴백 유지
      }
    };
    void load();
    // 열어 둔 화면도 따라오게 5분마다 (서버 캐시와 같은 주기라 GitHub엔 더 안 간다)
    const id = setInterval(() => void load(), 5 * 60_000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, []);

  // 채널 작업 — 게시물이 나오지 않은 날에도 한 일이 잔디에 보이게 커밋처럼 더한다 (12/30, lib/channel-work.ts)
  const [works, setWorks] = useState<PostMark[]>([]);
  useEffect(() => {
    let dead = false;
    const load = () =>
      fetch("/api/channel-work")
        .then((r) => (r.ok ? (r.json() as Promise<{ times?: string[] }>) : null))
        .then((d) => {
          if (!dead && Array.isArray(d?.times)) setWorks(d.times.map((at) => ({ at })));
        })
        .catch(() => {});
    void load();
    const id = setInterval(() => void load(), 5 * 60_000);
    return () => {
      dead = true;
      clearInterval(id);
    };
  }, []);

  // 폴백(저장값)
  const storedWeek = sources.reduce((n, s) => n + (s.weekCommits ?? 0), 0);

  // 열어 둔 화면이 자정을 넘기면 서버가 센 날짜가 어제 것이 된다 — 그때는
  // 오늘 값으로 쓰지 않는다 (다음 재조회가 새 날짜로 채운다)
  const fresh = live && live.date === today ? live : null;

  const grid = useMemo(
    () => hourRows(hours, today, fresh?.row ?? null),
    [hours, today, fresh],
  );

  // 새 게시물 — 채널로그 글이 되기 전 게시물은 밤 실행 전까지 빌드에 없다. 채널 페이지와 같은 요청을 받아 더한다
  const [livePosts, setLivePosts] = useState<string[]>([]);
  useEffect(() => {
    let dead = false;
    void Promise.all(records.channels.map(loadLiveChannelPosts)).then((lists) => {
      if (!dead) setLivePosts(lists.flat().map((p) => p.postedAt));
    });
    return () => {
      dead = true;
    };
  }, [records.channels]);

  // 관리자 화면은 숨긴 것까지 센다 — 숨긴 글, 하나씩 숨긴 게시물·메모, 아직 공개된 랩로그에 들어가지 않은 메모·리서치
  const priv = usePrivate();

  /**
   * 무엇을 세는가 (12/13): 메뉴의 갈래마다 원료 하나와 그 원료로 쓴 글 하나 — 프로젝트는 커밋·데브로그,
   * 채널은 게시물·채널로그, 실험실은 메모(리서치 포함)·랩로그. 윗줄이 원료, 아랫줄이 글이고 열은 메뉴 순서다.
   * 모두 잔디와 같은 최근 7일(오늘 포함, KST). 갈래가 늘면 열을 하나 더한다
   */
  const from = addDays(today, -6);
  const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
  const inWeek = (d: string) => d >= from && d <= today;
  const countTimes = (list: string[]) =>
    new Set(list.filter((t) => !Number.isNaN(new Date(t).getTime())).map((t) => new Date(t).toISOString())).size;
  const weekTimes = (list: string[]) => countTimes(list.filter((t) => inWeek(kst(t))));

  const chanSlugs = new Set([...records.channels, ...(priv?.channels ?? []).map((c) => c.slug)]);
  const labSlugs = new Set((priv?.lab ?? []).map((t) => t.slug));
  const hiddenLogs = (priv?.devlogs ?? []).filter((d) => inWeek(d.date));
  const hiddenOf = (kind: "devlog" | "channel" | "lab") =>
    hiddenLogs.filter((d) => (chanSlugs.has(d.repo) || d.channelPosts ? "channel" : labSlugs.has(d.repo) || d.until ? "lab" : "devlog") === kind).length;

  const postTimes = [
    ...records.posts,
    ...livePosts,
    ...(priv?.hiddenChannelPosts ?? []).map((p) => p.postedAt),
    ...hiddenLogs.flatMap((d) => (d.channelPosts ?? []).map((p) => p.postedAt)),
  ];
  const noteTimes = [
    ...records.notes,
    ...(priv?.hiddenLabNotes ?? []).map((n) => n.at),
    ...Object.values(priv?.labPending ?? {}).flatMap((p) => [...p.notes.map((n) => n.at), ...p.research.map((r) => r.at)]),
  ];

  // 잔디도 같은 원료로 칠한다 — 같은 게시물이 빌드 기록과 새 게시물 양쪽에 있을 수 있어 시각으로 한 번만
  const uniq = (list: string[]) => [...new Set(list.filter((t) => !Number.isNaN(new Date(t).getTime())).map((t) => new Date(t).toISOString()))];
  const heatPosts = uniq([...posts.map((p) => p.at), ...postTimes]).map((at) => ({ at }));
  // 메모는 겹쳐 오는 길이 없다(공개 메모·숨긴 메모·공개 전 메모가 서로 다른 곳에서 온다) — 한꺼번에 올린 메모는
  // 시각이 같아서, 시각으로 한 번만 세던 때는 8개가 5개로 나왔다 (12/15)
  const heatNotes = noteTimes.filter((t) => !Number.isNaN(new Date(t).getTime())).map((at) => ({ at }));
  // 글이 나온 시간 — 칸을 흰 계열로 칠한다 (12/14). 관리자 화면은 숨긴 글·검수 중 랩로그도
  const heatLogs = uniq([...records.published, ...hiddenLogs.flatMap((d) => (d.publishedAt ? [d.publishedAt] : []))]).map((at) => ({ at }));

  const facts: [string, number | string, ReactNode][] =
    sources.length === 0
      ? [["w", "—", <T key="w" ko="첫 실행 대기" en="waiting for first run" />]]
      : [
          ["k", fresh?.week ?? storedWeek, <T key="k" ko="커밋" en="commits" />],
          ["p", weekTimes(postTimes), <T key="p" ko="게시물" en="posts" />],
          ["n", noteTimes.filter((t) => !Number.isNaN(new Date(t).getTime()) && inWeek(kst(t))).length, <T key="n" ko="메모" en="notes" />],
          ["d", records.devlogs.filter(inWeek).length + hiddenOf("devlog"), <T key="d" ko="데브로그" en="devlogs" />],
          ["c", records.channelLogs.filter(inWeek).length + hiddenOf("channel"), <T key="c" ko="채널로그" en="channel logs" />],
          ["l", records.labLogs.filter(inWeek).length + hiddenOf("lab"), <T key="l" ko="랩로그" en="lab logs" />],
        ];

  return (
    /* 위아래 여백을 같게 — 위 14 / 아래 49로 블록이 위로 치우쳐 있었다
       */
    <div className="flex flex-col gap-4 border-t border-line pt-6 md:flex-row md:items-center md:justify-between md:gap-8">
      {/* 좁은 화면에서도 2단 격자 — 한 줄로 흘리면 "3 + 1"로 애매하게 끊긴다
          */}
      {/* 데스크톱은 잔디 옆에 나란히 두고 위아래 끝을 잔디 칸 덩어리에 맞춘다 (12/14) — "최근 7일"은 잔디 첫 줄
          높이에, 숫자 아랫줄은 잔디 마지막 줄에. 세로 가운데로 맞추던 때는 헤더가 잔디 위로 떠 보였다.
          아래 18px은 잔디 밑 시각 눈금 줄(12px + 간격 6px, commit-heatmap.tsx에서 못 박음)이다 */}
      <div className="flex flex-col gap-3 md:max-w-[440px] md:flex-1 md:self-stretch md:justify-between md:gap-4 md:pb-[18px] lg:max-w-[480px] lg:gap-5">
        <h2 className="m-0 font-alnum text-xs font-normal text-muted md:text-2xs lg:text-sm">
          <T ko="최근 7일" en="Last 7 days" />
        </h2>
        <div className="grid grid-cols-3 gap-x-5 gap-y-3.5 font-mono text-xs leading-snug text-muted md:gap-x-6 md:gap-y-4 lg:gap-y-5">
          {facts.map(([k, n, l]) => (
            <Fact key={k} n={n} label={l} />
          ))}
        </div>
      </div>
      <div className="md:w-[56%] md:flex-none lg:w-[552px]">
        <CommitHeatmap rows={grid.rows} days={HEATMAP_DAYS} posts={heatPosts} notes={heatNotes} works={works} logs={heatLogs} />
      </div>
    </div>
  );
}
