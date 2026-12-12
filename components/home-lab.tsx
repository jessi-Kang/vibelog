"use client";
/**
 * 실험실 주제 목록 — 홈 "실험실" 칸과 메뉴 "실험실"(/lab)이 같이 쓴다. 채널 칸과 같은 카드 짜임이다 (12/13 —
 * 한 줄 목록이던 때는 프로젝트·채널 카드와 모양이 달랐다). 목록 페이지(wide)는 카드 오른쪽에 최근 랩로그를 둔다.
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
import { LatestPanel } from "./vibelog";

export function HomeLab({ topics, emptyState = false, wide = false }: { topics: LabCard[]; emptyState?: boolean; wide?: boolean }) {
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
  const name = (t: LabCard) => (en ? (t.nameEn ?? t.name) : t.name);
  return (
    <section className="flex flex-col gap-3.5">
      <SectionHeader title={en ? "Lab" : "실험실"} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-1">
        {topics.map((t) => (
          <Card
            key={t.slug}
            className={`relative h-full px-5 py-[18px] transition-colors duration-150 hover:border-line-strong ${
              wide ? "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-x-8" : ""
            }`}
          >
            <div className="flex h-full flex-col gap-2.5">
              <Link href={`/lab/${t.slug}`} aria-label={`${name(t)} ${en ? "topic" : "주제 보기"}`} className="absolute inset-0 z-0 rounded-lg" />
              <h3 className="m-0 flex min-w-0 items-center gap-2 text-lg font-semibold text-ink">
                <ProjectIcon icon={labIcon(t)} size={20} className="flex-none self-center" style={{ color: projectColor(t.slug) }} />
                <span className="truncate">{name(t)}</span>
              </h3>
              {(en ? (t.aboutEn ?? t.about) : t.about) && (
                <p className="m-0 text-base leading-[1.55] text-muted">{en ? (t.aboutEn ?? t.about) : t.about}</p>
              )}
              <div className="mt-auto flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-0.5 font-sans text-xs tabular-nums text-muted">
                <span className="whitespace-nowrap">
                  {t.logs > 0
                    ? en
                      ? `${t.notes} notes · ${t.logs} lab log${t.logs === 1 ? "" : "s"}`
                      : `메모 ${t.notes} · 랩로그 ${t.logs}편`
                    : en
                      ? "Gathering notes"
                      : "메모를 모으는 중"}
                  {t.lastDate ? ` · ${humanizeLastActive(t.lastDate, lang)}` : ""}
                </span>
              </div>
            </div>
            {wide && <LatestPanel latest={t.latest} label={{ ko: "최근 랩로그", en: "Latest lab log" }} />}
          </Card>
        ))}
      </div>
    </section>
  );
}
