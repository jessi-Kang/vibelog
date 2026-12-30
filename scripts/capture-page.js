/**
 * capture-page.js — 화면 안에서 도는 캡처 계산 (브라우저에 글자 그대로 넣는다, scripts/capture.ts).
 *
 * 화면을 정해 둔 창으로 자르던 때는 카드가 위아래에서 잘리고 말과 상관없는 부분까지 담겨 글자가 작았다 (12/31).
 * 여기서는 화면을 "조각"(카드, 줄, 제목, 그림)으로 나누고, 말하는 것이 든 조각에서 시작해 이웃 조각을 통째로만
 * 더한다. 그래서 어느 캡처도 카드나 글자 가운데에서 잘리지 않는다.
 *
 * tsx가 함수마다 도우미(__name)를 붙이면 브라우저에서 죽으므로 .js로 둔다.
 */
(() => {
  const round = (v) => Math.round(v * 10) / 10;
  const norm = (s) => (s || "").replace(/[\s\u00a0]+/g, " ").trim();
  const rectOf = (r) => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });
  const right = (r) => r.x + r.w;
  const bottom = (r) => r.y + r.h;
  const union = (rs) => {
    const x = Math.min(...rs.map((r) => r.x));
    const y = Math.min(...rs.map((r) => r.y));
    return { x, y, w: Math.max(...rs.map(right)) - x, h: Math.max(...rs.map(bottom)) - y };
  };
  const inside = (a, b, slack = 1) => a.x >= b.x - slack && a.y >= b.y - slack && right(a) <= right(b) + slack && bottom(a) <= bottom(b) + slack;
  const hits = (a, b, gap = 0) => a.x < right(b) + gap && right(a) + gap > b.x && a.y < bottom(b) + gap && bottom(a) + gap > b.y;
  const seen = (el) => {
    const s = getComputedStyle(el);
    if (s.display === "contents") return true;
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.1) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const clear = (c) => c === "transparent" || /, 0\)$/.test(c) || /\/ 0\)$/.test(c);
  /** 테두리나 바탕이 있고 모서리가 둥근 상자 */
  const isCard = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 28) return false;
    const edge = ["Top", "Right", "Bottom", "Left"].every((d) => parseFloat(s["border" + d + "Width"]) > 0 && !clear(s["border" + d + "Color"]));
    return edge || (parseFloat(s.borderTopLeftRadius) >= 6 && !clear(s.backgroundColor));
  };
  const directText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && norm(n.textContent));
  const MEDIA = "img,svg,canvas,video,picture,button,input,textarea,select";

  /** 글자마다 화면 자리 — 줄이 꺾인 글자는 줄마다 하나 */
  const texts = () => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const text = norm(n.textContent);
      const el = n.parentElement;
      if (!text || !el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName)) continue;
      let up = el;
      while (up && seen(up)) up = up.parentElement === document.documentElement ? null : up.parentElement;
      if (up) continue;
      const g = document.createRange();
      g.selectNodeContents(n);
      const lines = [...g.getClientRects()].filter((r) => r.width > 1 && r.height > 1).map(rectOf);
      if (lines.length) out.push({ el, text, lines, node: n, rect: union(lines) });
    }
    return out;
  };

  /** 화면의 조각들 — 위에서 아래로 */
  const atoms = (maxH) => {
    const out = [];
    const walk = (el) => {
      if (!seen(el)) return;
      const r = rectOf(el.getBoundingClientRect());
      const whole = el.matches(MEDIA) || directText(el) || (isCard(el) && r.h <= maxH);
      if (whole && getComputedStyle(el).display !== "contents") out.push({ el, rect: r });
      else for (const c of el.children) walk(c);
    };
    for (const c of document.body.children) walk(c);
    return out.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  };

  /** 글자를 감싼 카드나 목록의 한 줄 */
  const boxOf = (el) => {
    let row = null;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (isCard(e)) return row || e;
      const r = e.getBoundingClientRect();
      if (!row && e.matches("li,tr,a,[role=row],[role=listitem]") && r.width >= innerWidth * 0.4) row = e;
    }
    return row || el;
  };
  /**
   * 글자가 실제로 칠해진 자리. 줄 상자로 테두리를 두르면 한글이 상자 아래쪽에 앉아 위 여백만 넓었다 (12/31).
   * 줄 상자의 윗선과 폰트의 윗선이 같으므로, 거기서 기준선을 구해 글자 모양의 위아래와 양옆을 잰다
   */
  const inkOf = (el, text, box) => {
    const s = getComputedStyle(el);
    const g = document.createElement("canvas").getContext("2d");
    // 잰 값이 정수로 떨어지므로 크게 재서 나눈다 — 확대하면 1px 차이도 눈에 띈다
    const Z = 16;
    g.font = `${s.fontStyle} ${s.fontWeight} ${parseFloat(s.fontSize) * Z}px ${s.fontFamily}`;
    if (s.letterSpacing !== "normal") g.letterSpacing = `${parseFloat(s.letterSpacing) * Z}px`;
    const big = g.measureText(s.textTransform === "uppercase" ? text.toUpperCase() : text);
    const m = {};
    for (const key of ["width", "fontBoundingBoxAscent", "fontBoundingBoxDescent", "actualBoundingBoxAscent", "actualBoundingBoxDescent", "actualBoundingBoxLeft", "actualBoundingBoxRight"]) m[key] = big[key] / Z;
    const tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    // 여러 줄이거나 잰 폭이 화면과 다르면 줄 상자를 그대로 쓴다
    if (!tall || box.h > tall * 1.5 || Math.abs(m.width - box.w) > 3) return box;
    // 브라우저는 폰트의 위아래 높이를 정수로 맞춰 줄을 놓는다
    const base = box.y + Math.round(m.fontBoundingBoxAscent);
    const x = box.x - m.actualBoundingBoxLeft;
    return { x, y: base - m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent };
  };
  /** 글자와 테두리 사이 — 네 면이 같다. 이 자리에는 화면 대신 바탕색을 칠한다. 바로 옆 가운뎃점이 여백에 걸쳤다 */
  const TEXT_PAD = 5;
  const backOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (!clear(c) && !/(,|\/) ?0?\.\d+\)$/.test(c)) return c;
    }
    return undefined;
  };
  /** 대본이 적은 글자를 화면에서 찾는다. 하나로 정해지지 않으면 이유를 돌려준다 */
  const locate = (m, all) => {
    const want = norm(m.find);
    let pool = all;
    if (m.in) {
      const homes = all.filter((t) => t.text === norm(m.in) || t.text.includes(norm(m.in))).map((t) => boxOf(t.el));
      const uniq = [...new Set(homes)];
      const exact = [...new Set(all.filter((t) => t.text === norm(m.in)).map((t) => boxOf(t.el)))];
      let home = exact.length === 1 ? exact : uniq;
      // 글 제목이나 설명에도 그 이름이 나온다 — 찾는 글자까지 함께 든 카드로 좁힌다
      if (home.length > 1) {
        const both = (exact.length ? exact : uniq).filter((h) => all.some((t) => t.text === want && h.contains(t.el)));
        if (both.length) home = both;
      }
      if (home.length !== 1) return { problem: home.length ? `"${m.in}"이 여러 곳에 있음` : `"${m.in}"이 화면에 없음` };
      pool = all.filter((t) => home[0].contains(t.el));
    }
    let hit = pool.filter((t) => t.text === want);
    if (!hit.length) hit = pool.filter((t) => t.text.includes(want));
    if (!hit.length) {
      // 글자가 없는 그림은 접근 이름으로 찾는다
      const named = [...document.querySelectorAll("[aria-label],[alt],[title]")].filter(
        (e) => seen(e) && !e.closest("nav") && [e.getAttribute("aria-label"), e.getAttribute("alt"), e.getAttribute("title")].some((a) => a && norm(a).includes(want)),
      );
      if (named.length === 1) return { el: named[0], rect: rectOf(named[0].getBoundingClientRect()), graphic: true };
      return { problem: `"${m.find}"이 화면에 없음` };
    }
    // 메뉴에 같은 글자가 있으면 본문의 것을 고른다
    const body = hit.filter((t) => !t.el.closest("nav,footer"));
    if (body.length) hit = body;
    if (m.nth != null) hit = hit.slice(m.nth, m.nth + 1);
    // 같은 카드 안에서 되풀이된 글자는 카드를 가리킬 때만 하나로 본다
    if (hit.length > 1 && m.box && new Set(hit.map((t) => boxOf(t.el))).size === 1) hit = hit.slice(0, 1);
    if (hit.length !== 1) return { problem: `"${m.find}"이 여러 곳(${hit.length})에 있음 — in으로 어느 카드인지 적어야 함` };
    const t = hit[0];
    if (t.text === want || t.lines.length > 1) return { el: t.el, rect: t.rect, ink: t.lines.length > 1 ? t.rect : inkOf(t.el, t.text, t.rect) };
    // 긴 글자 속 한 토막 — 그 토막만 잰다
    const raw = t.node.textContent;
    const at = raw.indexOf(want);
    if (at < 0) return { el: t.el, rect: t.rect };
    const g = document.createRange();
    g.setStart(t.node, at);
    g.setEnd(t.node, at + want.length);
    const part = rectOf(g.getBoundingClientRect());
    return { el: t.el, rect: part, ink: inkOf(t.el, want, part) };
  };

  /**
   * 담을 자리를 정한다.
   * opts: { ratioMin, ratioMax, margin, growMax, crop, cropMax } — ratio는 높이 ÷ 폭의 아래와 위 한도, crop은 이웃 없이 오리기
   */
  const frame = (marks, opts) => {
    const all = texts();
    const problems = [];
    const found = [];
    for (const m of marks) {
      const f = locate(m, all);
      if (f.problem) {
        // 조각 안에서 표시할 글자를 못 찾으면 표시만 뺀다
        if (opts.crop && found.length) continue;
        problems.push(f.problem);
        continue;
      }
      let rect = f.rect;
      let radius = 6;
      let text = !m.box && !f.graphic;
      const home = boxOf(f.el);
      if (m.section) {
        // 제목이 이끄는 구역 — 제목을 품은 가장 작은 section
        const s = f.el.closest("section") || home;
        rect = rectOf(s.getBoundingClientRect());
        radius = 12;
        text = false;
      } else if (m.box) {
        rect = rectOf(home.getBoundingClientRect());
        radius = parseFloat(getComputedStyle(home).borderTopLeftRadius) || 8;
      }
      found.push({ el: f.el, ink: f.ink || f.rect, rect, radius, text, label: f.rect, home: rectOf(home.getBoundingClientRect()) });
    }
    if (problems.length) return { problems };

    // 가리킨 글자를 키울 자리를 찾는 함수 — clip은 그림에 담기는 자리
    const grower = (clip) => {
      // 카드 테두리에 닿지 않는 거리 — 무대 조각은 카드 끝에 굵은 테두리가 한 겹 더 있다
      const gap = opts.crop ? 8 : 5;
      // 가리킨 글자를 키울 자리 — 옆 글자와 그림을 덮지 않고 제 카드 밖으로 나가지 않는 데까지
      const lines = all.flatMap((t) => t.lines).concat(
        [...document.querySelectorAll("svg,img,canvas,video")].filter(seen).map((e) => rectOf(e.getBoundingClientRect())).filter((r) => r.w < 200 && r.h < 200),
      );
      return (f, max) => {
        const base = { x: f.ink.x - TEXT_PAD, y: f.ink.y - TEXT_PAD, w: f.ink.w + 2 * TEXT_PAD, h: f.ink.h + 2 * TEXT_PAD };
        const others = lines.filter((r) => !hits(r, { x: f.rect.x + 1, y: f.rect.y + 1, w: f.rect.w - 2, h: f.rect.h - 2 }) && hits(r, clip));
        // 바로 붙어 있는 글자는 처음부터 조금 걸친다 — 그보다 더 덮지만 않으면 된다
        const cover = (r, o) => Math.max(0, Math.min(right(r), right(o)) - Math.max(r.x, o.x)) * (hits(r, o) ? 1 : 0);
        const limit = inside(f.rect, f.home) && f.home.h > base.h + 12 ? f.home : clip;
        for (let g = max; g > 1.001; g -= 0.05) {
          for (const ay of [0.5, 1, 0, 0.75, 0.25]) {
            for (const ax of [0.5, 0, 1, 0.75, 0.25]) {
              const r = { x: base.x - base.w * (g - 1) * ax, y: base.y - base.h * (g - 1) * ay, w: base.w * g, h: base.h * g };
              if (inside(r, { x: limit.x + gap, y: limit.y + gap, w: limit.w - 2 * gap, h: limit.h - 2 * gap }, 0) && inside(r, clip, 0) && !others.some((o) => cover(r, o) > cover(base, o) + 0.5)) return { base, to: r, g };
            }
          }
        }
        return { base, to: base, g: 1 };
      };
    };

    if (opts.crop) {
      // 무대에 놓는 조각 — 첫째가 오릴 카드이고 둘째부터는 그 안에서 표시할 글자다.
      // 목록의 한 줄만 오리면 제목도 옆 줄도 없는 납작한 띠가 되어 잘못 찍힌 화면으로 보였다 (12/31).
      // 줄을 가리키면 그 줄이 든 목록을 통째로 오리고, 어느 줄인지는 표시로 알린다
      const row = boxOf(found[0].el);
      let card = row;
      while (card && card !== document.body && !isCard(card)) card = card.parentElement;
      if (!card || card === document.body) return { problems: ["카드나 목록 안에 있지 않아 조각으로 오릴 수 없음"] };
      const c = rectOf(card.getBoundingClientRect());
      if (c.h > c.w * opts.cropMax) return { problems: ["그 카드나 목록이 길어 한 조각으로 오리면 글자가 작아짐"] };
      const x = Math.max(0, c.x);
      const clip = { x, y: Math.max(0, c.y), w: Math.min(innerWidth, right(c)) - x, h: c.h };
      const grow = grower(clip);
      const near = (r, p) => ({ x: round(r.x - clip.x - p), y: round(r.y - clip.y - p), w: round(r.w + 2 * p), h: round(r.h + 2 * p) });
      const spots = found.slice(1).filter((f) => inside(f.rect, c)).map((f) => ({ ...near(f.ink, TEXT_PAD), to: near(grow(f, opts.growMax).to, 0), r: 6, text: true, pad: TEXT_PAD, bg: backOf(f.el) }));
      if (!spots.length && row !== card) spots.push({ ...near(rectOf(row.getBoundingClientRect()), -4), r: 8, text: false });
      return { clip, marks: spots.map((s) => ({ to: { x: s.x, y: s.y, w: s.w, h: s.h }, ...s })) };
    }
    const maxH = innerWidth * opts.ratioMax;
    const parts = atoms(maxH);
    const need = union(found.map((f) => f.rect));
    // 말하는 것이 든 조각 전부에서 시작한다
    let picked = parts.filter((p) => found.some((f) => hits(p.rect, f.rect)));
    if (!picked.length) return { problems: ["가리킬 조각을 찾지 못함"] };
    const close = () => {
      // 같은 높이에 걸친 조각은 함께 담는다 — 옆 카드가 잘리지 않게
      for (;;) {
        const u = union([...picked.map((p) => p.rect), need]);
        const more = parts.filter((p) => !picked.includes(p) && p.rect.y < bottom(u) - 1 && bottom(p.rect) > u.y + 1);
        if (!more.length) return u;
        picked.push(...more);
      }
    };
    let u = close();
    const width = () => {
      const x = Math.max(0, u.x - opts.margin);
      return Math.min(innerWidth, right(u) + opts.margin) - x;
    };
    if (u.h + 2 * opts.margin > width() * opts.ratioMax + 1) return { problems: ["가리킨 것들이 멀리 떨어져 한 화면에 담기지 않음"] };
    // 너무 납작하면 가까운 이웃부터 통째로 더한다
    while (u.h + 2 * opts.margin < width() * opts.ratioMin) {
      const above = parts.filter((p) => bottom(p.rect) <= u.y + 1).pop();
      const below = parts.find((p) => p.rect.y >= bottom(u) - 1);
      const gapA = above ? u.y - bottom(above.rect) : Infinity;
      const gapB = below ? below.rect.y - bottom(u) : Infinity;
      const order = (gapA <= gapB ? [above, below] : [below, above]).filter(Boolean);
      let grew = false;
      for (const next of order) {
        const keep = picked.slice();
        picked.push(next);
        const v = close();
        if (v.h + 2 * opts.margin <= width() * opts.ratioMax && Math.abs(v.h - u.h) < innerWidth * 0.9) {
          u = v;
          grew = true;
          break;
        }
        picked = keep;
      }
      if (!grew) break;
    }
    // 여백은 바로 옆 조각까지 거리의 절반을 넘지 않는다
    const up = parts.filter((p) => bottom(p.rect) <= u.y + 1 && !picked.includes(p)).map((p) => u.y - bottom(p.rect));
    const down = parts.filter((p) => p.rect.y >= bottom(u) - 1 && !picked.includes(p)).map((p) => p.rect.y - bottom(u));
    const mTop = Math.max(2, Math.min(opts.margin, ...up.map((g) => g / 2)));
    const mBot = Math.max(2, Math.min(opts.margin, ...down.map((g) => g / 2)));
    const x = Math.max(0, u.x - opts.margin);
    const y = Math.max(0, u.y - mTop);
    const clip = { x, y, w: Math.min(innerWidth, right(u) + opts.margin) - x, h: bottom(u) + mBot - y };

    const grow = grower(clip);
    // 한 화면에서 글자마다 키운 배율이 다르면 들쭉날쭉해 보인다 — 가장 덜 커지는 것에 맞춘다
    const same = Math.min(opts.growMax, ...found.filter((f) => f.text).map((f) => grow(f, opts.growMax).g));
    const rel = (r) => ({ x: round(r.x - clip.x), y: round(r.y - clip.y), w: round(r.w), h: round(r.h) });
    return {
      clip,
      marks: found.map((f) => {
        const g = f.text ? grow(f, same) : { base: f.rect, to: f.rect };
        return { ...rel(g.base), to: rel(g.to), r: f.radius, text: f.text, ...(f.text ? { pad: TEXT_PAD, bg: backOf(f.el) } : {}) };
      }),
    };
  };

  /** 화면을 덮는 고정 메뉴는 캡처에서 뺀다 */
  const settle = () => {
    for (const e of document.querySelectorAll("body *")) {
      const p = getComputedStyle(e).position;
      if (p === "fixed" || p === "sticky") e.style.setProperty(p === "fixed" ? "display" : "position", p === "fixed" ? "none" : "static", "important");
    }
  };
  /** 대본에 보여 줄 화면 차례 — 조각마다 든 글자 */
  const outline = (max) => {
    // 메뉴와 바닥글은 내용이 아니라 뺀다 — 가리킬 글자를 찾을 때도 뒤로 미루는 자리다
    const all = texts().filter((x) => !x.el.closest("nav, footer, body > header"));
    const out = [];
    let run = [];
    const flush = () => {
      if (run.length) out.push(run.join(" / "));
      run = [];
    };
    for (const p of atoms(innerWidth * 3)) {
      const t = [...new Set(all.filter((x) => p.el.contains(x.el)).map((x) => x.text))].filter((x) => /[\p{L}\p{N}]/u.test(x));
      if (!t.length) continue;
      const line = t.join(" | ").slice(0, 200);
      if (isCard(p.el)) {
        flush();
        out.push("[카드] " + line);
      } else if (line.length > 40) {
        flush();
        out.push(line);
      } else {
        // 통계 숫자나 눈금처럼 짧은 글자는 한 줄로 모은다 — 한 줄씩 적으면 카드가 나오기 전에 줄 수가 찬다
        if (run.join(" / ").length + line.length > 120) flush();
        run.push(line);
      }
      if (out.length >= max) break;
    }
    flush();
    return out.slice(0, max);
  };
  window.__cap = { frame, settle, outline };
})();
