/**
 * 데브로그 사진 검사기 — `npx tsx scripts/check-photos.ts`
 *
 * 모델·GitHub·Blob을 부르지 않고 고정 답으로 scripts/photos.ts를 다시 태운다. 비공개 레포의 파일 이름이
 * 나가지 않는지, 검사하지 못한 사진이 빠지는지, 실패해도 멈추지 않는지를 본다.
 */
import fs from "node:fs";
import path from "node:path";
import type { Octokit } from "@octokit/rest";
import sharp from "sharp";
import { cleanPhotos, cleanVideos } from "../lib/post-video";
import type { RepoCommit } from "./collect";
import { choosePhotos, collectShots, fmtPhotos, isShotPath, parsePhotoReply, toWebp, type PhotoDeps, type PhotoResult } from "./photos";
import { bodyBlocks, bodyShotProblems, cleanBodyScreens, markProblems, titleShotProblem } from "./title-shot";

let fail = 0;
const say = (ok: boolean, msg: string) => {
  if (!ok) fail++;
  console.log(`  ${ok ? "✓" : "✗"} ${msg}`);
};
const eq = (a: unknown, b: unknown, msg: string) => say(JSON.stringify(a) === JSON.stringify(b), `${msg}${JSON.stringify(a) === JSON.stringify(b) ? "" : ` — ${JSON.stringify(a)}`}`);

const png = (color: string, w = 64, h = 40) =>
  sharp({ create: { width: w, height: h, channels: 3, background: color } }).withExif({ IFD0: { Artist: "SECRET-ARTIST" } }).png().toBuffer();
const SEC = {
  ko: { did: "첫 문단입니다.\n\n둘째 문단에서 목록 화면을 고쳤어요.", why: "이유를 적은 문단입니다." },
  en: { did: "First.\n\nSecond.", why: "Why." },
};
const ans = (photo: number, o: object = {}) => ({
  photo, text: "", risk: [], use: true, section: "did", after: photo - 1, alt: "목록 화면에 카드 4개가 놓여 있어요", altEn: "A list with four cards", caption: "", captionEn: "", ...o,
});
const parse = (items: unknown, count = 1, taken: string[] = []) => parsePhotoReply(typeof items === "string" ? items : JSON.stringify(items), count, SEC, new Set(taken));
const BLOB = "https://abc.public.blob.vercel-storage.com/devlog-photos/";

/** 폴더 안팎의 파일이 섞인 비공개 레포 */
const NAME = "hidden-weapon-name";
function fakeRepo(files: Record<string, Buffer>, commits: { sha: string; files: { filename: string; status: string; sha: string }[] }[], tree: string[] | null, calls: string[]) {
  return {
    rest: {
      repos: {
        listCommits: async (p: { path?: string }) => (p.path ? { data: commits.map((c) => ({ sha: c.sha })) } : { data: [{ sha: "head", commit: { tree: { sha: "root" } } }] }),
        getCommit: async (p: { ref: string }) => {
          calls.push(`commit:${p.ref}`);
          return { data: { files: commits.find((c) => c.sha === p.ref)!.files } };
        },
      },
      git: {
        getTree: async (p: { tree_sha: string }) => {
          calls.push(`tree:${p.tree_sha}`);
          if (p.tree_sha === "root") return { data: { tree: [{ path: "src", type: "tree", sha: "t0" }, ...(tree ? [{ path: "devlog-shots", type: "tree", sha: "t1" }] : [])] } };
          return { data: { tree: (tree ?? []).map((t) => ({ path: t.replace(/^@/, ""), type: "blob", mode: t.startsWith("@") ? "120000" : "100644", size: 100 })) } };
        },
        getBlob: async (p: { file_sha: string }) => {
          calls.push(`blob:${p.file_sha}`);
          return { data: { content: files[p.file_sha].toString("base64") } };
        },
      },
    },
  } as unknown as Octokit;
}
const commit = (sha: string, message: string): RepoCommit => ({ sha, message, date: "2026-12-22T00:00:00Z", files: [] });

