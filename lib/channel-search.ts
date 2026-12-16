/**
 * channel-search.ts — 채널 프로필의 구글 검색 성과(Search Console) 파일 꼴 (12/16).
 *
 * Search Console이 인스타·유튜브 같은 크리에이터 프로필을 리소스(`sc-creator-profile:instagram.com/<계정>`)로 잡으면
 * 그 프로필과 게시물이 구글 검색에 나온 횟수(노출)·눌린 횟수(클릭)·평균 순위를 준다. 새벽 4시 실행의
 * scripts/channel-search.ts가 content/channel-search/<채널>.json에 적는다. 날짜는 Search Console 날짜(미국 서부)다.
 * 파일 읽기는 서버에서만 하므로 여기에는 꼴과 순수 함수만 둔다.
 */

export interface SearchSums {
  clicks: number;
  impressions: number;
  /** 평균 순위 — 노출이 없으면 없음 */
  position?: number;
}

export interface SearchDay extends SearchSums {
  date: string;
}

export interface SearchQuery extends SearchSums {
  query: string;
}

export interface SearchPage extends SearchSums {
  url: string;
  /** 게시물 주소면 게시물 코드 — 프로필 주소면 없음 */
  code?: string;
}

export interface ChannelSearch {
  updatedAt: string;
  /** Search Console 리소스 이름 (sc-creator-profile:…) */
  property: string;
  /** 최근 28일 — 끝 날은 값이 굳은 마지막 날 */
  window: SearchSums & { from: string; to: string };
  /** 검색 종류별 28일 합 (web·image·video·discover 중 값이 있는 것) */
  types: Record<string, SearchSums>;
  days: SearchDay[];
  queries: SearchQuery[];
  pages: SearchPage[];
}

/** 클릭률(%) — 노출이 없으면 없음 */
export function ctrOf(s: SearchSums): number | undefined {
  return s.impressions > 0 ? Math.round((s.clicks / s.impressions) * 1000) / 10 : undefined;
}
