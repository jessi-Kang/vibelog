/**
 * 숨긴 채널·실험실 주제의 별칭 글자 — 방문자에게 "미공개 채널 A"·"미공개 주제 A" 카드로 보인다.
 * 프로젝트의 "미공개 프로젝트 A"(lib/hidden-projects.ts)와 같은 규칙이다 (12/12): 한 번 정한 글자는
 * content/hidden-aliases.json에 적어 두고 바꾸지 않는다. 숨김·공개를 바꾸는 워크플로가 이 파일을 고친다
 * (scripts/visibility.ts). 파일에 아직 없는 숨긴 대상(새로 등록해 기본이 숨김인 채널)은 등록 순서대로
 * 비어 있는 가장 앞 글자를 받는다 — 이름 순서로 정하지 않는다(순서에서 이름을 짐작할 수 있다).
 *
 * 서버·파이프라인에서만 쓴다 — 별칭과 실제 이름의 짝이 들어 있다.
 */
import data from "../content/hidden-aliases.json";
import { assignAliases } from "./hidden-projects";
import { allChannels } from "./channels";
import { allLabTopics } from "./lab";
import { isHiddenChannel, isHiddenLabTopic } from "./visibility";

export type AliasKind = "channel" | "lab";
export type AliasFile = Partial<Record<AliasKind, Record<string, string>>>;

/** 숨긴 대상(등록 순서)과 저장된 글자로 별칭을 정한다 — 워크플로가 같은 함수로 파일을 다시 쓴다 */
export function aliasesFor(kind: AliasKind, file: AliasFile = data as AliasFile): Record<string, string> {
  const hidden =
    kind === "channel"
      ? allChannels().map((c) => c.slug).filter((s) => isHiddenChannel(s) && !s.startsWith("test-"))
      : allLabTopics().map((t) => t.slug).filter(isHiddenLabTopic);
  return assignAliases(hidden, file[kind] ?? {});
}

export function hiddenAliasName(kind: AliasKind, alias: string, en = false): string {
  if (kind === "channel") return en ? `Private channel ${alias}` : `미공개 채널 ${alias}`;
  return en ? `Private topic ${alias}` : `미공개 주제 ${alias}`;
}
