# anahess — Project Context

## What it is
A personalized, lightweight web application built for one specific user (my girlfriend) to help her
analyze her chess games and accelerate her improvement as a player. She actively plays on Chess.com.

## Problem it solves
Chess.com's deeper analysis tools (game review, unlimited engine analysis, personalized insights) are
locked behind paid tiers (Diamond/Platinum). Additionally, exporting games manually (downloading PGNs,
uploading them elsewhere) is friction that discourages regular post-game review. This app removes both
the paywall and the manual-export friction.

## Core functionality
1. **Automatic game fetching** — Pull her completed games directly from the Chess.com public API
   (no login/auth needed on Chess.com's side since it's public data), keyed off her username.
2. **PGN parsing** — Parse move lists, metadata (opponent, result, time control, date, ECO/opening) out
   of the fetched games.
3. **Interactive board rendering** — Let her step through any game move-by-move on a visual chessboard.
4. **Client-side engine evaluation** — Run Stockfish in the browser (via WASM) to evaluate positions,
   flag blunders/mistakes/inaccuracies, and surface best-move suggestions — no server-side compute cost.
5. **Beginner-friendly coaching feedback** — Translate raw engine output (eval scores, best lines) into
   plain-language explanations suited to her current skill level, not just centipawn dumps.

## Target user
- Single named user (girlfriend), not a general audience — this is a personal tool, not a product.
- Skill level: beginner/improving player — feedback tone and depth should match that (avoid engine-speak,
  emphasize patterns/principles over raw eval numbers).
- Primary platform: Chess.com (all games live there).

## Constraints / non-goals
- No Chess.com premium subscription cost.
- No manual PGN upload workflow — fetching should be automatic/on-demand from just a username.
- Lightweight — avoid heavy backend infra; prefer client-side compute (Stockfish WASM) to keep hosting
  simple and cheap.
- Not meant to scale to multiple users or become a public product (at least not initially).

## Open questions (to resolve during brainstorming)
- Hosting/deployment approach (static site vs. small backend for caching/proxying Chess.com API).
- How much game history to fetch/store, and where (local storage, browser DB, lightweight backend DB).
- Depth/time budget for Stockfish analysis per position (full game auto-review vs. on-demand per move).
- Exact shape of "coaching feedback" — rule-based heuristics vs. LLM-generated commentary vs. hybrid.
- Auth/access — does it need any login, or is it just her opening a URL?
