/**
 * 그래프의 가로축과 눈금선 (2027-01-01, 시안 C안) — 방문 기록, 스터디노트, 채널 성과 탭이 같이 쓴다.
 * 0 눈금선이 다른 눈금선, 칸 아래 구분선과 같은 색이라 어느 줄이 가로축인지 보이지 않았다.
 * 축은 진한 실선과 아래로 내린 눈금으로, 나머지 눈금선은 옅은 점선으로 그린다.
 */
export function GridLine({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return <line x1={x1} x2={x2} y1={y} y2={y} stroke="var(--color-line-strong)" strokeOpacity={0.75} strokeDasharray="2 4" />;
}

/** `ticks`는 아래에 이름을 적은 자리의 가로 위치 */
export function XAxis({ x1, x2, y, ticks = [] }: { x1: number; x2: number; y: number; ticks?: number[] }) {
  return (
    <g stroke="var(--color-muted)" strokeWidth={1.5}>
      <line x1={x1} x2={x2} y1={y} y2={y} />
      {ticks.map((x) => (
        <line key={x} x1={x} x2={x} y1={y} y2={y + 5} />
      ))}
    </g>
  );
}
