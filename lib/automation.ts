/**
 * 자동화 화면(/private/automation, 12/30)의 흐름과 예약 — 서버(lib/automation-server.ts)와 화면(components/automation.tsx),
 * 기록 명령(scripts/automation-log.ts)이 같이 쓴다. 값을 읽지 않는 순수 정의만 둔다.
 *
 * 자동화를 더하거나 시각을 바꾸면 여기도 고친다: 단계는 LANES, Claude 예약 작업은 CLAUDE_TASKS, 그 밖의 시계는 CLOCKS.
 */
import type { StepIcon } from "./automation-icons";

export type StepState = "done" | "run" | "ask" | "bad" | "skip" | "wait";
export type Who = "auto" | "claude" | "me";

export interface StepDef {
  id: string;
  name: string;
  icon: StepIcon;
  who: Who;
  /** 그림에서의 자리 — 열과 줄(0.5는 두 줄의 가운데) */
  x: number;
  y: number;
  /** 다음 단계. "deploy"는 사이트 배포 */
  to: string[];
}

export interface LaneDef {
  id: string;
  name: string;
  when: string;
  rows: number;
  steps: StepDef[];
}

const s = (id: string, name: string, icon: StepIcon, who: Who, x: number, y: number, ...to: string[]): StepDef => ({ id, name, icon, who, x, y, to });

export const LANES: LaneDef[] = [
  {
    id: "dev",
    name: "데브로그",
    when: "매일 04:00",
    rows: 1,
    steps: [
      s("commit", "커밋 모으기", "git-commit", "auto", 0, 0, "safe"),
      s("safe", "안전 검사", "shield-check", "auto", 1, 0, "write"),
      s("write", "글쓰기", "pencil", "auto", 2, 0, "read", "judge"),
      s("read", "읽기 검사", "checks", "auto", 3, 0, "fig"),
      s("fig", "그림 넣기", "photo", "auto", 4, 0, "fix"),
      s("fix", "빠진 것 채우기", "tool", "claude", 5, 0, "deploy"),
    ],
  },
  {
    id: "short",
    name: "쇼츠",
    when: "글이 나온 밤",
    rows: 1,
    steps: [
      s("judge", "만들지 판단", "player-play", "auto", 3, 0, "script"),
      s("script", "대본", "file-text", "auto", 4, 0, "voice"),
      s("voice", "목소리", "microphone", "auto", 5, 0, "rec"),
      s("rec", "녹화와 렌더", "movie", "auto", 6, 0, "deploy"),
    ],
  },
  {
    id: "ch",
    name: "채널로그",
    when: "매일 05:17",
    rows: 2,
    steps: [
      s("post", "게시물 받기", "inbox", "auto", 0, 0, "ctx"),
      s("work", "작업 기록 받기", "notebook", "auto", 0, 1, "ctx"),
      s("ctx", "맥락 보기", "link", "claude", 1, 0.5, "cw"),
      s("cw", "글쓰기", "pencil", "claude", 2, 0.5, "deploy"),
    ],
  },
  {
    id: "lab",
    name: "랩로그",
    when: "메모를 받을 때",
    rows: 1,
    steps: [
      s("memo", "메모", "message-circle", "me", 0, 0, "res"),
      s("res", "정리와 리서치", "search", "claude", 1, 0, "lctx"),
      s("lctx", "맥락 보기", "link", "claude", 2, 0, "lw"),
      s("lw", "글쓰기", "pencil", "claude", 3, 0, "rev"),
      s("rev", "검수", "eyeglass", "me", 4, 0, "open"),
      s("open", "공개", "world-upload", "auto", 5, 0, "deploy"),
    ],
  },
  {
    id: "ins",
    name: "성과",
    when: "매일 04:00, 유튜브는 매시간",
    rows: 3,
    steps: [
      s("ig", "인스타그램", "brand-instagram", "auto", 0, 0, "plan"),
      s("yt", "유튜브", "brand-youtube", "auto", 0, 1, "plan"),
      s("gs", "구글 검색", "search", "auto", 0, 2, "plan"),
      s("plan", "다음에 할 것", "list-check", "claude", 1, 1, "deploy"),
    ],
  },
];

/** 언제 도나 (한국 시간). days: 요일(0=일) 또는 홀수 날짜, 없으면 매일. minute만 있으면 매시간 */
export interface Clock {
  hour?: number;
  minute: number;
  weekday?: number;
  oddDays?: boolean;
}

