/**
 * Signed centipawn loss for the side to move, relative to the position
 * before their move. evalCp is always White-perspective (see EvalResult),
 * so a White move loses value when the eval drops (loss = -swing) and a
 * Black move loses value when the eval rises in White's favor
 * (loss = swing). Shared by coachingEngine.ts (move tagging) and
 * accuracy.ts (accuracy scoring) — kept in its own module so accuracy.ts
 * doesn't need to import from coachingEngine.ts (which will import
 * accuracy.ts back, for the whole-game accuracy figure in its summary).
 */
export function centipawnLoss(prevEvalCp: number, currentEvalCp: number, whiteToMove: boolean): number {
  const swing = currentEvalCp - prevEvalCp
  return whiteToMove ? -swing : swing
}
