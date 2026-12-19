/**
 * 로그인한 사람의 화면 자료를 이 탭에 잠깐 들고 있는다 (sessionStorage, 브라우저용).
 *
 * 관리자 화면은 방문자 페이지를 먼저 그린 뒤 /api/notifications → /api/private를 차례로 받아 끼운다.
 * 폰에서 화면을 당겨 새로 고치면 받는 동안 방문자 화면(관리자 메뉴 없음, 숨긴 프로젝트는 미공개 카드)이
 * 보였다가 관리자 화면으로 돌아와, 새로 고칠 때마다 로그인이 풀렸다 붙었다 하는 것처럼 보였다 (12/19).
 * 앞서 받은 값을 먼저 그리고 새 값이 오면 바꾼다. 탭을 닫으면 지워지고, 로그아웃할 때도 지운다.
 */
const PREFIX = "vibelog:session:";

export function readCache<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeCache(key: string, value: unknown): void {
  try {
    if (value == null) sessionStorage.removeItem(PREFIX + key);
    else sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // 사설 모드·용량 초과 — 들고 있지 못할 뿐 화면은 그대로 받아 그린다
  }
}

export function clearCache(): void {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k);
  } catch {
    // 위와 같다
  }
}
