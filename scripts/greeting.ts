/**
 * greeting.ts — 한국에서 서로 인사를 나누는 날의 글 끝에 그날 인사를 붙인다 (2027-01-01). 모델을 부르지 않는다.
 *
 * 크리스마스이브에 올린 채널로그가 숫자 설명으로 끝나 딱딱했고, 인사 한 줄을 더하니 그날 쓴 글로 읽혔다. 모델에 맡기면
 * 빠뜨리는 날이 생기고 재료에 없는 말이라며 검사에 걸릴 수 있어, 글 파일을 쓰는 자리에서 코드가 붙인다.
 *
 *  - 날: 새해 첫날, 설날과 추석(전날 포함), 크리스마스이브, 크리스마스, 한 해의 마지막 날. 음력은 Intl의 한국 음력(dangi)으로 센다.
 *  - 기준은 글에 적히는 날짜다. 데브로그는 그 밤의 날짜라 다음 날 새벽에 올라가도 글 날짜와 인사가 맞는다.
 *  - 자리: "그 밖의 소식"을 뺀 마지막 섹션의 끝 문단. 글에 이미 그날 인사가 있으면(직접 쓴 글) 붙이지 않는다.
 *  - 소개 글에는 붙이지 않는다 — 날짜와 상관없이 프로젝트를 소개하는 글이다.
 *
 *   npx tsx scripts/greeting.ts <글.md>…   # 인사가 빠진 글을 막는다 (pre-commit)
 *   npx tsx scripts/greeting.ts --test
 */
import fs from "node:fs";

interface Greeting {
  /** 이미 인사가 있는지 — [한국어, 영어] */
  has: [RegExp, RegExp];
  /** [한국어, 영어] 짝. 같은 날 여러 글이 똑같이 끝나지 않게 글마다 하나를 고른다 */
  lines: [string, string][];
}

const NEW_YEAR: Greeting["has"] = [/새해 복/, /happy new year/i];
const XMAS: Greeting["has"] = [/메리 크리스마스/, /merry christmas/i];
const SEOLLAL: Greeting["has"] = [/새해 복|설 연휴|즐거운 설/, /happy (lunar new year|seollal)/i];
const CHUSEOK: Greeting["has"] = [/한가위|추석 (보내|잘)/, /happy chuseok/i];

/** 인사 문장을 알아보는 꼴 — scripts/title-shot.ts가 인사 문단에 캡처를 찾지 않게 한다 */
export const GREETING_HAS = [NEW_YEAR[0], XMAS[0], SEOLLAL[0], CHUSEOK[0]];

const DAYS: Record<string, Greeting> = {
  "12-24": {
    has: XMAS,
    lines: [
      ["오늘은 크리스마스이브네요. 모두 메리 크리스마스!", "It's Christmas Eve today. Merry Christmas, everyone!"],
      ["크리스마스이브에 읽어 주셔서 고맙습니다. 메리 크리스마스!", "Thanks for reading on Christmas Eve. Merry Christmas!"],
    ],
  },
  "12-25": {
    has: XMAS,
    lines: [
      ["오늘은 크리스마스네요. 모두 메리 크리스마스!", "It's Christmas today. Merry Christmas, everyone!"],
      ["크리스마스에도 읽어 주셔서 고맙습니다. 메리 크리스마스!", "Thanks for reading, even on Christmas. Merry Christmas!"],
    ],
  },
  "12-31": {
    has: NEW_YEAR,
    lines: [
      ["오늘은 올해의 마지막 날이네요. 모두 새해 복 많이 받으세요!", "It's the last day of the year. Happy New Year, everyone!"],
      ["올해도 읽어 주셔서 고맙습니다. 새해 복 많이 받으세요!", "Thanks for reading this year. Happy New Year!"],
    ],
  },
  "01-01": {
    has: NEW_YEAR,
    lines: [
      ["오늘은 새해 첫날이네요. 모두 새해 복 많이 받으세요!", "It's the first day of the year. Happy New Year, everyone!"],
      ["새해 첫날부터 읽어 주셔서 고맙습니다. 새해 복 많이 받으세요!", "Thanks for reading on the first day of the year. Happy New Year!"],
    ],
  },
};

const LUNAR: Record<string, [Greeting, Greeting]> = {
  "1/1": [
    { has: SEOLLAL, lines: [["내일은 설날이네요. 모두 새해 복 많이 받으세요!", "Tomorrow is Seollal, the Korean Lunar New Year. Happy Lunar New Year, everyone!"]] },
    { has: SEOLLAL, lines: [["오늘은 설날이네요. 모두 새해 복 많이 받으세요!", "Today is Seollal, the Korean Lunar New Year. Happy Lunar New Year, everyone!"]] },
  ],
  "8/15": [
    { has: CHUSEOK, lines: [["내일은 추석이네요. 모두 즐거운 한가위 보내세요!", "Tomorrow is Chuseok, the Korean harvest holiday. Happy Chuseok, everyone!"]] },
    { has: CHUSEOK, lines: [["오늘은 추석이네요. 모두 즐거운 한가위 보내세요!", "Today is Chuseok, the Korean harvest holiday. Happy Chuseok, everyone!"]] },
  ],
};

