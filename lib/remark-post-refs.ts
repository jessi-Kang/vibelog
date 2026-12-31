/**
 * 채널로그 본문의 "게시물 1"·"posts 1 and 2"를 누를 수 있는 번호 칩으로 바꾸는 remark 플러그인.
 *
 * 글 모델은 그 글이 모은 게시물을 1부터 센다 (scripts/channel-log.ts buildChannelPrompt). 화면은
 * 같은 게시물을 채널 번호(#5)로 부른다 — 성과 탭·오른쪽 게시물 칸과 같은 번호다. 본문이 "게시물 1",
 * 오른쪽 칸이 1, 성과 탭이 #5라 같은 게시물인지 알 수 없었고, 본문 번호를 눌러 볼 수도 없었다 (12/15).
 * 바뀐 노드는 `<post-ref i="0">`이 되고 화면은 components로 그린다 (components/post-client.tsx).
 *
 * "게시물 1번과 3번에는"처럼 "번"을 붙이거나 "과·와"로 이은 번호도 모두 칩이 된다 (12/31). "과" 뒤 번호는 그대로
 * 남아 있어서 한 문장에 채널 번호와 글 안의 번호가 섞여 나왔다. "번"이 있으면 칩 글자도 "12번"이다.
 *
 * 번호가 바뀌면 뒤 조사도 바뀐다 — "게시물 1과"가 "#5과"가 되면 안 되므로 채널 번호의 끝소리로 고른다.
 */

interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
}

// 숫자 뒤에 "개·편·장·번째·초·일"이 붙으면 수량이다 ("게시물 4개") — 번호로 보지 않는다
const NOT_REF = "(?!번째|[\\d개편장초일분시%/]|\\.\\d)";
const KO_NUM = `\\d{1,2}${NOT_REF}번?`;
const KO = new RegExp(`게시물 ?(${KO_NUM})((?:(?:\\s?[·・,]\\s?|[과와] )${KO_NUM})*)`, "g");
const EN = new RegExp(`\\b([Pp]osts?) (\\d{1,2})((?:,? and \\d{1,2}|, \\d{1,2})*)\\b(?!\\s?(?:posts|reels|photos|seconds|days))`, "g");

/** 한국어로 읽은 채널 번호의 끝소리 — 받침 없음 / ㄹ / 그 밖의 받침 */
function coda(n: number): "none" | "rieul" | "other" {
  if (n % 10 === 0) return "other"; // 십·이십 … 영
  const d = n % 10;
  if ([2, 4, 5, 9].includes(d)) return "none"; // 이·사·오·구
  if ([1, 7, 8].includes(d)) return "rieul"; // 일·칠·팔
  return "other"; // 삼·육
}

const PAIRS: [string, string][] = [
  ["과", "와"],
  ["은", "는"],
  ["을", "를"],
  ["이", "가"],
  ["으로", "로"],
];

/** 뒤에 붙은 조사를 새 번호에 맞춘다 */
export function fixJosa(rest: string, n: number): string {
  const c = coda(n);
  for (const [withCoda, without] of PAIRS) {
    for (const cand of [withCoda, without]) {
      if (!rest.startsWith(cand)) continue;
      const after = rest.slice(cand.length);
      // 조사 뒤가 한글이면 조사가 아니라 단어의 일부일 수 있다 ("게시물 2이었다") — 이·가만 조심한다
      if ((cand === "이" || cand === "가") && /^[가-힣]/.test(after)) return rest;
      const pick = withCoda === "으로" ? (c === "other" ? "으로" : "로") : c === "none" ? without : withCoda;
      return pick + after;
    }
  }
  return rest;
}

function refNode(i: number, n: number, beon = false): MdNode {
  return { type: "postRef", data: { hName: "post-ref", hProperties: { i: String(i) } }, children: [{ type: "text", value: beon ? `${n}번` : `#${n}` }] };
}

function splitText(value: string, nums: number[], en: boolean): MdNode[] | null {
  const re = new RegExp((en ? EN : KO).source, "g");
  const out: MdNode[] = [];
  let last = 0;
  let pendingJosa: number | null = null;
  let hit = false;
  for (const m of value.matchAll(re)) {
    const all = (en ? [m[2], ...(m[3].match(/\d{1,2}/g) ?? [])] : [m[1], ...(m[2].match(/\d{1,2}/g) ?? [])]).map((x) => parseInt(x, 10));
    // 그 글이 모은 게시물 수를 넘는 번호면 다른 뜻이다 — 통째로 그대로 둔다
    if (all.some((k) => k < 1 || k > nums.length)) continue;
    hit = true;
    let before = value.slice(last, m.index);
    if (pendingJosa != null) before = fixJosa(before, pendingJosa);
    if (before) out.push({ type: "text", value: before });
    out.push({ type: "text", value: en ? `${m[1]} ` : "게시물 " });
    // 한국어는 "번"이 붙었는지와 무엇으로 이었는지를 글에 쓴 대로 살린다
    const toks = en ? [] : [...`${m[1]}${m[2]}`.matchAll(/([^\d번]*)\d{1,2}(번?)/g)];
    all.forEach((k, j) => {
      const beon = Boolean(toks[j]?.[2]);
      if (j > 0) {
        const joint = toks[j]?.[1] ?? "";
        const ko = /^[과와]/.test(joint) ? (toks[j - 1][2] ? joint : fixJosa(joint, nums[all[j - 1] - 1])) : "·";
        out.push({ type: "text", value: en ? (j === all.length - 1 ? " and " : ", ") : ko });
      }
      out.push(refNode(k - 1, nums[k - 1], beon));
    });
    pendingJosa = en || toks[toks.length - 1]?.[2] ? null : nums[all[all.length - 1] - 1];
    last = (m.index ?? 0) + m[0].length;
  }
  if (!hit) return null;
  let tail = value.slice(last);
  if (pendingJosa != null) tail = fixJosa(tail, pendingJosa);
  if (tail) out.push({ type: "text", value: tail });
  return out;
}

function walk(node: MdNode, nums: number[], en: boolean): void {
  if (!node.children || node.type === "link" || node.type === "linkReference" || node.type === "termTip") return;
  const next: MdNode[] = [];
  for (const child of node.children) {
    const parts = child.type === "text" && child.value ? splitText(child.value, nums, en) : null;
    if (parts) next.push(...parts);
    else {
      walk(child, nums, en);
      next.push(child);
    }
  }
  node.children = next;
}

/** nums[i] = 그 글의 i+1번째 게시물의 채널 번호 */
export function remarkPostRefs(opts: { nums: number[]; en?: boolean }) {
  return (tree: MdNode) => walk(tree, opts.nums, Boolean(opts.en));
}
