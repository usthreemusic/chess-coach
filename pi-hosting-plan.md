# Plan: hosting Chess Coach on the Raspberry Pi 5

Status: proposal, nothing built. Decided on 20 December 2026: friends only, reached through Tailscale, on the Pi that already hosts another web app and starts from an SD card.

## What changes for a player

1. Open the site and type a chess.com username. No email, no password.
2. The device remembers that username until you press Switch player.
3. Opening the site on another device and typing the same username brings back the same training progress.
4. Logging in on one device affects only that device.

## What saves where

| Data | Today | On the Pi |
|---|---|---|
| Who is logged in | localStorage | A session cookie, one per browser |
| Training progress (Leitner boxes) | localStorage | SQLite on the Pi, with a local copy |
| Train filters, months window, coach focus | localStorage | SQLite on the Pi, with a local copy |
| Theme | localStorage | Stays on the device |
| Games and analyses | IndexedDB | Stays on the device at first, shared through the Pi in stage 4 |
| Bug reports | GitHub issue you press Create on | Sent in one tap, picture included |

Stockfish keeps running in each player's browser, so the Pi only serves files and small records.

## Parts

- **Tailscale Serve**: gives the app a private HTTPS address and passes requests to it. No separate web server is needed.
- **A small Python app** (FastAPI): serves `site/` and handles login, progress and bug reports. Python is already used in this repo.
- **SQLite**: one file, easy to back up.
- **systemd** starts the app at boot and restarts it after a crash.

Everything is on one address, so the cookie needs no cross-site setup.

## Login and cookies

- `POST /api/login {username}` checks the name's format and that the player exists on chess.com, then creates a session.
- The cookie holds a long random session ID, not the username: `HttpOnly; Secure; SameSite=Lax; Max-Age=1 year`. The server stores only a hash of it.
- Every login makes a new session row, so each device is separate. Switch player deletes only that device's session.
- The server takes the player from the session, never from the request, so one session cannot write to another player's progress.

**The main weakness:** with no password, any friend with access can type someone else's username and see or change their progress. That is acceptable for a small trusted group on Tailscale. If the site is ever opened to the public, add a 4-digit PIN first, with a limit on wrong guesses.

Cookies are shared between all ports of one address, so the cookie needs its own name (`chess_coach_session`) to stay clear of the other app on the Pi.

## Tables

- `players(username, created_at)`
- `sessions(token_hash, username, created_at, last_seen)`
- `progress(username, puzzle_key, box, due, updated_at, ...)`, the fields `train.js` already stores
- `settings(username, key, value, updated_at)`
- `bug_reports(id, username, report, picture, created_at, issue_number)`

## Saving progress from two devices

Each answer is saved locally at once, then sent. If the Pi cannot be reached, it waits and is retried. When two devices hold different results for the same puzzle, the latest answer wins. The first login on a device offers to upload the progress already there.

Progress saved at the current `github.io` address is tied to that address and cannot be read from the new one. Move it once with Export progress and Import progress on the Train page.

## Bug reports

The Pi receives the report and picture, then files the GitHub issue using a token kept only on the Pi, so the daily Claude run still has one list. Those issues would be created under your account, so the author no longer proves you wrote them. The app must label them `from-app`, and `BUG_FIXING.md` must change first so that labelled issues need your approval.

## Access through Tailscale

- Each friend installs Tailscale, signs in with their own account and accepts a share of the Pi.
- Nothing is open to the internet and the router is not changed.
- Access rules must limit friends to the chess port. Without them, sharing the Pi could also let friends reach the other web app and SSH.

## Living beside the existing app

- Before installing anything, list the ports in use, how the existing app starts, and free memory and disk.
- Chess Coach gets its own folder, system user, service and port (for example 8443 on Tailscale), so neither app can stop the other. The existing app's setup is not changed.

## Looking after the SD card

- Progress records are tiny, so normal use is light. Send answers in small batches, use SQLite's write-ahead log, and keep request logs in memory.
- SD cards fail without warning, so backups start with stage 3, when the first real data arrives, and go to another device.
- Moving to an SSD later means copying one database file. It is worth doing before stage 4, which stores much more data.

## Safety and upkeep

- The app runs as its own user with no admin rights and listens only on the Pi itself, behind Tailscale Serve.
- Limits on login attempts, request size and reports per day.
- A nightly SQLite backup copied off the Pi, kept for 14 days, with a restore tried once.
- Updates: the Pi pulls a commit only after its GitHub tests passed, and can go back to the previous one.

## Stages

1. **Serve the current site from the Pi.** Done when it works over HTTPS on your phone and on one friend's phone, the friend cannot reach anything else on the Pi, the existing app still works, and it all survives a reboot.
2. **Login and sessions.** Done when two devices can be logged in as different players, and switching on one leaves the other alone.
3. **Saved progress and nightly backups.** Done when a backup has been restored once, and a puzzle solved on the phone counts on the laptop, including one solved offline.
4. **One-tap bug reports, and shared analyses** so a second device does not analyse the same games again.
5. **Automatic updates,** then decide whether GitHub Pages stays as a login-free version.

## Needed before stage 1

1. The Pi's operating system version, and how to connect to it (its SSH name).
2. Whether Tailscale is already installed on the Pi.
3. Where nightly backups should go, for example the Mac or a cloud drive.
