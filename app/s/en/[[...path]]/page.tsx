/**
 * 영어 화면에서 공유한 글·프로젝트·채널·주제·리서치 주소 — /s/en<원래 주소>. 미리보기 카드를 영어로 띄우고, 사람은
 * 원래 주소에 lang=en을 붙여 브라우저에서 옮긴다 (lib/share-en.ts, components/share-landing.tsx). 원래 주소의
 * 질의(쇼츠 팝업을 여는 open=short)는 그대로 넘긴다.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { enCard } from "@/lib/share-en";
import { ShareLanding } from "@/components/share-landing";

// 질의(open=)를 받아 넘기므로 미리 만들지 않는다 — 공유 링크를 연 사람과 미리보기 읽는 쪽만 부른다
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const OPEN = /^[\w-]{1,60}$/;

async function resolve({ params, searchParams }: Props) {
  const segs = ((await params).path ?? []).map((s) => decodeURIComponent(s));
  const card = enCard(segs);
  if (!card) return null;
  const open = (await searchParams).open;
  const q = new URLSearchParams();
  if (typeof open === "string" && OPEN.test(open)) q.set("open", open);
  q.set("lang", "en");
  const share = `/s/en${segs.length ? `/${segs.map(encodeURIComponent).join("/")}` : ""}`;
  return { card, segs, share, shareQ: q.has("open") ? `?open=${q.get("open")}` : "", to: `${card.path}?${q.toString()}` };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const hit = await resolve(props);
  if (!hit) return { title: "vibelog", robots: { index: false } };
  const { card, share, shareQ } = hit;
  const image = `/s/og${share.slice("/s/en".length)}`;
  return {
    title: card.title,
    description: card.description,
    robots: { index: false },
    openGraph: { url: `${share}${shareQ}`, title: card.title, description: card.description, locale: "en_US", images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title: card.title, description: card.description, images: [image] },
  };
}

export default async function SharedEnglish(props: Props) {
  const hit = await resolve(props);
  if (!hit) notFound();
  return <ShareLanding to={hit.to} title={hit.card.card.eyebrow} heading={hit.card.title} text={hit.card.description ?? ""} label={{ ko: "보기", en: "Open" }} />;
}
