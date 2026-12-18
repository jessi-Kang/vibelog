import type { Metadata } from "next";
import { AboutClient } from "@/components/about-client";

export const metadata: Metadata = {
  title: "소개",
  description: "vibelog는 커밋과 채널 게시물, 실험실 메모에서 데브로그, 채널로그, 랩로그와 쇼츠를 자동 발행하는 파이프라인입니다.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return <AboutClient />;
}
