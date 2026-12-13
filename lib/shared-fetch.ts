/**
 * 브라우저에서 한 페이지의 여러 칸이 요청 하나를 나눠 쓰되, 받은 지 오래된 값은 다음에 부를 때 다시 받는다.
 * 모듈 변수에 한 번 받은 값을 탭을 닫을 때까지 쓰던 때는 사이트를 열어 둔 채 올린 메모·게시물·숨김이
 * 새로 고치기 전까지 나오지 않았다 (12/14 — 관리자 자료·숨김 목록·채널 새 게시물·프로젝트 수치 네 곳).
 * 실패한 요청은 바로 지워 다음에 다시 묻는다. 브라우저용 — 노드 전용 모듈을 가져오지 않는다.
 */
export function sharedFetch<T>(freshMs: number) {
  const slots = new Map<string, { at: number; p: Promise<T> }>();
  return (key: string, make: () => Promise<T>): Promise<T> => {
    const hit = slots.get(key);
    if (hit && Date.now() - hit.at <= freshMs) return hit.p;
    const p = make();
    slots.set(key, { at: Date.now(), p });
    p.catch(() => {
      if (slots.get(key)?.p === p) slots.delete(key);
    });
    return p;
  };
}
