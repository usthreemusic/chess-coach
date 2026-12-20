// Bug reporter: a round button bottom-left on every page. It takes a picture of the page, lets the reader tap
// the thing that is wrong, and opens a filled-in GitHub issue. The issues are the list Claude works through
// (see BUG_FIXING.md). The words and the hit-testing are in core/bugreport.js (pure, tested).
import { currentUser } from "./core/data.js";
import { pickTarget, squareAt, placement, issueUrl } from "./core/bugreport.js";

const SVG = "http://www.w3.org/2000/svg";
const LIBRARY = new URL("../vendor/html2canvas.min.js", import.meta.url).href;
const PANELS = ".coach-chat, .coach-launcher";
const CONTROLS = "button, a, select, input, textarea, summary";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function bugIcon() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  for (const d of [
    "M8 7.5a4 4 0 0 1 8 0", // head
    "M7 10.5a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3V15a5 5 0 0 1-10 0z", // body
    "M12 11v9", "M9 4.5 7.5 3", "M15 4.5 16.5 3", // back, feelers
    "M7 11 3.5 9", "M7 14.5H3", "M7.5 17.5 4 20", "M17 11l3.5-2", "M17 14.5h4", "M16.5 17.5 20 20", // legs
  ]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

// ---- what is on the page ----
const pageWidth = () => document.documentElement.clientWidth; // without a desktop scrollbar
const words = (node) => (node.getAttribute("aria-label") || node.innerText || node.textContent || "").replace(/\s+/g, " ").trim().slice(0, 90);

function labelOf(node) {
  const control = node.closest(CONTROLS);
  if (control) {
    const kind = { A: "link", SELECT: "menu", INPUT: "box", TEXTAREA: "box", SUMMARY: "heading you can open" }[control.tagName] || "button";
    const chosen = control.tagName === "SELECT" && control.selectedOptions[0] ? ` (showing ${control.selectedOptions[0].text})` : "";
    const name = control.tagName === "SELECT" ? control.getAttribute("aria-label") || control.id : words(control) || control.id;
    return `${name || "unnamed"} ${kind}${chosen}`;
  }
  const tag = node.tagName.toLowerCase();
  if (tag === "svg" || tag === "img") return "icon or picture";
  if (tag === "canvas") {
    const title = node.closest("section, .chart-card")?.querySelector("h2, h3");
    return `chart${title ? `: ${words(title)}` : ""}`;
  }
  const text = words(node);
  if (!text) return `empty area${node.id ? ` (${node.id})` : ""}`;
  return node.children.length > 3 ? `area containing "${text}"` : `text "${text}"`;
}

function selectorOf(node) {
  const parts = [];
  for (let n = node; n && n !== document.body; n = n.parentElement) {
    if (n.id) { parts.unshift("#" + CSS.escape(n.id)); break; }
    const twins = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
    parts.unshift(n.tagName.toLowerCase() + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(n) + 1})` : ""));
  }
  return parts.join(" > ");
}

// The part of an element that is really visible: cut to the window and to any scrolling box around it.
function visibleRect(node, clips) {
  const clipOf = (n) => {
    if (!n || n === document.documentElement) return { x: 0, y: 0, r: pageWidth(), b: innerHeight };
    if (clips.has(n)) return clips.get(n);
    const style = getComputedStyle(n);
    let c = style.position === "fixed" ? clipOf(null) : clipOf(n.parentElement);
    if (n !== document.body && (style.overflowX !== "visible" || style.overflowY !== "visible")) c = cut(n.getBoundingClientRect(), c);
    clips.set(n, c);
    return c;
  };
  const cut = (b, c) => ({ x: Math.max(b.left, c.x), y: Math.max(b.top, c.y), r: Math.min(b.right, c.r), b: Math.min(b.bottom, c.b) });
  const v = cut(node.getBoundingClientRect(), clipOf(node.parentElement));
  return { x: v.x, y: v.y, w: v.r - v.x, h: v.b - v.y };
}

// Inside a closed <details>, so not on screen, although it can still have a size.
function foldedAway(node) {
  const fold = node.parentElement && node.parentElement.closest("details:not([open])");
  return Boolean(fold) && !node.closest("summary");
}

const piecesOn = (board) => [...board.querySelectorAll("piece")].filter((p) => p.cgKey && !p.classList.contains("ghost"));
const roleOf = (p) => ["pawn", "knight", "bishop", "rook", "queen", "king"].find((r) => p.classList.contains(r));
const colourOf = (p) => (p.classList.contains("white") ? "white" : "black");

/** Everything that can be tapped, measured now: the page may move on while the form is open. */
function readPage() {
  const clips = new Map();
  const items = [];
  const boards = [];
  for (const node of document.body.querySelectorAll("*")) {
    if (node.closest(".bug-launcher, .bug-dialog") || node.matches("script, style, option, br") || foldedAway(node)) continue;
    if (node.closest("svg") && node.tagName.toLowerCase() !== "svg") continue;
    if (node.closest(".cg-wrap") && node.tagName !== "CG-BOARD") continue; // boards are read square by square
    const rect = visibleRect(node, clips);
    if (rect.w < 2 || rect.h < 2 || getComputedStyle(node).visibility === "hidden") continue;
    const floating = Boolean(node.closest(PANELS));
    if (node.tagName !== "CG-BOARD") {
      items.push({ rect, floating, label: labelOf(node), selector: selectorOf(node.closest(CONTROLS) || node) });
      continue;
    }
    const full = node.getBoundingClientRect();
    const orientation = node.closest(".orientation-black") ? "black" : "white";
    const pieces = piecesOn(node).map((p) => ({ square: p.cgKey, colour: colourOf(p), role: roleOf(p) }));
    const at = new Map(pieces.map((p) => [p.square, p]));
    const w = full.width / 8, h = full.height / 8;
    for (let i = 0; i < 64; i++) {
      const x = full.left + (i % 8) * w, y = full.top + Math.floor(i / 8) * h;
      const square = squareAt({ x: full.left, y: full.top, w: full.width, h: full.height }, orientation, x + w / 2, y + h / 2);
      const piece = at.get(square);
      const left = Math.max(x, rect.x), topEdge = Math.max(y, rect.y);
      const cell = { x: left, y: topEdge, w: Math.min(x + w, rect.x + rect.w) - left, h: Math.min(y + h, rect.y + rect.h) - topEdge };
      if (cell.w < 2 || cell.h < 2) continue;
      items.push({ rect: cell, floating, label: piece ? `${piece.colour} ${piece.role} on ${square}` : `empty square ${square}`, selector: selectorOf(node) });
    }
    boards.push({ floating, text: `${placement(pieces)} (${orientation} at the bottom)` });
  }
  const puzzle = document.getElementById("puzzle");
  return {
    items,
    board: (boards.find((b) => !b.floating) || boards[0])?.text,
    puzzle: puzzle && !puzzle.hidden ? puzzle.dataset.puzzleId : undefined,
    page: location.pathname.split("/").pop() + location.search,
    theme: document.documentElement.dataset.theme,
    screen: `${pageWidth()} × ${innerHeight}, scrolled ${Math.round(scrollY)}`,
    width: pageWidth(),
    height: innerHeight,
  };
}

// ---- the picture ----
let library = null;
function loadLibrary() {
  if (!library) {
    library = new Promise((resolve, reject) => {
      const script = el("script");
      script.src = LIBRARY;
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => { library = null; script.remove(); reject(new Error("Could not load the screenshot code")); };
      document.head.append(script);
    });
  }
  return library;
}

// The themes draw board squares with a conic gradient, which the screenshot library cannot draw:
// give its copy of the page the same four squares as a small picture.
function paintBoards(copy) {
  // The library renames custom elements such as <cg-board> in its copy, hence the second name.
  for (const board of copy.querySelectorAll("cg-board, html2canvascustomelement")) {
    const image = copy.defaultView.getComputedStyle(board).backgroundImage;
    const colours = image.startsWith("conic-gradient") ? image.match(/rgba?\([^)]*\)/g) : null;
    if (!colours || colours.length < 2) continue;
    const size = Math.max(2, Math.round(board.getBoundingClientRect().width / 8));
    const tile = el("canvas");
    tile.width = tile.height = size * 2;
    const c = tile.getContext("2d");
    c.fillStyle = colours[1];
    c.fillRect(0, 0, size * 2, size * 2);
    c.fillStyle = colours[0];
    c.fillRect(size, 0, size, size);
    c.fillRect(0, size, size, size);
    board.style.backgroundImage = `url(${tile.toDataURL()})`;
  }
}

async function takePicture() {
  const x = scrollX, y = scrollY, width = pageWidth(), height = innerHeight;
  const html2canvas = await loadLibrary();
  const root = getComputedStyle(document.body).backgroundColor;
  return html2canvas(document.body, {
    x, y, width, height, scrollX: x, scrollY: y, windowWidth: width, windowHeight: height,
    scale: Math.min(2, window.devicePixelRatio || 1),
    backgroundColor: root === "rgba(0, 0, 0, 0)" ? "#ffffff" : root,
    logging: false,
    ignoreElements: (node) => node.classList.contains("bug-launcher") || node.classList.contains("bug-dialog") || foldedAway(node),
    onclone: (copy) => {
      paintBoards(copy);
      for (const s of copy.querySelectorAll("summary")) s.style.listStyle = "none"; // its triangle comes out as "1."
    },
  });
}

// If the picture cannot be made, outline what is on the page so there is still something to tap.
function sketch(page) {
  const canvas = el("canvas");
  canvas.width = page.width;
  canvas.height = page.height;
  const c = canvas.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, page.width, page.height);
  c.strokeStyle = "#999";
  c.fillStyle = "#222";
  c.font = "11px sans-serif";
  for (const { rect, label } of page.items) {
    c.strokeRect(rect.x, rect.y, rect.w, rect.h);
    if (rect.h < 60) c.fillText(label, rect.x + 3, rect.y + 13, Math.max(1, rect.w - 6));
  }
  return canvas;
}

// ---- the form ----
let dialog = null;

async function openReporter() {
  if (dialog) return;
  const page = readPage();
  const drawing = takePicture(); // starts before the form opens, so the page is copied as it was
  let target = null;
  let canvas = null;

  dialog = el("dialog", "bug-dialog");
  dialog.setAttribute("aria-labelledby", "bug-title");
  const head = el("header", "coach-head");
  const title = el("h2", "coach-title", "Report a bug");
  title.id = "bug-title";
  const close = el("button", "coach-minimise", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close without reporting");
  head.append(title, close);

  const form = el("form", "bug-form");
  const help = el("p", "bug-help", "Taking a picture of the page…");
  const shot = el("div", "bug-shot");
  const frame = el("div", "bug-frame");
  const mark = el("div", "bug-mark");
  mark.hidden = true;
  frame.append(mark);
  shot.append(frame);
  const chosen = el("p", "bug-chosen", "Selected: the whole page");
  chosen.setAttribute("role", "status");
  const label = el("label", "", "What is the issue?");
  label.htmlFor = "bug-text";
  const text = el("textarea", "bug-text");
  text.id = "bug-text";
  text.rows = 3;
  text.required = true;
  text.maxLength = 2000;
  const note = el("p", "bug-note", "Opens GitHub with the report filled in. Reports are public and include the game on screen, but not your username.");
  const submit = el("button", "coach-primary", "Submit");
  submit.type = "submit";
  form.append(help, shot, chosen, label, text, submit, note);
  dialog.append(head, form);
  document.body.append(dialog);

  dialog.addEventListener("close", () => { dialog.remove(); dialog = null; launcher.focus({ preventScroll: true }); });
  dialog.addEventListener("keydown", (ev) => ev.stopPropagation()); // Escape closes this form, not the coach behind it
  close.addEventListener("click", () => dialog.close());
  dialog.showModal();

  shot.addEventListener("click", (ev) => {
    if (!canvas) return;
    const box = canvas.getBoundingClientRect();
    const x = ((ev.clientX - box.left) / box.width) * page.width;
    const y = ((ev.clientY - box.top) / box.height) * page.height;
    target = pickTarget(page.items, x, y);
    mark.hidden = !target;
    chosen.textContent = `Selected: ${target ? target.label : "the whole page"}`;
    if (!target) return;
    const pct = (n, of) => `${(n / of) * 100}%`;
    Object.assign(mark.style, {
      left: pct(target.rect.x, page.width), top: pct(target.rect.y, page.height),
      width: pct(target.rect.w, page.width), height: pct(target.rect.h, page.height),
    });
  });

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!text.value.trim()) { text.value = ""; text.reportValidity(); return; }
    const url = issueUrl({
      ...page,
      text: text.value,
      target,
      user: currentUser(),
      browser: navigator.userAgent,
      version: new URL(import.meta.url).searchParams.get("v") || "local",
    });
    window.open(url, "_blank", "noopener");
    showSent(form, url, canvas, target, page);
  });

  const mine = dialog;
  try {
    canvas = await drawing;
    help.textContent = "Tap the thing that is wrong: text, a button, an icon or a chess piece.";
  } catch (err) {
    console.error(err);
    canvas = sketch(page);
    help.textContent = "The picture could not be made, so this is an outline. Tap the thing that is wrong.";
  }
  if (dialog !== mine) return; // closed while the picture was being made
  canvas.removeAttribute("style"); // the library fixes the size in pixels
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Picture of the page");
  frame.prepend(canvas);
}

// GitHub still needs the reader to press Create, and an address cannot carry the picture.
function showSent(form, url, canvas, target, page) {
  const steps = el("div", "bug-form");
  steps.append(el("p", "", "One more step: press Create on the GitHub page that just opened. The bug is on the list once you have."));
  const again = el("a", "bug-link", "Open the GitHub page again");
  again.href = url;
  again.target = "_blank";
  again.rel = "noopener";
  steps.append(again);
  if (canvas) {
    const marked = el("canvas");
    marked.width = canvas.width;
    marked.height = canvas.height;
    const c = marked.getContext("2d");
    c.drawImage(canvas, 0, 0);
    if (target) {
      const k = canvas.width / page.width;
      c.strokeStyle = "#e11d48";
      c.lineWidth = 3 * k;
      c.strokeRect(target.rect.x * k, target.rect.y * k, target.rect.w * k, target.rect.h * k);
    }
    const save = el("a", "bug-link", "Save the picture, to add to the issue if it helps (it may show your username)");
    save.download = "chess-coach-bug.png";
    save.href = marked.toDataURL("image/png");
    steps.append(save);
  }
  const done = el("button", "coach-primary", "Done");
  done.type = "button";
  done.addEventListener("click", () => dialog.close());
  steps.append(done);
  form.replaceWith(steps);
  done.focus();
}

const launcher = el("button", "coach-launcher bug-launcher");
launcher.type = "button";
launcher.title = "Report a bug";
launcher.setAttribute("aria-label", "Report a bug");
launcher.append(bugIcon());
launcher.addEventListener("click", openReporter);
document.body.append(launcher);
// The open coach covers the launcher on phones, so it has its own button, which sends this.
window.addEventListener("report-bug", openReporter);
