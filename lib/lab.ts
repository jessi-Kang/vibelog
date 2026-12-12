/**
 * 실험실 — 프로젝트(레포)도 채널(SNS)도 아닌 기록을 주제별로 모으는 곳. 주제는 정해 두지 않는다:
 * content/lab.json에 한 줄을 더하면 실험실 목록·주제 페이지·글이 생긴다 (첫 주제는 AI 도구 사용기, 12/12).
 *
 * 원료는 메모다. 프로젝트 채팅에 남긴 한 줄·사진을 content/lab-notes/<주제>/에 적어 두고, 밤 실행이
 * 메모가 모인 주제마다 랩로그 한 편을 content/lab/<주제>/<date>.md에 쓴다 (scripts/lab-log.ts).
 * 이 파일은 브라우저로 내려간다 — 주제 이름·설명만 있다.
 */
import topics from "../content/lab.json";
import type { ProjectIcon } from "./project-icon";

export interface LabTopic {
  slug: string;
  name: string;
  nameEn?: string;
  /** LAB_ICONS의 이름 — 없으면 flask */
  icon?: string;
  about?: string;
  aboutEn?: string;
}

/** Tabler outline 좌표 — 프로젝트 아이콘과 같은 세트 */
export const LAB_ICONS: Record<string, ProjectIcon> = {
  flask: { name: "tabler:flask", paths: [{ d: "M9 3h6m-5 6h4m-4-6v6L6 20a.7.7 0 0 0 .5 1h11a.7.7 0 0 0 .5-1L14 9V3" }] },
  sparkles: {
    name: "tabler:sparkles",
    paths: [
      { d: "M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2-2a2 2 0 0 1-2-2a2 2 0 0 1-2 2m0-12a2 2 0 0 1 2 2a2 2 0 0 1 2-2a2 2 0 0 1-2-2a2 2 0 0 1-2 2M9 18a6 6 0 0 1 6-6a6 6 0 0 1-6-6a6 6 0 0 1-6 6a6 6 0 0 1 6 6" },
    ],
  },
};

export const labIcon = (t?: { icon?: string }): ProjectIcon => LAB_ICONS[t?.icon ?? "flask"] ?? LAB_ICONS.flask;

const BY_SLUG = new Map((topics as LabTopic[]).map((t) => [t.slug, t]));

export function labTopicOf(slug: string): LabTopic | undefined {
  return BY_SLUG.get(slug);
}

export function allLabTopics(): LabTopic[] {
  return [...BY_SLUG.values()];
}
