/**
 * 설명 문단 고르기 검사 — `npx tsx scripts/check-repo-docs.ts`. 모델과 GitHub를 부르지 않는다.
 * 커밋이 말하지 않은 기능, 게임의 정답, 파일 이름이 글 재료에 들어가지 않는지 본다.
 */
import type { Octokit } from "@octokit/rest";
import type { RepoCommit } from "./collect";
import { collectRepoDocs, docBlocks, DOCS_CHARS, matchDocs } from "./repo-docs";

let fail = 0;
const say = (ok: boolean, msg: string) => {
  if (!ok) fail++;
  console.log(`  ${ok ? "✓" : "✗"} ${msg}`);
};
const c = (sha: string, message: string): RepoCommit => ({ sha, message, date: "", files: [] });
const DOC = `# 숲 게임

## 타워
- **서리 수정:** 밤의 냉기를 랜턴에 가두어 적을 느리게 하는 타워다. 단계가 오르면 얼음이 유리 밖으로 돋는다. 그림은 \`src/secret-weapon.ts\`(\`FROST\`)에 있다.
- **비밀 항구:** 다음 달에 여는 항구에는 고래가 등대를 끌고 온다. 배를 타면 새 섬으로 건너간다.
- **서리 수정의 정답:** 서리 수정 랜턴을 얼음 유리 단계에서 깨면 범인이 나온다는 냉기 타워 이야기다.

\`\`\`
서리 수정 랜턴 냉기 얼음 유리 코드 블록 안의 글은 읽지 않는다
\`\`\`
`;
/** 단어가 얼마나 드문지는 문서 전체에서 센다. 실제 문서처럼 다른 문단을 채워 둔다 */
const FILLER = Array.from({ length: 30 }, (_, i) =>
  `- **다른 이야기 ${i}:** ${[..."가나다라마바사아자차"].map((a) => `${a}${"거너더러머버서어저처"[i % 10]}${"고노도"[(i / 10) | 0]}`).join(" ")}`,
).join("\n");
const FROST = c("a1", "design: 서리 수정을 랜턴 모양으로 다시 그림\n\n얼음 덩어리로는 냉기를 쓰는 타워인지 읽히지 않아 유리 랜턴에 얼음을 가두었다.");

async function main() {
  const got = matchDocs([FROST, c("a2", "fix: 버튼 색을 고침\n\n눌러도 색이 그대로였다.")], [DOC, FILLER]);
  const text = got.map((d) => d.text).join("\n");
  say(got.length === 1 && got[0].sha === "a1", "커밋이 말한 기능의 문단만 그 커밋에 붙는다");
  say(/적을 느리게 하는 타워/.test(text), "무엇인지 설명하는 문장이 들어 있다");
  say(!/항구|고래/.test(text), "커밋에 없는 기능은 붙지 않는다");
  say(!/범인|정답/.test(text), "정답을 말하는 문단은 빠진다");
  say(!/secret-weapon|FROST/.test(text), "파일 이름과 코드 이름이 남지 않는다");
  say(!docBlocks(DOC).some((b) => /코드 블록 안/.test(b)), "코드 블록은 읽지 않는다");
  say(matchDocs([c("a1", `docs: 설명 문서 고침\n\n${FROST.message}`)], [DOC, FILLER]).length === 0, "문서와 도구만 고친 커밋에는 붙이지 않는다");
  const many = Array.from({ length: 80 }, (_, i) => `단어${"가나다라마바사아자차"[i % 10]}${"거너더러머버서어저처"[(i / 10) | 0]}`);
  const big = matchDocs(
    many.map((w, i) => c(`s${i}`, `feat: ${w}하나 ${w}둘째 ${w}셋째 ${w}넷째 ${w}다섯`)),
    [many.map((w) => `- **${w}하나:** ${`${w}둘째 ${w}셋째 ${w}넷째 ${w}다섯 `.repeat(12)}`).join("\n")],
  );
  say(big.length > 5 && big.reduce((n, d) => n + d.text.length, 0) <= DOCS_CHARS, `전체 길이가 ${DOCS_CHARS}자를 넘지 않는다`);

  const read: string[] = [];
  const octokit = {
    rest: { git: {
      getTree: async (p: { tree_sha: string }) => (read.push(p.tree_sha), { data: { tree: ["README.md", "CLAUDE.md", "docs/devlog/x.md", "devlog/a.md", "LICENSE.md", "src/a.ts"].map((path) => ({ path, type: "blob", sha: path, size: 100 })) } }),
      getBlob: async (p: { file_sha: string }) => (read.push(p.file_sha), { data: { content: Buffer.from(DOC).toString("base64") } }),
    } },
  } as unknown as Octokit;
  await collectRepoDocs(octokit, "o", "r", [FROST]);
  say(JSON.stringify(read) === JSON.stringify(["a1", "README.md"]), "글의 마지막 커밋 때 파일로, 작업 지시와 세션 요약은 빼고 읽는다");
  const broken = { rest: { git: { getTree: async () => { throw Object.assign(new Error("secret/path.md"), { status: 500 }); } } } } as unknown as Octokit;
  const warn = console.warn;
  let logged = "";
  console.warn = (m: string) => void (logged += m);
  const none = await collectRepoDocs(broken, "o", "r", [FROST]);
  console.warn = warn;
  say(none.length === 0 && !/path/.test(logged), "못 읽어도 멈추지 않고, 로그에 경로가 없다");
  console.log(fail ? `${fail}개 실패` : "모두 통과");
  process.exit(fail ? 1 : 0);
}
void main();
