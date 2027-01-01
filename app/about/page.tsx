import type { Metadata } from "next";
import { AboutClient } from "@/components/about-client";

export const metadata: Metadata = {
  title: "소개",
  description: "Vibelog는 만들면서 남긴 커밋과 게시물, 메모로 데브로그, 채널로그, 랩로그와 쇼츠를 만들어 올리는 블로그입니다.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return <AboutClient />;
}
