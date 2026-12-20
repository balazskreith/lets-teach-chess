# AGENTS.md

Guidance for AI coding agents working on **Train Chess Online** (`lets-teach-chess`).

## Project overview

A Next.js (App Router) web app for chess training: play against Stockfish, browse/solve
puzzles from MongoDB, view famous games (PGN), and manage puzzles in an admin page.

Stack:
- Next.js 16 (`output: 'standalone'`, Turbopack in dev), React 19, TypeScript (strict)
- `chess.js` (game logic) + `react-chessboard` (UI)
- Stockfish WASM served from `public/stockfish/` (loaded via `<script>` in the browser)
- MongoDB (official `mongodb` driver), database `chessmongo`
- `next-intl` (client-side provider), locales: `en`, `pl`, `de`, `es`
- Tailwind CSS 4 (via PostCSS), though most components use inline `style={{...}}`
- `mediasoup-client` / CloudSFU services (WebRTC, currently not wired into pages)

## Commands

Requires Node.js >= 22 and Docker.

```bash
docker compose up -d   # start MongoDB (admin/admin123 @ localhost:27017) — required before dev server
npm install            # install deps (package-lock.json is the source of truth; yarn.lock is stale)
npm run dev            # dev server at http://localhost:3000
npm run build          # production build (also performs type checking)
npm run lint           # ESLint (next/core-web-vitals + next/typescript)
npx tsc --noEmit       # quick type check
```

There is **no test framework** configured. Validate changes with `npx tsc --noEmit`,
`npm run lint` and/or `npm run build`. If you add tests, introduce a runner explicitly
(and add an npm script) rather than ad-hoc scripts.

## Directory layout

```
src/
  app/
    page.tsx                 # Home: tabs "play" | "viewer" | "greatGames"
    puzzle-manager/page.tsx  # Admin puzzle manager
    api/puzzles/route.ts     # GET (filter/paginate) + POST (insert) puzzles, with input validation
    layout.tsx, globals.css
  components/
    play/                    # ChessGameBot (vs Stockfish), ChessLobby   <- USED
    viewer/                  # PuzzleBoard, PuzzleFilter                  <- USED
    greatGames/              # GameViewer                                 <- USED
    admin/                   # PuzzleManager, TagHandler                  <- USED
    common/                  # LanguageSwitcher, puzzleRepository.ts (Mongo queries, server-only)
    *.tsx (top level)        # LEGACY duplicates — not imported anywhere
  services/
    mongodb.ts               # connectToDatabase() — cached client, hardcoded URI
    controllerApi.ts, CloudSfuService.ts, MediasoupWebRtcService.ts  # WebRTC/controller (unused by pages)
  lib/db-init.ts             # creates collections (puzzles, famousgames) at startup
  instrumentation.ts         # ACTIVE Next instrumentation hook: DB init + theme cache warm-up
  i18n/                      # config.ts (locales, defaultLocale), request.ts
  locales/<lang>/common.json # translation messages
  providers/IntlProvider.tsx # client NextIntlClientProvider; locale stored in localStorage
  hooks/useLocale.ts         # read/set locale, dispatches 'localeChange' window event
  stores/, contexts/         # client/media state for WebRTC features
  utils/                     # pgnParser.ts, chessController.ts (helpers, not yet adopted)
  config/index.ts            # NEXT_PUBLIC_CONTROLLER_URL (default http://192.168.50.156:8080)
public/stockfish/            # stockfish.js / .wasm / .worker.js
```

Path alias: `@/*` -> `src/*`.

## Important gotchas

- **Duplicate components**: edit files in the subfolders (`play/`, `viewer/`, `greatGames/`,
  `admin/`, `common/`). The same-named files directly under `src/components/` are legacy and
  unused; do not modify them unless asked (and don't delete them without the user's consent).
- **Two `instrumentation.ts` files**: Next uses `src/instrumentation.ts` (since `src/` exists).
  The root `instrumentation.ts` is effectively dead code.
- **MongoDB connection is hardcoded** in `src/services/mongodb.ts`
  (`mongodb://admin:admin123@localhost:27017/`, db `chessmongo`); `MONGODB_URI`/`MONGODB_DB`
  are not read. MongoDB must be up before `npm run dev`, though init errors are only logged.
- **Cross-origin isolation headers** (`COEP: require-corp`, `COOP: same-origin`) are set for all
  routes in `next.config.ts` (needed for Stockfish WASM/SharedArrayBuffer). Any external
  resource (images, scripts, iframes) must be CORP/CORS-compatible or it will be blocked.
- **Stockfish** is loaded in the browser from `/stockfish/stockfish.js`; components that use it
  must be client components (`"use client"`) and must guard against loading the script twice.
- **i18n**: the server `request.ts` always uses `en`; real locale switching happens client-side in
  `IntlProvider`. When adding UI strings, add keys to **all four** `src/locales/*/common.json`
  files with the same structure.
- `puzzleRepository.ts` lives under `components/common/` but is server-side (Mongo); import it
  only from route handlers / server code, never from client components.
- Root-level `check_db.js`, `test_regex.js` and `Adding_basic_puzzles_handling.patch` are ad-hoc
  developer artifacts, not part of the app.
- The project is not necessarily a git repository; don't rely on git for reverting changes.

## Code conventions

- TypeScript, strict mode; `any` is allowed by lint config but prefer proper types.
- React function components, default exports for components; `"use client"` at the top of
  interactive components/hooks.
- Use `@/` imports for new code (existing code mixes relative and alias imports).
- Follow the surrounding file's style (indentation, quotes, inline styles vs Tailwind classes).
- Keep chess logic in `chess.js`; validate FEN/PGN server-side in API routes (see the validation
  helpers in `src/app/api/puzzles/route.ts`, return 400/413 on bad input).
- Comments in English; keep them sparse, matching existing code.

## Production / Docker

`Dockerfile` builds a standalone Next.js image (`node server.js`, port 3000). Because the Mongo
URI uses `localhost`, the containerized app cannot reach a Mongo container without code changes.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
