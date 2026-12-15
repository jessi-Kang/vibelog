/** 클라이언트에서도 쓰는 순수 포맷 헬퍼 — node 모듈 import 금지 */

export const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const DOW_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "오늘" / "어제" / "N일 전" / "N주 전" — 사람이 읽는 날짜 규칙 */
export function humanizeLastActive(iso: string, lang: "ko" | "en" = "ko"): string {
  const kstNow = new Date(Date.now() + 9 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);
  const days = Math.floor(
    (new Date(kstNow).getTime() - new Date(iso.slice(0, 10)).getTime()) /
      86400000,
  );
  if (lang === "en") {
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 14) return `${days}d ago`;
    return `${Math.floor(days / 7)}w ago`;
  }
  if (days <= 0) return "오늘";
  if (days === 1) return "어제";
  if (days < 14) return `${days}일 전`;
  return `${Math.floor(days / 7)}주 전`;
}

/** "2026-09-14 · 일" — 서버 타임존과 무관하게 날짜 문자열 그대로의 요일 */
export function fmtDate(date: string, lang: "ko" | "en" = "ko"): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return `${date} · ${lang === "ko" ? DOW[dow] : DOW_EN[dow]}`;
}

/** 리스트용 "2026-09-14" — 연도를 뺐던 "09.14"는 해가 바뀌면 어느 해인지 알 수 없었다 (12/14) */
export function fmtShort(date: string): string {
  return date.slice(0, 10);
}

/** 1,234 — 천 단위 콤마. 로케일 고정: 서버·클라이언트가 갈리면 hydration이 깨진다 */
export function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

/** ISO 시각 → "2026-09-10 02:21" (KST) — 실행 기록의 시각 */
export function fmtKstStamp(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

/** 영상 길이(초) → "1:05". "0:초"로만 찍던 때는 60초를 넘는 쇼츠가 "0:65"로 나왔다 (12/15) */
export function fmtDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