export interface ClaudeTask {
  /** 기록에 적는 이름 — scripts/automation-log.ts done <id> */
  id: string;
  name: string;
  when: string;
  clock: Clock;
  /** 흐름 안의 단계로 보이는 작업 — 없으면 "Claude 정기 점검"에 줄로 보인다 */
  step?: string;
}

export const CLAUDE_TASKS: ClaudeTask[] = [
  { id: "channel-context", name: "채널로그 맥락 보기", when: "매일 05:17", clock: { hour: 5, minute: 17 }, step: "ctx" },
  { id: "night-fix", name: "빠진 것 채우기", when: "매일 05:37", clock: { hour: 5, minute: 37 }, step: "fix" },
  { id: "channel-plan", name: "다음에 할 것", when: "매주 월 11:17", clock: { hour: 11, minute: 17, weekday: 1 }, step: "plan" },
  { id: "perplexity-review", name: "퍼플렉시티 답 검토", when: "매일 09:47", clock: { hour: 9, minute: 47 } },
  { id: "style-research", name: "말맛 점검", when: "2일마다 10:23", clock: { hour: 10, minute: 23, oddDays: true } },
  { id: "service-check", name: "서비스 점검", when: "매주 월 13:46", clock: { hour: 13, minute: 46, weekday: 1 } },
];

const CLOCKS: { name: string; clock: Clock }[] = [
  { name: "데브로그와 성과", clock: { hour: 4, minute: 0 } },
  { name: "유튜브 성과, 작업 기록", clock: { minute: 0 } },
];

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
/** 그 시각이 든 한국 날짜의 0시 (UTC ms) */
export const kstDay = (ms: number): number => Math.floor((ms + KST) / DAY) * DAY - KST;

/** now 뒤에 처음 도는 시각 */
export function nextRun(c: Clock, now: number): number {
  if (c.hour === undefined) {
    const h = Math.floor(now / 3_600_000) * 3_600_000 + c.minute * 60_000;
    return h > now ? h : h + 3_600_000;
  }
  for (let d = kstDay(now); ; d += DAY) {
    const at = d + c.hour * 3_600_000 + c.minute * 60_000;
    const local = new Date(d + KST);
    if (at <= now) continue;
    if (c.weekday !== undefined && local.getUTCDay() !== c.weekday) continue;
    if (c.oddDays && local.getUTCDate() % 2 === 0) continue;
    return at;
  }
}

/** 가장 먼저 도는 것. 같은 시각이면 앞에 적은 것 */
export function nextUp(now: number): { name: string; at: string } {
  const all = [...CLOCKS, ...CLAUDE_TASKS].map((x) => ({ name: x.name, at: nextRun(x.clock, now) }));
  const first = all.reduce((a, b) => (b.at < a.at ? b : a));
  return { name: first.name, at: new Date(first.at).toISOString() };
}

const p2 = (n: number) => String(n).padStart(2, "0");
/** 오늘이면 "05:41", 아니면 "12/28". 앞으로 올 시각은 `ahead`로 "내일 05:17", "1/4 13:46" */
export function whenText(iso: string, now: number, ahead = false): string {
  const t = Date.parse(iso);
  const d = new Date(t + KST);
  const hm = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  const md = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  const diff = Math.round((kstDay(t) - kstDay(now)) / DAY);
  if (diff === 0) return hm;
  return ahead ? `${diff === 1 ? "내일" : md} ${hm}` : md;
}

/** 화면이 받는 값 — app/api/private/automation */
export interface StepNow {
  state: StepState;
  /** 끝났거나 시작한 시각 */
  at?: string;
  /** 결과 한 줄 */
  text: string;
  /** 다음에 도는 시각 */
  next?: string;
  /** 검수를 기다리는 글 */
  review?: { href: string; id: string; title: string };
}

export interface AutomationNow {
  now: string;
  steps: Record<string, StepNow>;
  lanes: Record<string, string>;
  deploy: { state: StepState; at?: string };
  next: { name: string; at: string };
  /** name은 Claude 작업의 이름 — 결과와 한 줄에 콜론으로 잇지 않고 따로 그린다 */
  log: { at: string; name?: string; text: string; claude: boolean; bad?: boolean }[];
  checks: { id: string; last?: string; text?: string; ok?: boolean; next: string }[];
  /** 읽지 못한 곳 */
  missing: string[];
}
