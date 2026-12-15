import type { Metadata } from "next";
import { PrivacyClient } from "@/components/privacy-client";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "vibelog가 방문자와 연결한 계정에서 무엇을 받고 어디에 쓰는지 적은 문서입니다.",
  alternates: { canonical: "/about/privacy" },
};

export default function PrivacyPage() {
  return <PrivacyClient />;
}
