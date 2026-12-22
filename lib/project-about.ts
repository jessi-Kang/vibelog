/**
 * 화면에 쓰는 프로젝트 설명(about)을 정한다. 만든 사람이 GitHub 설명을 고치면 그 문구가 소개 글이 쓴
 * 문장보다 앞선다 (12/23) — 소개 글이 나온 뒤에는 GitHub 설명을 고쳐도 화면이 그대로였다.
 * 고치지 않은 레포는 소개 글의 문장을 그대로 쓴다. 한 번 고친 레포는 aboutFromRepo로 남아 계속 GitHub 설명을 따라간다.
 */
export interface AboutFields {
  about?: string;
  aboutEn?: string;
  /** about이 GitHub 설명에서 왔다 — 소개 글이 덮지 않는다 */
  aboutFromRepo?: boolean;
}

export function pickAbout(
  prev: (AboutFields & { description?: string }) | undefined,
  now: { description?: string; descriptionEn?: string },
  intro?: { about?: string; aboutEn?: string },
): AboutFields {
  const edited = prev !== undefined && (prev.description ?? "") !== (now.description ?? "");
  if (now.description && (prev?.aboutFromRepo || edited)) {
    return {
      about: now.description,
      ...(now.descriptionEn ? { aboutEn: now.descriptionEn } : {}),
      aboutFromRepo: true,
    };
  }
  const src = intro?.about ? intro : prev;
  return {
    ...(src?.about ? { about: src.about } : {}),
    ...(src?.aboutEn ? { aboutEn: src.aboutEn } : {}),
  };
}
