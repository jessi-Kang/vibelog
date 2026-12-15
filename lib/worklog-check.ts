/**
 * 작업 기록 문장 검사 — 받을 때(app/api/channel)와 보여 주고 글 재료로 쓸 때(lib/worklog-pending.ts, scripts/channel-log.ts) 같이 쓴다.
 * 작업 기록은 보낸 문장이 그대로 채널 페이지에 실리므로, 이 레포의 문서·커밋이 지키는 두 가지를 같이 본다:
 * 대화 속 말을 따옴표째 옮기거나 이름을 출처로 단 곳(scripts/quote-rule.ts), 그리고 한국어 문체 목록의 "강" 규칙(scripts/korean-style.ts —
 * 영어를 옮긴 말투와 AI가 쓴 티가 나는 틀). 처음 다시 보낸 기록 3건에 대화에서 한 말이 따옴표째 들어 있었다 (12/16).
 * 걸린 기록은 받지 않고, 이미 받은 것은 보여 주지도 글에 넣지도 않는다.
 */
import { findStyleHits } from "../scripts/korean-style";
import { findUserQuotes } from "../scripts/quote-rule";

export interface WorklogProblem {
  /** 걸린 문장 */
  sentence: string;
  /** 고칠 방향 */
  why: string;
}

export function worklogProblems(texts: (string | undefined)[]): WorklogProblem[] {
  const out: WorklogProblem[] = [];
  for (const t of texts) {
    if (!t) continue;
    for (const q of findUserQuotes(t)) {
      out.push({ sentence: q.text.slice(0, 200), why: "대화에서 한 말을 따옴표째 옮기거나 이름을 출처로 달았습니다. 무엇이 깨졌고 무엇을 정했는지만 씁니다." });
    }
    for (const h of findStyleHits(t, { quoted: true })) {
      if (h.rule.level !== "strong") continue;
      out.push({ sentence: h.sentence.slice(0, 200), why: `${h.rule.id} — ${h.rule.why}` });
    }
  }
  return out.slice(0, 10);
}
