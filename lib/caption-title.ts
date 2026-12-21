// 게시물 캡션에서 제목에 해당하는 앞부분만 꺼낸다 (12/14).
//
// 목록·성과 표는 캡션을 두 줄로 잘라 보여 주는데, 캡션 첫 줄이 질문과 답을 한 문장에 담는 일이 많아
// 두 줄 끝이 문장 가운데에서 말줄임으로 끊겼다. 화면에서 게시물을 구분하는 데는 제목만 있으면 된다.
//
// 규칙 — 모두 괄호·따옴표 바깥에서만 본다(「한국어 공부해요?」 안의 물음표에서 자르지 않는다):
//   1. 첫 줄만 쓴다.
//   2. 우리말 표현 옆의 풀이 괄호（…）·(…)는 뺀다 — 표현 자체가 제목이고 풀이는 본문이다.
//   3. 첫 문장 끝(？ ? 。 ！ !)까지. 물음표·느낌표는 남기고 마침표는 뺀다.
//   4. 그래도 TITLE_MAX자를 넘으면 첫 쉼표(、 ,) 앞까지.
// 이렇게 해도 긴 캡션(쉼표 없이 긴 한 문장)은 그대로 두고, 보이는 자리의 줄 수 제한이 자른다.

const TITLE_MAX = 26;
const OPEN: Record<string, string> = { "「": "」", "『": "』", "“": "”", '"': '"', "(": ")", "（": "）", "[": "]" };
const GLOSS = new Set(["(", "（"]);

export function captionTitle(caption: string | undefined | null): string {
  const line = (caption ?? "").split("\n").find((l) => l.trim())?.trim() ?? "";
  if (!line) return "";
  let out = "";
  const stack: string[] = [];
  let glossDepth = 0;
  let firstComma = -1;
  const chars = [...line];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const top = stack[stack.length - 1];
    if (top && ch === OPEN[top]) {
      stack.pop();
      if (GLOSS.has(top)) {
        glossDepth--;
        continue;
      }
      if (glossDepth === 0) out += ch;
      continue;
    }
    if (OPEN[ch] && !(ch === '"' && top === '"')) {
      stack.push(ch);
      if (GLOSS.has(ch)) {
        glossDepth++;
        continue;
      }
      if (glossDepth === 0) out += ch;
      continue;
    }
    if (glossDepth > 0) continue;
    if (stack.length === 0) {
      if ("？?！!".includes(ch)) {
        out += ch;
        break;
      }
      if (ch === "。" || (ch === "." && (i === chars.length - 1 || /\s/.test(chars[i + 1])))) {
        break;
      }
      if (firstComma < 0 && (ch === "、" || ch === ",")) firstComma = out.length;
    }
    out += ch;
  }
  out = out.replace(/\s{2,}/g, " ").trim();
  if ([...out].length > TITLE_MAX && firstComma > 0) out = out.slice(0, firstComma).trim();
  return out || line;
}
