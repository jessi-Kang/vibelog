/**
 * 스터디노트 학습지 사이트의 방문과 다운로드 (2027-01-01) — 관리자 방문 기록 화면이 바이브로그 숫자와 나란히 보여 준다.
 *
 * 그 사이트의 /api/stats를 app/api/private/studynote가 읽어 온다. 키로 잠긴 숫자라 이 공개 레포에 저장하거나 커밋하지 않는다.
 * 다운로드는 PDF 버튼을 누른 횟수다(받은 뒤 저장했는지는 알 수 없다). 날짜는 한국과 같은 UTC+9.
 */
import type { StatRange } from "./stats";

export type StudynoteStats = {
  /** 학습지 키 → 이름. `visit`은 여기 없고 items·days에만 있다 */
  names: Record<string, string>;
  today: string;
  items: Record<string, { today: number; week: number; all: number; people: number }>;
  days: Record<string, Record<string, number>>;
  /** 들어온 곳 — 날짜별로 나뉘어 있지 않아 늘 처음부터의 합이다 */
  src: Record<string, { visit: number; click: number }>;
};

export type StudynoteDay = { date: string; visits: number; clicks: number; by: Record<string, number> };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/** 받은 답에서 아는 칸만 숫자로 옮긴다. 꼴이 다르면 null */
export function parseStudynote(raw: unknown): StudynoteStats | null {
  if (!obj(raw) || !obj(raw.names) || !obj(raw.items) || !obj(raw.days) || !obj(raw.src)) return null;
  if (typeof raw.today !== "string" || !DATE.test(raw.today)) return null;
  const names = Object.fromEntries(Object.entries(raw.names).filter((e): e is [string, string] => typeof e[1] === "string"));
  const ids = [...Object.keys(names), "visit"];
  const item = (v: unknown) => {
    const o = obj(v) ? v : {};
    return { today: count(o.today), week: count(o.week), all: count(o.all), people: count(o.people) };
  };
  const { items, days, src } = raw as { items: Record<string, unknown>; days: Record<string, unknown>; src: Record<string, unknown> };
  return {
    names,
    today: raw.today,
    items: Object.fromEntries(ids.map((i) => [i, item(items[i])])),
    days: Object.fromEntries(
      Object.entries(days)
        .filter(([d, v]) => DATE.test(d) && obj(v))
        .map(([d, v]) => [d, Object.fromEntries(ids.map((i) => [i, count((v as Record<string, unknown>)[i])]))]),
    ),
    src: Object.fromEntries(
      Object.entries(src)
        .filter(([, v]) => obj(v))
        .map(([k, v]) => [k, { visit: count((v as Record<string, unknown>).visit), click: count((v as Record<string, unknown>).click) }]),
    ),
  };
}

/** 기간 안의 날짜별 값 — 기록이 없는 날은 0으로 잇고, 세기 시작한 날보다 앞은 넣지 않는다 */
export function studynoteDays(d: StudynoteStats, range: StatRange): StudynoteDay[] {
  const ids = Object.keys(d.names);
  const first = Object.keys(d.days).sort()[0] ?? d.today;
  const out: StudynoteDay[] = [];
  const t = new Date(d.today);
  do {
    const date = t.toISOString().slice(0, 10);
    const by = d.days[date] ?? {};
    out.push({ date, visits: by.visit ?? 0, clicks: ids.reduce((a, i) => a + (by[i] ?? 0), 0), by });
    t.setUTCDate(t.getUTCDate() - 1);
  } while (t.toISOString().slice(0, 10) >= first && (!range || out.length < range));
  return out.reverse();
}
