/**
 * 작업 기록 문장 검사 — 받을 때(app/api/channel)와 보여 주고 글 재료로 쓸 때(lib/worklog-pending.ts, scripts/channel-log.ts) 같이 쓴다.
 * 작업 기록은 보낸 문장이 그대로 채널 페이지에 실리므로, 이 레포의 문서·커밋이 지키는 두 가지를 같이 본다:
 * 대화 속 말을 따옴표째 옮기거나 이름을 출처로 단 곳(scripts/quote-rule.ts), 그리고 한국어 문체 목록의 "강" 규칙(scripts/korean-style.ts —
 * 영어를 옮긴 말투와 AI가 쓴 티가 나는 틀). 처음 다시 보낸 기록 3건에 대화에서 한 말이 따옴표째 들어 있었다 (12/16).
 * 기록은 문서가 아니라 줄글이라 문서 검사보다 셋을 더 본다 (12/16 — 받은 기록 6건에 섞여 나갔다):
 * 화살표로 이은 문장, "간격 유지."·"폐기."처럼 명사로 맺은 문장, "편만, 올리기 직전"·"들어가면 한 줄,"처럼 쉼표로 끊고 말을 생략한 곳.
 * 걸린 기록은 받지 않고, 이미 받은 것은 보여 주지도 글에 넣지도 않는다.
 */
import { findStyleHits } from "../scripts/korean-style";
import { findEnglishHits } from "../scripts/english-style";
import { findUserQuotes } from "../scripts/quote-rule";

export interface WorklogProblem {
  /** 걸린 문장 */
  sentence: string;
  /** 고칠 방향 */
  why: string;
}

const ARROW = /[→←⇒⟶➔➜]|->|=>/;
/** 서술어로 맺는 끝 — 다(했다·한다), 요, 까, 죠, 네, 지 */
const VERB_END = /[다요까죠네지][.!?]?$/;
/** 쉼표 앞에서 말을 생략한 곳: 명사+만(하지만·는데만 제외), "~면 명사,", "A는 명사, B는" */
const CUT_COMMA = [
  /[가-힣](?<![지데])만\s?,/,
  /면\s+(?:[^\s,.]+\s+){0,2}[^\s,.]*[가-힣A-Za-z0-9](?<![고서며면데나도니지게록듯은는이가을를와과에로의요다])\s?,/,
  /[은는]\s+(?:[^\s,.]+\s+){0,2}[^\s,.]*[가-힣A-Za-z0-9](?<![고서며면데나도니지게록듯은는이가을를와과에로의요다])\s?,\s*[^,.]*[은는]\s/,
];

function sentences(t: string): string[] {
  return t
    .split(/(?<=[.!?])\s+|\n+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** 기록 줄글만 보는 규칙 — 문서·커밋에는 표·목록 꼴이 많아 문체 목록에 넣지 않았다 */
export function proseProblems(t: string): WorklogProblem[] {
  const out: WorklogProblem[] = [];
  for (const s of sentences(t)) {
    const bare = s.replace(/[」』)\]"'”’]+$/, "");
    // 「→」처럼 화살표 글자 자체를 말하는 인용은 뺀다
    if (ARROW.test(s.replace(/「[^」]*」|『[^』]*』|"[^"]*"|“[^”]*”/g, ""))) out.push({ sentence: s.slice(0, 200), why: "화살표로 이었습니다. '그래서 ~하기로 했다'처럼 말로 잇습니다." });
    else if (!VERB_END.test(bare)) out.push({ sentence: s.slice(0, 200), why: "명사로 맺었습니다. '~했다', '~하기로 했다'처럼 서술어로 맺습니다." });
    if (CUT_COMMA.some((re) => re.test(s))) out.push({ sentence: s.slice(0, 200), why: "쉼표로 끊고 말을 생략했습니다. 쉼표를 빼고 '~만 올리고', '~면 한 줄로 두고'처럼 이어 씁니다." });
  }
  return out;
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
    out.push(...proseProblems(t));
  }
  return out.slice(0, 10);
}

/**
 * 영어판 검사 (12/16) — 영어 화면이 captionEn·intentEn을 그대로 그린다. 빠졌거나 번역이 덜 된 것(「」 밖의 한글)과 화살표를 본다.
 * 「」 안은 화면에 실제로 나간 한국어·일본어 문구라 그대로 둔다.
 */
export function englishProblems(r: { caption?: string; intent?: string; captionEn?: string; intentEn?: string }): WorklogProblem[] {
  const out: WorklogProblem[] = [];
  if (!r.captionEn?.trim()) out.push({ sentence: "captionEn", why: "caption의 영어판을 captionEn으로 같이 보내 주세요" });
  if (r.intent?.trim() && !r.intentEn?.trim()) out.push({ sentence: "intentEn", why: "intent의 영어판을 intentEn으로 같이 보내 주세요" });
  for (const t of [r.captionEn, r.intentEn]) {
    for (const h of findEnglishHits(t ?? "", { quoted: true })) {
      if (h.rule.level === "strong") out.push({ sentence: h.sentence.slice(0, 200), why: `${h.rule.id} — ${h.rule.why}` });
    }
    for (const s of sentences(t ?? "")) {
      const bare = s.replace(/「[^」]*」/g, "");
      if (/[가-힣]/.test(bare)) out.push({ sentence: s, why: "「」 밖의 한국어를 영어로 옮겨 주세요 (화면에 나간 문구는 「」로 묶습니다)" });
      else if (ARROW.test(bare)) out.push({ sentence: s, why: "화살표 대신 문장으로 이어 주세요" });
    }
  }
  return out;
}
