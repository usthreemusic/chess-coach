// Words and geometry for the bug reporter (js/bugreport.js draws the form). Pure: no DOM.

export const ISSUES_URL = "https://github.com/usthreemusic/chess-coach/issues/new";
const MAX_URL = 7500; // GitHub refuses addresses much longer than 8,000 characters

const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/**
 * The item under a point: the smallest one there, or the later of two the same size (the inner one).
 * Where a floating panel covers the page, only things in the panel count.
 */
export function pickTarget(items, x, y) {
  const hits = items.filter((i) => inside(i.rect, x, y));
  const top = hits.some((i) => i.floating) ? hits.filter((i) => i.floating) : hits;
  let best = null;
  for (const i of top) if (!best || i.rect.w * i.rect.h <= best.rect.w * best.rect.h) best = i;
  return best;
}

/** The square under a point on a board, e.g. "e4". */
export function squareAt(rect, orientation, x, y) {
  const clamp = (n) => Math.min(7, Math.max(0, Math.floor(n * 8)));
  const col = clamp((x - rect.x) / rect.w), row = clamp((y - rect.y) / rect.h);
  const white = orientation !== "black";
  return "abcdefgh"[white ? col : 7 - col] + (white ? 8 - row : row + 1);
}

const LETTERS = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };

/** FEN piece placement from [{ square, colour, role }], the pieces as drawn on screen. */
export function placement(pieces) {
  const at = new Map(pieces.map((p) => [p.square, p.colour === "white" ? LETTERS[p.role].toUpperCase() : LETTERS[p.role]]));
  const rows = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "", gap = 0;
    for (const file of "abcdefgh") {
      const piece = at.get(file + rank);
      if (!piece) { gap++; continue; }
      row += (gap || "") + piece;
      gap = 0;
    }
    rows.push(row + (gap || ""));
  }
  return rows.join("/");
}

const oneLine = (s, max) => {
  const t = String(s || "").replace(/\s+/g, " ").replace(/`/g, "'").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
};

/**
 * Title and Markdown body of a report.
 * r: { text, target: { label, selector } | null, page, theme, screen, browser, version, board, puzzle, user }
 * Reports are public, so the player's username is taken out of everything the app filled in.
 */
export function buildReport(r) {
  const scrub = (s) => (r.user ? String(s || "").replace(new RegExp(r.user.replace(/[^\w]/g, "\\$&"), "gi"), "[player]") : s);
  const code = (s, max = 300) => "`" + oneLine(scrub(s), max) + "`";
  const lines = [["Element", r.target ? code(r.target.label) : "the page as a whole"]];
  if (r.target) lines.push(["Selector", code(r.target.selector)]);
  lines.push(["Page", code(r.page)]);
  if (r.board) lines.push(["Board on screen", code(r.board)]);
  if (r.puzzle) lines.push(["Puzzle", code(r.puzzle)]);
  lines.push(["Theme", code(r.theme)], ["Screen", code(r.screen)], ["Version", code(r.version)], ["Browser", code(r.browser)]);
  return {
    title: "[App] " + oneLine(r.text, 70),
    body: `### What is wrong\n\n${r.text.trim()}\n\n### Where\n\n${lines.map(([k, v]) => `- **${k}:** ${v}`).join("\n")}\n`,
  };
}

/** GitHub's "new issue" page with the report filled in. Over-long descriptions are cut to fit. */
export function issueUrl(r) {
  let text = r.text;
  for (;;) {
    const { title, body } = buildReport({ ...r, text });
    const url = `${ISSUES_URL}?${new URLSearchParams({ labels: "bug", title, body })}`;
    if (url.length <= MAX_URL || text.length < 50) return url;
    text = Array.from(text).slice(0, Math.floor(Array.from(text).length * 0.8)).join("") + "…";
  }
}
