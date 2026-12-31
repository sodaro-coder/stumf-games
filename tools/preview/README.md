# A hidden preview of the new KYS:GO, beside the live game

A copy of the game from this branch in one folder with a random name (`next-<8 hex>`), on the same site as the live
game, sharing nothing with it. Nothing here goes to the site by itself: it goes up only when the owner has said yes,
with the one command below. **None of this has run in a real browser yet** (see "Not verified").

## The day of the yes

Before (once, read-only):

1. Which folder is the site served from? `gh api repos/sodaro-coder/stumf-games/pages --jq .source` prints the branch
   and path. Path `/` = the top of the repository (the default below). Path `/docs` = add `--site-dir docs`.
2. A fresh clone of the site's branch, nothing else in it:
   `git clone --branch main --single-branch https://github.com/sodaro-coder/stumf-games /tmp/site-main`
3. In the tree this tool sits in: the branch to preview is checked out and `kysgo/` and `sdk/` have no uncommitted changes.

**The one command** (run from the top of this tree):

```
node tools/preview/make.mjs --out <work folder>/preview-out --place /tmp/site-main --push
```

It builds the folder, reads it back against every rule, compares it with what the clone already serves for keys and
personal details, copies it into the clone, makes ONE commit as the owner (the author of the branch's latest commit;
`--as "name <email>"` if that is not the owner's account) and pushes. It stops, changing nothing, if: the clone is not
on `main`, not clean, or behind the server; any file of the site names the folder (robots.txt and sitemaps are only
read, never written); the site has a service worker at its top; another preview folder is already there; or the
commit would touch a path outside the folder. Leave `--push` off to stop after the commit and look first
(`git -C /tmp/site-main show --stat HEAD`).

It prints the address (`https://<site>/next-xxxxxxxx/`) and **the check to run afterwards**:

```
node tools/preview/check.mjs --site https://stumf-games.org --built <work folder>/preview-out/next-xxxxxxxx --repo /tmp/site-main
```

The check waits until the site serves this build (up to 15 minutes), then reads it back: all code and settings and
every 25th picture / sound / model byte for byte as built (`--all` reads all 216 MB); no `sw.js`, `manifest.json` or
`.sql` in the folder; the served settings have no account server; robots.txt, the sitemap, the home page, the game list
and the live game's page do not name the folder; the live game still has its own settings and service worker and is
served byte for byte as in the clone. Exit code 0 and "all ok" = good. Then open the address on the console.

A newer build later: same command with `--name next-xxxxxxxx --update` (same address; the commit changes only files
inside the folder). Taking it down: `git rm -r next-xxxxxxxx`, commit, push (by the owner's word, like putting it up).

## What is different in the copy, and what stays apart

| | live game `/kysgo/` | preview `/next-xxxxxxxx/play/` |
|---|---|---|
| saves, settings, profile, auto quality | browser storage keys `cs:…`, `bd:…`, `kysgo_…` | the same names, every one under `kysgo-preview:` (at most 1.5 million characters, so it cannot fill the storage both share) |
| offline cache | service worker `/kysgo/sw.js`, cache `kysgo-v…` | no service worker, no cache, no app manifest (cannot be installed) |
| online rooms | app `stumf-games-v1`, rooms `stumf-counter-strife/…` | app `stumf-games-preview-v1`, rooms `kysgo-preview-<build>/…` (two different builds never meet either) |
| accounts and coins | the account server in `config.json` | none: `config.json` has no `backend` and no `topup`; the page's own rule (`connect-src 'self' wss:`) lets the browser make no https call to any other site |
| top-up, wallet | `sdk/topup.js`, `kysgo/wallet.js` | stand-ins with none of the real code (the wallet's functions refuse, top-up's do nothing); the top-up and download buttons are hidden |
| search engines | indexed | `noindex,nofollow`, no referrer, linked from nowhere |

A preview player **can**: play the story, bot matches, and online matches with other people on the same preview build;
earn coins and XP, open cases, equip, use the gunsmith, quests and pass, build maps; all of it kept in this browser
under the preview's own keys, starting from a new local profile (500 coins, story at mission 1).
A preview player **cannot**: sign in or make an account, see or change anything of their live account (coins, skins,
progress), use the market, friends, trades, gifts, clans, leaderboards, tournaments or community maps, top up, make or
open a wallet, or reach anything admin-only (admin is only ever set by a signed-in sync with the server).

On screen: an orange PREVIEW tag with the build id on the right edge (it takes no clicks), "(preview)" in the tab
title, and Show FPS starts on **Detail** (Settings > Graphics > Show FPS changes it; that setting needs no account).

## Game code touched

One line, `kysgo/game.js` in `start()`: `if (!smoke) {` became `if (!smoke && !cfg.preview) {` (plus a comment line),
so a preview adds no manifest link, registers no service worker and keeps no install prompt. Everything else is done
to the copies by the tool. `config.json`, `backend.js`, `wallet.js`, `sw.js` and the SQL are not edited.

## Checks

`tests/kysgo/preview.test.mjs` (part of `node tests/kysgo/run.mjs`): both builds against one stand-in browser storage
(disjoint keys, live values unchanged, and the other way round), room names with the same invite code, 31 server
actions that each refuse without a single request, the scan with planted keys and details, every rule against a
deliberately broken folder, and the placing and after-push steps in a throw-away repository and a local port.
`allow.json` lists four lines the scan would otherwise stop on (made-up street names in the story, a keyboard row).

## Not verified, and limits to know

- It has never run in a browser: the page's storage script, the stricter page rule (CSP), the tag's look, the hidden
  buttons and the menus with a local profile are checked as text and in node only.
- The repository is public: the folder name can be read there (and in its history, even after removal). "Hidden"
  means not linked and not indexed, not secret.
- An invite link copied in a preview match carries the preview's address.
- Storage, permissions (microphone) and the 216 MB of files are per site: the site grows by one more copy of the game
  (GitHub Pages asks sites to stay under 1 GB), though the repository grows little (identical files are stored once).
- If the site ever gets a service worker at its top level, it would also control the preview: the tool refuses then.
- A new local profile has only story mission 1 unlocked (the live game's "all missions" switch is admin-only). The
  game's own test hook, `?smoke&story=<n>` after the address, starts mission n directly; it is a test start and may
  differ from a normal one. Not tried on a console.