async function main() {
  console.log("수집");
  say(isShotPath("devlog-shots/a.png") && isShotPath("devlog-shots/x/a.WEBP"), "폴더 안 png·webp를 받는다");
  say(!["src/a.png", "devlog-shots-old/a.png", "devlog-shots/a.svg", "devlog-shots/a.gif", "devlog-shots/../src/a.png", "x/devlog-shots/a.png"].some(isShotPath), "폴더 밖·다른 형식은 받지 않는다");
  const red = await png("#a00"), green = await png("#0a0"), blue = await png("#00a");
  const files = { r: red, g: green, b: blue, out: red };
  const f = (filename: string, sha: string, status = "added") => ({ filename, sha, status });
  const commits = [
    { sha: "c3", files: [f("devlog-shots/gone.png", "b", "removed"), f(`devlog-shots/${NAME}.png`, "g", "modified")] },
    { sha: "c2", files: [f("devlog-shots/gone.png", "b"), f(`src/${NAME}.png`, "out"), f("devlog-shots/link.png", "out")] },
    { sha: "c1", files: [f(`devlog-shots/${NAME}.png`, "r")] },
  ];
  const mats = [commit("c3", "fix: 화면 고침\n\nCo-Authored-By: X <a@b.co>"), commit("c2", "feat: 둘"), commit("c1", "feat: 하나")];
  let calls: string[] = [];
  const repo = { owner: "o", repo: "r", commits: mats };
  const got = await collectShots(fakeRepo(files, commits, [`${NAME}.png`, "@link.png"], calls), repo, 8);
  eq([got.found, got.shots.length], [1, 1], "고친 파일은 마지막 것 하나, 지운 파일·링크는 뺀다");
  eq(calls.filter((c) => c.startsWith("blob:")), ["blob:g"], "폴더 밖 파일은 열지 않는다");
  say(!JSON.stringify(got).includes(NAME) && !got.shots[0].commit.includes("Co-Authored"), "파일 이름과 서명 줄이 결과에 없다");
  calls = [];
  const none = await collectShots(fakeRepo(files, commits, null, calls), repo, 8);
  eq([none.found, calls], [0, ["tree:root"]], "폴더가 없는 레포는 맨 위 목록만 보고 끝낸다");
  const other = await collectShots(fakeRepo(files, commits, [`${NAME}.png`], []), { ...repo, commits: [commit("zz", "feat: 다른 글의 커밋")] }, 8);
  eq(other.found, 0, "이 글에 들지 않은 커밋의 사진은 쓰지 않는다");
  const many = [{ sha: "c2", files: ["r", "g", "b"].map((s, i) => f(`devlog-shots/m${i}.png`, s)) }, { sha: "c1", files: [f("devlog-shots/n.png", "x1")] }];
  const capped = await collectShots(fakeRepo({ ...files, x1: await png("#fff") }, many, ["m0.png", "m1.png", "m2.png", "n.png"], []), repo, 2);
  eq([capped.shots.map((s) => s.commit), capped.dropped], [["feat: 하나", "feat: 둘"], { limit: 2 }], "상한을 넘으면 커밋마다 한 장씩 고른다");
  const story = await collectShots(fakeRepo({ ...files, x1: await png("#fff") }, many, ["m0.png", "m1.png", "m2.png", "n.png"], []), repo, 2, [["c2"]]);
  eq(story.shots.map((s) => s.commit), ["feat: 둘", "feat: 둘"], "상한을 넘으면 본문 이야기의 커밋부터 고른다");
  const two = await collectShots(fakeRepo({ ...files, x1: await png("#fff") }, many, ["m0.png", "m1.png", "m2.png", "n.png"], []), repo, 2, [["c2"], ["c1", "없는 해시"]]);
  eq(two.shots.map((s) => s.commit), ["feat: 하나", "feat: 둘"], "이야기가 둘이면 이야기마다 한 장씩 돌아간다");

  console.log("변환");
  const w = (await toWebp(red))!;
  const meta = await sharp(w.webp).metadata();
  say(red.includes("SECRET-ARTIST") && !w.webp.includes("SECRET-ARTIST") && !meta.exif && meta.format === "webp", "메타데이터를 지운다");
  const noise = await sharp(Buffer.from(Array.from({ length: 64 * 40 * 3 }, (_, i) => (i * 73) % 251)), { raw: { width: 64, height: 40, channels: 3 } }).png().toBuffer();
  say((await sharp((await toWebp(noise))!.webp).raw().toBuffer()).equals(await sharp(noise).raw().toBuffer()), "작은 화면은 픽셀이 원본과 같다");
  const big = (await toWebp(await png("#123", 4000, 2000)))!;
  eq([big.width, big.height], [2000, 1000], "긴 변을 2,000px로 줄인다");
  eq([await toWebp(Buffer.from("../src/secret")), await toWebp(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>"))], [null, null], "그림이 아닌 파일과 SVG는 버린다");

  console.log("모델 답");
  eq(parse([ans(1)]).picks.length, 1, "통과한 사진");
  eq(parse([ans(1, { use: false })]).dropped, { unfit: 1 }, "맞는 문단 없음");
  eq(parse([ans(1, { risk: ["spoiler"] })]).dropped, { spoiler: 1 }, "단서가 보이는 사진");
  eq(parse([ans(1, { risk: ["뭔가"] })]).dropped, { unchecked: 1 }, "모르는 위험 표시도 뺀다");
  eq(parse([{ ...ans(1), risk: undefined }]).dropped, { unchecked: 1 }, "검사 칸이 없는 답");
  eq(parse([{ ...ans(1), text: undefined }]).dropped, { unchecked: 1 }, "글자를 받아 적지 않은 답");
  eq(parse([ans(1), ans(1, { risk: ["secret"] })]).dropped, { unchecked: 1 }, "한 사진에 답이 둘");
  eq(parse([ans(1)], 2).dropped, { unchecked: 1 }, "답에서 빠진 사진");
  eq(parse("깨진 답 [", 2).dropped, { unchecked: 2 }, "못 읽은 답");
  eq(parse([ans(1, { after: 7 })]).dropped, { unfit: 1 }, "없는 문단");
  eq(parse([ans(1, { section: "news" })]).dropped, { unfit: 1 }, "사진 자리가 아닌 섹션");
  const storySec = { ko: { did: "큰 이야기입니다.\n\n### 더한 이야기\n\n그 본문입니다.\n\n### 본문 없는 소제목" }, en: { did: "Main.\n\n### More\n\nBody.\n\n### Bare" } };
  const at = (after: number) => parsePhotoReply(JSON.stringify([ans(1, { after })]), 1, storySec, new Set());
  eq(at(1).picks[0]?.after, 2, "소제목을 가리킨 자리는 다음 문단으로 옮긴다");
  eq(at(3).dropped, { unfit: 1 }, "본문이 없는 소제목 뒤에는 놓지 않는다");
  eq(parse([ans(1)], 1, ["did:0"]).dropped, { overlap: 1 }, "다이어그램이 있는 문단");
  eq(parse([ans(1), ans(2, { after: 0 })], 2).dropped, { overlap: 1 }, "한 문단에 사진 둘");
  eq(parse([ans(1, { caption: "둘째 문단에서 목록 화면을 고쳤어요", captionEn: "Second" })]).picks[0].caption, "", "본문을 되풀이한 설명은 비운다");
  eq(parse([ans(1, { alt: "" })]).dropped, { wording: 1 }, "대체 글이 없는 답");
  eq(parse([ans(1, { alt: "설정을 통해 화면이 되어진다" })]).dropped, { wording: 1 }, "표현 검사에 걸린 설명");
  eq(parse([ans(1, { altEn: "목록 화면" })]).dropped, { wording: 1 }, "영어판에 한국어");

  console.log("한 편");
  let uploads = 0;
  const run = (items: unknown, o: Partial<PhotoDeps> = {}, shots = [red, green]) =>
    choosePhotos("제목", SEC, [], {
      collect: async () => ({ shots: shots.map((bytes) => ({ bytes, commit: "feat: 화면" })), found: shots.length, dropped: {} }),
      ask: async () => JSON.stringify(items),
      upload: async () => `${BLOB}${++uploads}.webp`,
      ...o,
    });
  delete process.env.TYPESAFE_API_KEY; // 모양 규칙만으로 본다 — 밖으로 보내지 않는다
  let r: PhotoResult = await run([ans(1, { text: "http://localhost:3000/admin" }), ans(2)]);
  eq([r.photos.length, r.dropped, uploads], [1, { internal: 1 }, 1], "사진 속 글자가 안전 검사에 걸리면 그 사진만 빼고, 올리지도 않는다");
  eq(cleanPhotos(r.photos).length, 1, "저장한 꼴을 화면이 그대로 읽는다");
  r = await run([ans(1), ans(2, { alt: "창고 화면이 보여요" })], { ground: async () => [{ sentence: "창고 화면이 보여요" }] });
  eq([r.photos.length, r.dropped], [1, { ground: 1 }], "커밋 메시지보다 구체적인 설명이 붙은 사진만 뺀다");
  r = await run([ans(1), ans(2)], { ground: async () => [{ sentence: "어디에도 없는 문장" }] });
  eq([r.photos.length, r.dropped], [0, { ground: 2 }], "어느 사진인지 모르는 지적이면 모두 뺀다");
  r = await run([ans(1)], { ground: async () => { throw new Error("x"); } }, [red]);
  eq([r.photos.length, r.dropped], [0, { unchecked: 1 }], "설명 검사를 못 하면 뺀다");
  r = await run([ans(1)], { upload: async () => { throw new Error("x"); } }, [red]);
  eq([r.photos.length, r.dropped], [0, { upload: 1 }], "올리지 못한 사진");
  let asked = 0;
  r = await run([], { ask: async () => (asked++, "[]") }, []);
  eq([r.found, asked], [0, 0], "캡처가 없으면 모델을 부르지 않는다");
  say(await run([], { ask: async () => { throw new Error("모델 오류"); } }).then(() => false, () => true), "모델 오류는 던진다 (run.ts가 받아 글은 그대로 낸다)");
  let prompt = "";
  r = await choosePhotos("제목", SEC, [], {
    collect: () => collectShots(fakeRepo(files, commits, [`${NAME}.png`], []), repo, 8),
    ask: async (p) => ((prompt = p), JSON.stringify([ans(1)])),
    upload: async () => `${BLOB}x.webp`,
  });
  say(r.photos.length === 1 && !(prompt + JSON.stringify(r) + JSON.stringify(fmtPhotos(r))).includes(NAME) && !prompt.includes("devlog-shots"), "파일 이름·경로가 모델 지시문·결과·실행 기록에 없다");
  eq(fmtPhotos({ photos: r.photos, dropped: { spoiler: 2, unfit: 1 }, found: 4 }).ko, "1장 · 뺀 것: 커밋 메시지가 밝히지 않은 내용 2, 맞는 문단 없음 1", "실행 기록에는 종류와 장수만");

  console.log("제목이 가리키는 화면");
  eq(parse([ans(1, { titleShot: true }), ans(2, { titleShot: true })], 2).picks.map((p) => p.titleShot), [true, false], "제목 화면 표시는 글마다 한 장");
  const forTitle = async (screen: string) => {
    let seen = "";
    const got = await choosePhotos("제목", SEC, [], {
      collect: async () => ({ shots: [{ bytes: red, commit: "feat: 화면" }], found: 1, dropped: {} }),
      ask: async (p) => ((seen = p), JSON.stringify([ans(1, { titleShot: true })])),
      upload: async () => `${BLOB}t.webp`,
    }, screen);
    return [seen.includes("목록 화면\n"), cleanPhotos(got.photos)[0].titleShot ?? null];
  };
  eq(await forTitle("목록 화면"), [true, true], "화면 이름을 모델에 넘기고 고른 사진에 표시를 남긴다");
  eq((await forTitle(""))[1], null, "제목이 화면을 가리키지 않으면 표시하지 않는다");
  const miss = (data: Record<string, unknown>, has = false, date = "2026-12-28") => titleShotProblem(date, data, has) !== null;
  eq([miss({ titleScreen: "목록 화면" }), miss({ titleScreen: "목록 화면" }, true), miss({ titleScreen: "" })], [true, false, false], "화면이 있는데 캡처가 없으면 걸린다");
  eq([miss({}), miss({}, false, "2026-12-27"), miss({ intro: true })], [true, false, false], "칸이 없는 새 글은 걸리고, 지난 글과 소개 글은 지나간다");
  eq([miss({ titleScreen: "목록 화면", noTitleShot: "private" }), miss({ titleScreen: "목록 화면", noTitleShot: "없음" })], [false, true], "넣지 못하는 이유는 정해 둔 것만 받는다");

  console.log("본문 대목이 말하는 화면");
  const KO = "## 뭘 했나 | 새 목록\n\n첫 문단\n\n둘째 문단\n\n### 팝업을 닫는 버튼\n\n셋째 문단\n\n## 왜 | 찾기 어려웠습니다\n\n이유\n\n## 삽질 포인트\n\n특별한 삽질은 없었습니다.\n\n## 다음 할 것 | 확인\n\n확인합니다.";
  const rows = [["새 목록", "목록 화면"], ["팝업을 닫는 버튼", "검색 팝업"], ["찾기 어려웠습니다", ""]];
  eq(bodyBlocks(KO, rows).map((b) => [b.section, b.from, b.to, b.screen]), [["did", 0, 1, "목록 화면"], ["did", 3, 3, "검색 팝업"], ["why", 0, 0, ""]], "섹션과 이야기를 대목으로 나누고, 삽질이 없는 섹션과 다음 할 것은 보지 않는다");
  const bare = (data: Record<string, unknown>, afters: number[], date = "2026-12-30") => bodyShotProblems(date, data, KO, afters.map((after) => ({ section: "did", after }))).length;
  eq([bare({ bodyScreens: rows }, [1, 3]), bare({ bodyScreens: rows }, [0, 1]), bare({ bodyScreens: rows }, [])], [0, 1, 2], "화면이 있는 대목마다 그 대목 안에 캡처가 있어야 한다");
  eq([bare({}, [1, 3]), bare({ bodyScreens: rows.slice(0, 2) }, [1, 3]), bare({}, [], "2026-12-29"), bare({ intro: true }, [])], [3, 1, 0, 0], "적지 않은 대목은 걸리고, 지난 글과 소개 글은 지나간다");
  eq([bare({ bodyScreens: [["새 목록", "목록 화면", "gone"], ...rows.slice(1)] }, [3]), bare({ bodyScreens: [["새 목록", "목록 화면", "없음"], ...rows.slice(1)] }, [3])], [0, 1], "본문도 넣지 못하는 이유는 정해 둔 것만 받는다");
  const para = (screens: unknown, afters: number[], ko = KO) => bodyShotProblems("2027-01-01", { bodyScreens: screens }, ko, afters.map((after) => ({ section: "did", after }))).length;
  const each = [["새 목록", ["목록 화면", "홈"]], ["팝업을 닫는 버튼", ["검색 팝업"]], ["찾기 어려웠습니다", [""]]];
  eq([para(each, [0, 1, 3]), para(each, [1, 3]), para([["새 목록", ["목록 화면", ""]], ...each.slice(1)], [0, 3])], [0, 1, 0], "새 글은 화면을 말하는 문단마다 캡처가 있어야 한다");
  eq([para(rows, [0, 1, 3]), para([["새 목록", ["목록 화면"]], ...each.slice(1)], [0, 1, 3])], [3, 1], "새 글에서 문단마다 적지 않았거나 빠뜨린 문단은 걸린다");
  eq(para(each, [0, 1, 3], KO.replace("이유\n", "이유\n\n모두 새해 복 많이 받으세요!\n")), 0, "그날 인사 문단은 세지 않는다");
  eq(cleanBodyScreens([["가", ["나", 3, " 다 "]]]), [["가", ["나", "", "다"]]], "문단마다 적은 화면은 자리를 지킨다");
  eq(cleanBodyScreens([["가", " 나  다 "], ["가"], "라", ["", "마"], ["바", ""]]), [["가", "나 다"], ["바", ""]], "모델 답에서 글자 쌍만 남긴다");
  let bodyPrompt = "";
  await choosePhotos("제목", SEC, [], { collect: async () => ({ shots: [{ bytes: red, commit: "feat: 화면" }], found: 1, dropped: {} }), ask: async (p) => ((bodyPrompt = p), "[]") }, "", bodyBlocks(KO, rows).filter((b) => b.screen));
  say(bodyPrompt.includes("did 문단 3–3: 검색 팝업"), "대목의 화면과 문단 범위를 모델에 넘긴다");

  console.log("캡처에서 글이 말하는 자리");
  const box = [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }];
  const cap = { kind: "image" as const, caption: "목록" };
  eq([markProblems([cap]).length, markProblems([{ ...cap, marks: box }]).length, markProblems([{ ...cap, whole: true }]).length, markProblems([{ caption: "영상" }]).length], [1, 0, 0, 0], "표시도 whole도 없는 캡처만 걸리고 영상은 지나간다");

  console.log("읽는 쪽");
  const one = r.photos[0];
  eq([cleanPhotos([{ ...one, src: "https://evil.example/a.webp" }]).length, cleanPhotos([{ ...one, src: "/media/a.png" }]).length, cleanPhotos([{ ...one, kind: undefined }]).length], [0, 0, 0], "photos.json은 우리 Blob의 사진만");
  eq(cleanVideos([one]).length, 0, "videos.json은 Blob 주소를 받지 않는다");
  const local = { ...one, src: "/media/a.webp" };
  eq([cleanVideos([{ ...local, srcEn: "/media/a-en.webp" }])[0]?.srcEn, cleanVideos([{ ...local, srcEn: "https://evil.example/a.webp" }]).length], ["/media/a-en.webp", 0], "영어 화면의 사진도 이 사이트 파일만 받는다");
  eq([cleanVideos([{ ...local, marksEn: box }])[0]?.marksEn, cleanVideos([{ ...local, marksEn: [{ x: 2, y: 0, w: 1, h: 1 }] }])[0]?.marksEn], [box, undefined], "영어 캡처의 자리도 그림 안의 비율만 받는다");
  for (const dir of fs.readdirSync("content/devlog"))
    for (const n of fs.readdirSync(path.join("content/devlog", dir)).filter((x) => x.endsWith(".photos.json"))) {
      const v = JSON.parse(fs.readFileSync(path.join("content/devlog", dir, n), "utf8"));
      say(cleanPhotos(v).length === v.length, `저장된 사진 ${dir}/${n}`);
    }
  console.log(fail ? `\n${fail}개 실패` : "\n통과");
  if (fail) process.exitCode = 1;
}
main();
