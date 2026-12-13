/**
 * 글 frontmatter `publishedAt` — 글이 처음 나온 시각 (12/14). 홈 잔디가 글이 나온 시간 칸을 흰 계열로 칠한다.
 * 글의 `date`는 날짜뿐이라 몇 시에 나왔는지 알 수 없었다. 같은 글을 다시 쓰면(같은 날 재실행·regen·rewrite)
 * 처음 시각을 그대로 둔다 — 지난 글을 다시 만들 때마다 오늘 칸이 글 칸으로 바뀌지 않게
 */
import fs from "node:fs";

export function publishedAt(file?: string): string {
  if (file) {
    try {
      const m = fs.readFileSync(file, "utf8").match(/^publishedAt: "([^"]+)"$/m);
      if (m && !Number.isNaN(new Date(m[1]).getTime())) return m[1];
    } catch {
      // 처음 쓰는 글
    }
  }
  return new Date().toISOString();
}
