/**
 * short-review.ts — 새로 만든 쇼츠를 숨긴 채 내보낸다 (12/31).
 *
 * 화면 구성을 캡처와 무대로 바꾼 뒤 모델이 대본을 직접 쓴 편은 화면을 확인한 적이 없다. 사이트는 사람이 보기 전에
 * 발행되므로, 새 쇼츠는 content/visibility.json에 숨김으로 적어 내보낸다. 관리자 화면의 쇼츠 탭과 글에서 보고
 * 눈 아이콘으로 공개한다. 이미 숨김·공개를 정한 편과 발행돼 있던 편을 다시 만들 때는 그 상태를 그대로 둔다.
 * 검수 없이 바로 공개하는 방식으로 되돌리려면 `REVIEW_NEW_SHORTS`를 끈다.
 */
import fs from "node:fs";
import path from "node:path";

export const REVIEW_NEW_SHORTS = true;

type Vis = Record<string, Record<string, string>>;

/** 숨김으로 적을 편이면 고친 목록을, 그대로 둘 편이면 null을 돌려준다 */
export function holdNewShort(vis: Vis, id: string, wasPublished: boolean, review = REVIEW_NEW_SHORTS): Vis | null {
  if (!review || wasPublished || vis.short?.[id]) return null;
  return { ...vis, short: { ...(vis.short ?? {}), [id]: "hidden" } };
}

/** 영상 주소를 적기 직전에 부른다. 목록을 읽지 못하면 던져서 숨김 없이 공개되지 않게 한다 */
export function hideNewShort(repo: string, date: string, wasPublished: boolean, root = process.cwd()): boolean {
  const file = path.join(root, "content", "visibility.json");
  const next = holdNewShort(JSON.parse(fs.readFileSync(file, "utf8")) as Vis, `${repo}/${date}`, wasPublished);
  if (!next) return false;
  fs.writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
  return true;
}
