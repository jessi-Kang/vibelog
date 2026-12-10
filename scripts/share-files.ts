/**
 * 실행 결과 파일을 Blob에 올려 주소로 나눈다 (12/11). Actions 아티팩트는 zip으로만 받을 수 있어
 * 폰에서 열 수 없었다 — 목소리 비교 녹음을 폰에서 들으려고 만들었다. 주소는 실행 기록에 찍힌다.
 *   npx tsx scripts/share-files.ts <폴더> <Blob 앞부분>
 */
import fs from "node:fs";
import path from "node:path";

async function main() {
  const [dir, prefix] = process.argv.slice(2);
  if (!dir || !prefix) throw new Error("폴더와 Blob 앞부분을 주세요");
  const { put } = await import("@vercel/blob");
  // 아티팩트는 폴더째 올라오기도 한다(art-try는 art-samples/ 밑에) — 하위 폴더까지 연다
  const names = (fs.readdirSync(dir, { recursive: true }) as string[]).sort();
  for (const name of names) {
    const file = path.join(dir, name);
    if (!fs.statSync(file).isFile()) continue;
    const { url } = await put(`${prefix}/${name}`, fs.readFileSync(file), {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    console.log(`${name} ${url}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
