"use client";
/**
 * 팝업 콘텐츠(채널 게시물·실험실 메모) 공유 주소의 본문 (app/s). 이 주소는 미리보기 카드(제목·그림)를 그 콘텐츠로
 * 띄우려고 있다 — 사람이 열면 바로 그 팝업이 열린 페이지로 옮긴다. 서버가 옮기면(리다이렉트) 카톡·슬랙의 미리보기도
 * 따라가서 채널·주제 페이지의 카드가 나가므로, 옮기기는 브라우저에서 한다(미리보기를 읽는 쪽은 스크립트를 돌리지 않는다).
 * 옮기기 전 잠깐 보이는 판에도 그 콘텐츠와 링크를 둔다.
 */
import Image from "next/image";
import Link from "@/components/intent-link";
import { useEffect } from "react";
import { T } from "./lang";
import { Arrow } from "./ui";
import { ev } from "@/lib/track";

export function ShareLanding({ to, image, wide, title, heading, text, label }: { to: string; image?: string; wide?: boolean; title: string; heading?: string; text: string; label: { ko: string; en: string } }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return (
    <div className="mx-auto flex w-full max-w-[420px] flex-col gap-4 px-4 py-12">
      <span className="font-sans text-xs font-bold text-accent">{title}</span>
      {heading && <h1 className="m-0 font-sans text-xl font-bold leading-snug text-ink">{heading}</h1>}
      {image && (
        <div className={`relative ${wide ? "aspect-video" : "aspect-[3/4]"} w-full overflow-hidden rounded-md bg-panel2`}>
          <Image src={image} alt="" fill sizes="420px" className="object-cover" />
        </div>
      )}
      <p className="m-0 font-sans text-md leading-relaxed text-ink-soft">{text}</p>
      <Link href={to} {...ev("share-landing", to, false)} className="hit relative self-start font-sans text-sm font-bold text-accent">
        <T ko={label.ko} en={label.en} />
        <Arrow />
      </Link>
    </div>
  );
}
