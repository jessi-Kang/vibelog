"use client";
/**
 * 실험실 주제 목록 — 홈 "실험실" 칸과 메뉴 "실험실"(/lab)이 같이 쓴다. 채널 칸과 같은 한 줄 짜임이다.
 * 주제는 content/lab.json에 한 줄을 더하면 생기고, 아직 글이 없어도 보인다 — 메모가 모이는 중이다.
 */
import Link from "next/link";
import type { LabCard } from "@/lib/content";
import { labIcon } from "@/lib/lab";
import { humanizeLastActive } from "@/lib/format";
import { projectColor } from "@/lib/project-color";
import { useLang } from "./lang";
import { Card, EmptyState, SectionHeader } from "./ui";
import { ProjectIcon } from "./project-icon";

export function HomeLab({ topics, emptyState = false, about = false }: { topics: LabCard[]; emptyState?: boolean; about?: boolean }) {
  const { lang } = useLang();
  const en = lang === "en";
  if (topics.length === 0) {
    if (!emptyState) return null;
    return (
      <section className="flex flex-col gap-3.5">
        <SectionHeader title={en ? "Lab" : "실험실"} />
        <EmptyState
          title={en ? "No lab topics yet" : "아직 실험실 주제가 없습니다"}
          body={en ? "Records that are neither a project nor a channel gather here by topic." : "프로젝트도 채널도 아닌 기록이 주제별로 여기 모입니다."}
        />
      </section>
    );
  }
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader title={en ? "Lab" : "실험실"} />
      <Card className="p-0">
        {topics.map((t, i) => (
          <Link
            key={t.slug}
            href={`/lab/${t.slug}`}
            className={`flex items-center gap-3 px-[18px] py-3 transition-colors duration-150 hover:bg-panel2 ${i < topics.length - 1 ? "border-b border-line" : ""}`}
          >
            <ProjectIcon icon={labIcon(t)} size={18} className="flex-none self-center" style={{ color: projectColor(t.slug) }} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-sans text-base font-medium text-ink">{en ? (t.nameEn ?? t.name) : t.name}</span>
              {about && t.about && (
                <span className="font-sans text-sm leading-normal text-ink-soft">{en ? (t.aboutEn ?? t.about) : t.about}</span>
              )}
              <span className="font-sans text-xs tabular-nums text-muted">
                {t.logs > 0
                  ? en
                    ? `${t.notes} notes · ${t.logs} lab log${t.logs === 1 ? "" : "s"}`
                    : `메모 ${t.notes} · 랩로그 ${t.logs}편`
                  : en
                    ? "Gathering notes"
                    : "메모를 모으는 중"}
              </span>
            </span>
            {t.lastDate && <span className="flex-none font-sans text-xs tabular-nums text-muted">{humanizeLastActive(t.lastDate, lang)}</span>}
          </Link>
        ))}
      </Card>
    </section>
  );
}
