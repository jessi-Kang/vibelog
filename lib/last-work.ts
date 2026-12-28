/**
 * 프로젝트의 마지막 활동 — 사람 커밋만 본다 (12/28). 레포에 마지막으로 푸시된 시각(pushed_at)을 쓰던 때는
 * 데이터를 자동으로 모으는 커밋도 활동으로 세서, 사람이 9일 동안 손대지 않은 아파트 감별사가 홈에서 "오늘"로 나왔다.
 *
 * 수집은 최근 14일(HOURS_DAYS)의 사람 커밋 시각만 받는다. 그 안에 없거나 받지 못했으면 지난번에 적은 값을 이어 쓰고,
 * 적어 둔 값도 없는 새 레포만 푸시 시각을 쓴다. 날짜는 KST — UTC로 자르면 밤 커밋이 "어제"로 밀린다
 */
export function lastWork(
  /** 최근 사람 커밋 시각(ISO) */
  humanTimes: string[],
  prev: { lastActivity?: string; lastWorkAt?: string } | undefined,
  pushedAt: string,
): { lastActivity: string; lastWorkAt?: string } {
  const at = [...humanTimes].sort().at(-1) ?? prev?.lastWorkAt;
  if (at) return { lastActivity: kstDate(at), lastWorkAt: at };
  return { lastActivity: prev?.lastActivity ?? kstDate(pushedAt || new Date().toISOString()) };
}

const kstDate = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
