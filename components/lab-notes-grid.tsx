"use client";
/** 주제 페이지 "메모" 탭 — 메모 카드를 넓은 화면에서 두 칸으로. 사진은 누르면 크게 보기 */
import { useState } from "react";
import { LabNoteCard, useShownNotes, type LabNote } from "./lab-note-card";
import { usePrivate } from "./private-data";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { useLang } from "./lang";
import { byOrder, useSourceView } from "./source-view";

export function LabNotesGrid({ topic, notes: publicNotes }: { topic: string; notes: (LabNote & { logHref: string })[] }) {
  const { lang } = useLang();
  // 관리자에게는 하나씩 숨긴 메모도 칩과 함께 섞는다 (app/api/private)
  const priv = usePrivate();
  const notes = useShownNotes(topic, [
    ...publicNotes,
    ...(priv?.hiddenLabNotes ?? []).filter((n) => n.repo === topic).map(({ repo: _r, ...n }) => ({ ...n, hidden: true })),
  ]);
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  // 도구 갈래 — 둘 이상일 때만 메뉴에 나온다
  const tools = [...new Set(notes.map((n) => n.tool).filter((t): t is string => Boolean(t)))].map((t) => ({
    key: t,
    ko: t,
    en: t,
    count: notes.filter((n) => n.tool === t).length,
  }));
  const { order, filter } = useSourceView(tools, { ko: "도구", en: "Tool" });
  const shown = byOrder(filter === "all" ? notes : notes.filter((n) => n.tool === filter), (n) => n.at, order);
  return (
    <>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
        {shown.map((n, i) => (
          <li key={`${n.at}-${i}`}>
            <LabNoteCard note={n} topic={topic} en={lang === "en"} href={n.logHref} onOpen={(src, label) => setMedia({ kind: "image", src, label, fit: "screen" })} />
          </li>
        ))}
      </ul>
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </>
  );
}
