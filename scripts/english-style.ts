/**
 * english-style.ts — 영어판(글·메모·리서치·대본)에서 AI가 쓴 티가 나는 말과 틀 (12/17).
 *
 * 한국어 목록(scripts/korean-style.ts)과 같은 꼴·같은 찾기 함수를 쓴다. 영어판은 한국어 원문을 모델이
 * 옮긴 것이라 한국어 검사에 들어가지 않았고, 만든 사람이 영어 문체를 직접 판단하기 어렵다.
 * 목록은 위키백과 편집자들이 모은 "Signs of AI writing"
 * (https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing)의 단어·틀에서 이 사이트 글에 맞는 것을 골랐다.
 * 강 = 거의 늘 AI 티라 막는다, 약 = 맞게 쓰일 때도 있어 문맥을 보고 판단한다.
 *
 * 순수 모듈 — 파일·네트워크 없음.
 */
import { findRuleHits, type StyleHit, type StyleRule } from "./korean-style";

const w = (words: string) => new RegExp(`\\b(?:${words})\\b`, "gi");

export const EN_STYLE_RULES: StyleRule[] = [
  // ── 단어: 사람이 잘 쓰지 않는데 모델이 즐겨 쓰는 말 ──
  {
    id: "delve",
    re: w("delv(?:e|es|ed|ing)"),
    level: "strong",
    why: "모델이 가장 많이 쓰는 말로 알려졌습니다. 'look into', 'go through'처럼 한 일 그대로 씁니다.",
  },
  {
    id: "tapestry·symphony",
    re: w("tapestry|tapestries|symphony of|mosaic of"),
    level: "strong",
    why: "여러 가지가 섞인 것을 직물·음악에 빗댄 말입니다. 무엇과 무엇이 섞였는지 씁니다.",
  },
  {
    id: "testament",
    re: w("(?:a |is a |stands as a |serves as a )?testament to|serves as a reminder|stands as a"),
    level: "strong",
    why: "의미를 부풀리는 말입니다. 무엇이 무엇을 보여 줬는지 그대로 씁니다: 'This shows that …'.",
  },
  {
    id: "saves collected",
    re: w("(?:collect(?:s|ed|ing)?|gather(?:s|ed|ing)?|rack(?:s|ed|ing)? up|pil(?:e|es|ed|ing) up|accumulat(?:e|es|ed|ing)|garner(?:s|ed|ing)?) (?:\\w+ )?(?:saves|likes|views|plays|comments|followers|reactions|clicks)"),
    level: "strong",
    why: "반응을 물건이 모이는 것에 빗대고 몇 개인지 뺀 말입니다. 숫자를 씁니다: 'The café reel got 65 saves'.",
  },
  {
    id: "pivotal role",
    re: w("plays? an? (?:crucial|pivotal|vital|key|significant) role|(?:crucial|pivotal) (?:moment|step|turning point)"),
    level: "strong",
    why: "중요하다고만 말하고 무엇을 하는지 말하지 않습니다. 그것이 하는 일을 씁니다.",
  },
  {
    id: "landscape·realm",
    re: w("(?:ever-)?evolving landscape|digital landscape|in the realm of|navigat(?:e|es|ing) the (?:complexities|landscape|world)"),
    level: "strong",
    why: "분야를 땅·영역에 빗댄 말입니다. 그 분야 이름을 씁니다.",
  },
  {
    id: "seamless·game-changer",
    re: w("seamless(?:ly)?|game[- ]chang(?:er|ing)|cutting[- ]edge|next[- ]level|revolutioniz(?:e|es|ed|ing)"),
    level: "strong",
    why: "광고 문구처럼 힘주는 말입니다. 무엇이 어떻게 달라졌는지 씁니다: 'no extra step', 'loads in one second'.",
  },
  {
    id: "unlock·harness",
    re: w("unlock(?:s|ed|ing)? the (?:power|potential)|harness(?:es|ed|ing)? the (?:power|potential)|elevat(?:e|es|ed|ing) (?:your|the|our)"),
    level: "strong",
    why: "힘을 '열다', '끌어 쓰다', '끌어올리다'에 빗댄 말입니다. 실제로 할 수 있게 된 일을 씁니다.",
  },
  {
    id: "embark·journey",
    re: w("embark(?:s|ed|ing)? on|(?:my|our|this|the) (?:coding |development )?journey"),
    level: "strong",
    why: "작업을 여행에 빗댄 말입니다. 'started building', 'the work so far'처럼 씁니다.",
  },
  {
    id: "nestled·boasts",
    re: w("nestled|boasts?|boasting"),
    level: "strong",
    why: "소개 글 말투입니다. 'has', 'is in'으로 씁니다.",
  },
  {
    id: "meticulous",
    re: w("meticulous(?:ly)?|intricate(?:ly)?|multifaceted|interplay"),
    level: "strong",
    why: "꼼꼼함·복잡함을 꾸미는 말입니다. 무엇을 몇 번, 어떻게 했는지 씁니다.",
  },
  {
    id: "underscore",
    re: w("underscor(?:e|es|ed|ing)"),
    level: "strong",
    why: "'강조한다'로 의미를 덧붙이는 말입니다. 그 일이 보여 준 사실을 씁니다.",
  },
  // ── 여는 말·닫는 말 ──
  {
    id: "in today's world",
    re: w("in today's (?:fast-paced |digital |modern )?(?:world|age|era)|in an era (?:of|where)"),
    level: "strong",
    why: "어디에나 붙는 첫마디입니다. 지우고 그 일부터 씁니다.",
  },
  {
    id: "it's worth noting",
    re: w("it(?:'s| is) worth noting|it(?:'s| is) important to (?:note|remember)|notably,"),
    level: "strong",
    why: "할 말 앞에 붙는 덧말입니다. 지우고 그 말을 바로 씁니다.",
  },
  {
    id: "in conclusion",
    re: w("in conclusion|in summary|to sum up|all in all|at the end of the day"),
    level: "strong",
    why: "글을 정리하는 틀입니다. 마지막 사실을 그대로 쓰고 끝냅니다.",
  },
  {
    id: "let's dive in",
    re: w("let's (?:dive|delve|take a (?:closer )?look)|dive (?:into|deep)|deep dive|buckle up"),
    level: "strong",
    why: "독자를 끌고 들어가는 말투입니다. 지우고 내용부터 씁니다.",
  },
  {
    id: "here's the thing",
    re: w("here's the (?:thing|kicker|catch|twist)|the best part\\?|the result\\?|the answer\\?|spoiler:"),
    level: "strong",
    why: "숨겼다 밝히는 틀입니다(한국어 '알고 보니', '결과는?'). 순서대로 씁니다.",
  },
  {
    id: "chatbot phrasing",
    re: w("i hope this helps|let me know if|feel free to|certainly!|great question|happy coding"),
    level: "strong",
    why: "채팅 답에서 쓰는 말이 글에 남은 것입니다. 지웁니다.",
  },
  // ── 틀 ──
  {
    id: "it turned out",
    re: /\bit turned out\b|(?:^|[.!?]\s+)(?:As it )?turns out\b|\bthe (?:real )?culprit\b|\bthe real (?:problem|reason|cause|issue) (?:was|is)\b|\blittle did\b/gi,
    level: "strong",
    why: "숨겼다 밝히는 틀입니다(한국어 '알고 보니', '원인은 ~였습니다'). 일어난 순서대로 '~ so ~'로 씁니다.",
  },
  {
    id: "now (closing)",
    re: /(?:^|[.!?]\s+)Now,? (?:you|it|the|every|each|posts?|I)\b/g,
    level: "weak",
    why: "한국어 '이제 ~합니다'를 옮긴 첫머리입니다. 한 글에 여러 번이면 지우거나 'from today'처럼 때를 밝힙니다.",
    prompt: true,
  },
  {
    id: "not just X, but Y",
    re: /\bnot (?:just|only|merely|simply) [^.;]{1,60}?,? (?:but|it's|it is)\b|\bit(?:'s| is)n't (?:just )?(?:about )?[^.;]{1,40}?[,—–-]+ ?it(?:'s| is)\b/gi,
    level: "strong",
    why: "부정 병렬입니다(한국어 'A가 아니라 B'). 실제로 있었던 일만 씁니다.",
  },
  {
    id: "-ing tail",
    re: /, (?:highlighting|underscoring|emphasizing|showcasing|reflecting|symbolizing|ensuring|fostering|cementing|paving the way)\b/gi,
    level: "weak",
    why: "문장 끝에 '~하며 …을 보여 줍니다'를 덧붙여 의미를 부풀립니다. 뺄 수 있으면 빼고, 필요하면 새 문장으로 씁니다.",
  },
  {
    id: "AI vocabulary",
    re: w("additionally|crucial|pivotal|robust|leverag(?:e|es|ed|ing)|vibrant|showcas(?:e|es|ed|ing)|foster(?:s|ed|ing)?|garner(?:s|ed)?|enhanc(?:e|es|ed|ing)|bolster(?:s|ed)?|streamlin(?:e|es|ed|ing)|empower(?:s|ed|ing)?|align(?:s)? with|resonat(?:e|es|ed|ing)"),
    level: "weak",
    why: "모델이 자주 쓰는 단어입니다. 한 글에 몇 번씩 나오면 쉬운 말로 바꿉니다: add·important·solid·use·show·improve.",
    prompt: true,
  },
  {
    id: "ultimately·overall",
    re: /(?:^|[.!?]\s+)(?:Ultimately|Overall|Moreover|Furthermore|Indeed|Interestingly|Importantly),/g,
    level: "weak",
    why: "문장 첫머리의 정리·연결 부사입니다. 대개 지워도 뜻이 같습니다.",
    prompt: true,
  },
  {
    id: "quietly",
    re: w("quietly|truly|genuinely|incredibly|remarkably"),
    level: "weak",
    why: "힘주는 부사입니다. 빼고 사실만 남깁니다.",
  },
  {
    id: "em dash",
    re: /—[^—\n]{1,80}—/g,
    level: "weak",
    why: "줄표 두 개로 덧말을 끼우는 꼴입니다. 쉼표·괄호나 문장 나누기로 씁니다.",
    prompt: true,
  },
];

export function findEnglishHits(text: string, opts: { quoted?: boolean } = {}): StyleHit[] {
  return findRuleHits(text, EN_STYLE_RULES, opts);
}

/** 영어판 지시문에 넣는 짧은 목록 */
export function englishRulesForPrompt(): string {
  return EN_STYLE_RULES.filter((r) => r.level === "strong" || r.prompt)
    .map((r) => `- ${r.id}${r.level === "weak" ? " (use sparingly)" : ""}: ${r.why}`)
    .join("\n");
}
