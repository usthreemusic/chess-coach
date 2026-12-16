# Chess Coach: session handoff (15 Nov 2026)

Read this first, then start on "Next task". Nothing in "Next task" has been started; the previous session only read `site/js/train.js` and `site/train.html`.

## What the app is

A personal chess.com game review coach, built from `chess-review-coach-plan.md`.

- Live: https://usthreemusic.github.io/chess-coach/
- Repo: GitHub `usthreemusic/chess-coach` (public), local at this folder. Branch `main`, clean and in sync with origin at commit `237cc27` when this was written (this file is untracked).
- Static site in `site/`, deployed to GitHub Pages by `.github/workflows/update.yml` ("Test and deploy") on every push to `main`. It runs `pytest`, `node tests/js/run.mjs`, then copies `site` (with `site/data` symlinked to `../data`) and deploys.

## How it works now (self-serve)

1. Visitor types a chess.com username (the owner's is `robbosloth`).
2. The browser fetches the last 12 months of games from `api.chess.com/pub`.
3. WebAssembly Stockfish (`site/vendor/stockfish/`, lite single-threaded, depth 12) analyses games in Web Workers, newest first, and stores results in IndexedDB `chess-coach`, keyed by username.
4. Games, Review, Train and Stats pages read from that store and refresh while analysis runs.
5. For `robbosloth`, 471 pre-analysed games (depth 14) in `data/analysis/` are loaded as a seed instead of being re-analysed (`data/seed.json`).

## Code map

| Area | Files |
|---|---|
| Shell: username gate, player chip, sync strip, `ready`, `onRefresh` | `site/js/app.js` |
| Pages | `site/js/games.js`, `review.js`, `train.js`, `stats.js` and matching `.html` |
| Core logic | `site/js/core/`: `config.js`, `normalise.js`, `analyse.js`, `chessutil.js`, `themes.js` (mistake tags), `puzzles.js`, `stats.js`, `themed.js`, `engine.js`, `chesscom.js`, `store.js`, `sync.js`, `data.js` |
| Styling | `site/css/style.css` (base), `site/css/themes.css` (pastel, win95, dos), `site/js/theme.js` (switcher, default `pastel`, fires `themechange`) |
| Vendored | chessground, chess.js, Chart.js 4.4.1, Stockfish, VT323 font, all in `site/vendor/` |
| Themed Lichess puzzle pool | `pipeline/lichess.py` builds `data/themed/{600..1800}.json` |
| Tests | `tests/js/run.mjs` (20 tests, fixtures in `tests/fixtures/`), `tests/test_lichess.py` |
| Developer sync test page | `site/_dev.html` (unlinked) |

Key rules:

- **Move labels:** eval drop of 50–99 cp is an inaccuracy, 100–199 a mistake, 200+ a blunder. Ignored when the position was already decided (±600 cp).
- **Mistake tags:** `missed_mate`, `missed_capture`, `missed_fork`, `hung_piece`, `back_rank`, `endgame`, `other`.
- **Phase:** opening means fullmove < 12; endgame means non-pawn material of 13 or less on both sides.
- **Puzzles from games:** each has `fen`, `best_uci`, `best_san`, `pv`, `alts` / `alts_san` (moves within 50 cp of best, also accepted), `played_san`, `class`, `tags`, `opening_family`, `colour`, `ply`, `game_id`, `end_time`.
- **Trainer:** Leitner boxes 1–5 (intervals 0, 1, 3, 7, 21 days) in localStorage per player (`chess-coach-puzzles:<user>`, `chess-coach-train-filters:<user>`). Queue is recency-weighted with a 30-day half-life. Filters: mode (games or themed), opening, colour, mistake type (`?tag=` in the URL), weakness (themed only).

## Working preferences

- Delegate well-scoped build chunks to cheaper agents (Sonnet) with full briefs, then review the result, verify in the browser and commit. This is saved in memory.
- The owner tests mostly on a phone, in the Pastel and DOS themes, and reports with screenshots.
- UI direction: 90s, "a little ugly and dorky". Pastel desktop is the default theme; Chess Coach 95 and CHESS.EXE are alternates; all use normal chess pieces with different board colours.
- Commit and push to `main` after verifying; the push deploys.

## Next task (requested, not started)

The owner's message, in their words:

> Chess coach app fixes
>
> Pastel theme mobile game, coordinate labels too faint to see and not lined up
> Training mode: should remove dots to show possible moves for a selected piece, allow hint (show best piece to move) and also allow player to reattempt if they make a mistake
> Lastly, show animation of best line and give explanation for why it's best if requested. When correct move is made, highlight the squares moved by piece in Green instead of red
>
> What is 1 due now, 5 unseen and 0 learned at the top of train page?
>
> Also can you filter mistakes in train mode to focus on early game mistakes?
>
> Some puzzles should allow you to make multiple move to help see why that move was best

Broken into items, with what the code looks like today:

1. **Pastel theme on a phone: board coordinate labels are too faint and misaligned.** Chessground coordinates are on (`coordinates: true`). No theme rule for `coords` was found in a quick grep of the CSS, so the labels use the vendored chessground defaults against the pastel board colours. Check Review as well as Train, at phone width.
2. **Remove the legal-move dots** on the Train board. `train.js` creates the board with `movable: { showDests: true }`.
3. **Hint button:** highlight the piece that should move (the origin square of `best_uci`, or of `solution[step]` in themed puzzles), without showing the destination. Decide whether a hinted solve still counts as solved for the Leitner box; the previous session had not decided.
4. **Retry after a wrong move.** Today `onMove` calls `finish(false)` on the first wrong move, which records a failure and reveals the answer. Wanted: say the move is wrong, put the piece back, and let the player try again, with "Show answer" still available. A sensible rule is that only the first attempt affects the Leitner box.
5. **Animate the best line on request.** Game puzzles have `pv` (SAN list); themed puzzles have `solution` (UCI list). Play it move by move on the board, with a replay control.
6. **Explain why the best move is best, on request.** There is no explanation data today. It can be built from what the app already knows: the mistake tags, whether the best move is a capture, check or mate, what the played move lost (eval before and after), and what the line wins. Review page logic and `site/js/core/themes.js` are the places to look.
7. **Correct move highlights in green, not red.** The last-move square colour comes from the chessground CSS and theme overrides; the red is presumably a theme rule in `themes.css` (not confirmed). Give solved moves a green highlight in every theme.
8. **Question to answer:** what "1 due now · 5 unseen · 0 learned" means. Answer: "due now" is puzzles attempted before whose review date has arrived; "unseen" is puzzles never attempted; "learned" is puzzles solved enough times in a row to reach box 4 or 5 (reviewed every 7 or 21 days). The counts cover the current filters. The line itself should probably be made self-explanatory, since the owner had to ask.
9. **Filter for early-game mistakes** in Train. Puzzles carry `ply` and the opening phase rule already exists (fullmove < 12). Add a phase filter (opening, middlegame, endgame) beside the existing filters; check whether puzzles store a phase or whether it must be derived from `ply` and the FEN.
10. **Multi-move puzzles from the owner's own games,** so that playing on shows why the move was best. Themed puzzles already do this (`onThemedMove` plays the opponent's reply from `solution`). For game puzzles, continue along `pv` when it is long enough and the follow-up is forcing; the opponent's replies come from `pv`. Check how long the stored `pv` is (depth 12 or 14 lines may be short) before promising a length.

## Still untested from the self-serve rebuild

- Username screen, player chip and progress strip at phone width, and in the DOS and Plain themes.
- A mistyped username, two tabs open at once, private browsing.
- Export and import of progress; the one-time migration of old progress keys.
- Stats tooltip near chart edges on a phone; mistake-type drill-down at phone width.

## Other open items (not requested to start)

- Pastel decoration: desktop icons, sparkles, hearts, as in the mockup.
- DOS function-key bar is clipped on phones.
- Option to analyse at depth 14 in the browser (more accurate, three to five times slower).
- Further sub-tagging of the "Other" mistake category.

## References

- Design mockups (five 90s options): https://claude.ai/artifact/GrHuuZDLjKpTHbzdnVa4yC
- Full transcript of the previous session: `/Users/nathanroberts/.claude/projects/-Users-nathanroberts-Library-Mobile-Documents-com-apple-CloudDocs-Claude-root-chess-coach-app/cd158e31-329a-4f18-b2cf-fd959ef5139e.jsonl`
- Local testing: serve the `site/` folder over HTTP (for example `python3 -m http.server` from inside `site/`) and open it in Chrome; the `data` symlink makes the seed and themed pools available.
