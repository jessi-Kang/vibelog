"use client";
/** 주제 페이지 "메모" 탭 — 메모 카드를 넓은 화면에서 두 칸으로. 사진은 누르면 크게 보기 */
import { useState } from "react";
import { LabNoteCard, type LabNote } from "./lab-note-card";
import { MediaLightbox, type LightboxMedia } from "./lightbox";
import { useLang } from "./lang";

export function LabNotesGrid({ notes }: { notes: (LabNote & { logHref: string })[] }) {
  const { lang } = useLang();
  const [media, setMedia] = useState<LightboxMedia | null>(null);
  return (
    <>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2">
        {notes.map((n, i) => (
          <li key={`${n.at}-${i}`}>
            <LabNoteCard note={n} en={lang === "en"} href={n.logHref} onOpen={(src, label) => setMedia({ kind: "image", src, label, fit: "screen" })} />
          </li>
        ))}
      </ul>
      {media && <MediaLightbox media={media} onClose={() => setMedia(null)} />}
    </>
  );
}
