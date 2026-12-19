/**
 * 로그아웃 뒤 지금 페이지를 처음부터 다시 연다 — 관리자 데이터·알림처럼 브라우저가 들고 있던
 * 로그인 상태가 남지 않게, 제자리 이동이 아니라 새로 불러오기로 한다.
 */
import { logout } from "@/app/actions/auth";
import { clearCache } from "./session-cache";

export async function signOutAndReload() {
  await logout();
  clearCache();
  location.replace(location.pathname + location.search);
}
