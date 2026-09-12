// Loads the single-threaded engine build copied from
// node_modules/stockfish/src/stockfish-nnue-16-single.js into
// public/engine/stockfish.js (see Task 5, Step 1). The matching
// stockfish-nnue-16-single.wasm was copied alongside it under its
// original filename because the engine script hardcodes that filename
// as its default WASM lookup target when no URL hash override is
// supplied on this worker's own script URL.
//
// This worker is a thin passthrough — all protocol logic lives in
// stockfishEngine.ts. The imported classic script attaches its own
// `onmessage` handler to `self` and responds via `self.postMessage`
// using the raw UCI protocol (postMessage(uciCommand) in, UCI response
// lines out).
// Ambient decl only (not pulling in the full "webworker" lib, which
// conflicts with the "DOM" lib already used by the rest of the app).
declare function importScripts(...urls: string[]): void

importScripts('/engine/stockfish.js')