const lunar = new Intl.DateTimeFormat("en-u-ca-dangi", { month: "numeric", day: "numeric", timeZone: "UTC" });

/** 그 날짜(YYYY-MM-DD)에 나누는 인사. 없으면 null */
export function greetingOf(date: string): Greeting | null {
  if (DAYS[date.slice(5)]) return DAYS[date.slice(5)];
  const t = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(t)) return null;
  return LUNAR[lunar.format(t)]?.[1] ?? LUNAR[lunar.format(t + 86_400_000)]?.[0] ?? null;
}

/** "그 밖의 소식"을 뺀 마지막 섹션 끝에 한 문단을 붙인다 */
function append(md: string, line: string, news: RegExp): string {
  const text = md.trim();
  const m = news.exec(text);
  return m ? `${text.slice(0, m.index).trimEnd()}\n\n${line}\n\n${text.slice(m.index)}` : `${text}\n\n${line}`;
}

/** 인사를 나누는 날의 글이면 끝에 인사를 붙인다. 한국어와 영어 중 빠진 쪽에만 붙인다 */
export function withGreeting<T extends { ko: string; en: string }>(d: T, date: string, slug: string): T {
  const g = greetingOf(date);
  if (!g) return d;
  const pick = g.lines[[...slug].reduce((n, c) => n + c.charCodeAt(0), 0) % g.lines.length];
  return {
    ...d,
    ko: g.has[0].test(d.ko) ? d.ko : append(d.ko, pick[0], /^## 그 밖의 소식/m),
    en: !d.en.trim() || g.has[1].test(d.en) ? d.en : append(d.en, pick[1], /^## Other news/m),
  };
}

/** 첫 글이 올라온 달. 지난 글도 그 날짜의 인사를 넣어 두어서, 고쳐 올릴 때 빠지면 막는다 */
const SINCE = "2026-09-01";

function missing(file: string): boolean {
  const date = /(\d{4}-\d{2}-\d{2})\.md$/.exec(file)?.[1];
  const g = date && date >= SINCE ? greetingOf(date) : null;
  if (!g) return false;
  const raw = fs.readFileSync(file, "utf8");
  if (/^intro: true$/m.test(raw)) return false;
  const [ko, en = ""] = raw.replace(/^---\n[\s\S]*?\n---\n/, "").split("<!-- en -->");
  return !g.has[0].test(ko) || (en.trim() !== "" && !g.has[1].test(en));
}

function selfTest(): number {
  const post = { ko: "## 뭘 했나 | 가\n나\n\n## 그 밖의 소식\n다", en: "## What I did | A\nb\n\n## Other news\nc" };
  const eve = withGreeting(post, "2026-12-24", "x");
  const own = { ko: "## 뭘 했나\n모두 메리 크리스마스!", en: "## What I did\nMerry Christmas!" };
  const cases: [string, boolean][] = [
    ["평일은 그대로", withGreeting(post, "2026-12-23", "x") === post],
    ["소식 앞에 붙는다", /나\n\n.*메리 크리스마스!\n\n## 그 밖의 소식\n다$/.test(eve.ko) && /b\n\n.*Merry Christmas.*\n\n## Other news\nc$/.test(eve.en)],
    ["두 번 붙지 않는다", withGreeting(eve, "2026-12-24", "x").ko === eve.ko],
    ["직접 쓴 인사는 그대로", withGreeting(own, "2026-12-25", "x").ko === own.ko && withGreeting(own, "2026-12-25", "x").en === own.en],
    ["설 전날", greetingOf("2027-02-06")?.lines[0][0].startsWith("내일은 설날") ?? false],
    ["설날", greetingOf("2027-02-07")?.lines[0][0].startsWith("오늘은 설날") ?? false],
    ["추석", greetingOf("2027-09-15")?.lines[0][0].startsWith("오늘은 추석") ?? false],
    ["설 다음 날은 없다", greetingOf("2027-02-08") === null],
    ["붙인 문장은 모두 인사로 읽힌다", [...Object.values(DAYS), ...Object.values(LUNAR).flat()].every((g) => g.lines.every(([ko, en]) => g.has[0].test(ko) && g.has[1].test(en)))],
  ];
  const bad = cases.filter(([, ok]) => !ok);
  for (const [name] of bad) console.error(`인사 검사 실패: ${name}`);
  console.log(`인사 검사 ${cases.length - bad.length}/${cases.length} 통과`);
  return bad.length;
}

if (process.argv[1]?.endsWith("greeting.ts")) {
  const args = process.argv.slice(2);
  if (args[0] === "--test") process.exit(selfTest() ? 1 : 0);
  const bad = args.filter(missing);
  for (const f of bad) console.error(`${f}: 인사를 나누는 날의 글인데 인사가 없습니다 — 마지막 문단에 한국어와 영어로 한 줄씩 적습니다 (scripts/greeting.ts)`);
  process.exit(bad.length ? 1 : 0);
}
