// Static (non-bundled) classic Web Worker that boots the single-threaded
// Stockfish WASM build copied into public/engine/stockfish.js.
//
// This file deliberately lives in public/ rather than src/: routing it
// through Vite's module graph caused the worker to be inlined as a raw,
// untranspiled data: URL asset in production builds (SyntaxError at load
// time). As a plain .js static asset it is copied verbatim into dist/ and
// loaded by absolute URL, so dev and production behave identically.
//
// The imported classic script attaches its own `onmessage` handler to
// `self` and responds via `self.postMessage` using the raw UCI protocol
// (postMessage(uciCommand) in, UCI response lines out). All protocol logic
// lives in src/lib/stockfishEngine.ts.
//
// The matching stockfish-nnue-16-single.wasm sits alongside stockfish.js;
// stockfishEngine.ts points the engine at it by setting the hash on this
// worker's own script URL, which is the only override mechanism the engine
// build exposes.
importScripts('/engine/stockfish.js')
