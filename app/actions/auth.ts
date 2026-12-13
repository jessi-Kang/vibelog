"use server";
/**
 * 로그인·로그아웃 — 화면의 버튼이 부르는 서버 함수.
 * 돌아올 곳은 이 사이트 안의 경로만 받는다 (남의 사이트로 튕겨 보내는 통로가 되지 않게).
 */
import { signIn, signOut } from "@/auth";

function safePath(p: string): string {
  return p.startsWith("/") && !p.startsWith("//") ? p : "/";
}

export async function login(back: string) {
  await signIn("google", { redirectTo: safePath(back) });
}

/**
 * 쿠키만 지우고 돌아온다 — 페이지 이동은 부른 쪽이 새로 불러오기로 한다(`signOutAndReload`).
 * 서버 함수 안에서 같은 페이지로 돌려보내면 Next가 화면을 새로 그리지 않고 제자리 이동만 해서,
 * 머리글 메뉴가 "로그아웃하는 중"에 멈춰 있었다 (12/13).
 */
export async function logout() {
  await signOut({ redirect: false });
}
