/** 리서치 표시 아이콘 — 주제 페이지 리서치 탭·리서치 페이지·랩로그 오른쪽 칸이 같이 쓴다. Tabler outline search */
export function ResearchMark({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="block flex-none">
      <path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0m18 11-6-6" />
    </svg>
  );
}
