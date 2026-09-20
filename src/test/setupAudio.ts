// src/test/setupAudio.ts
// jsdom doesn't implement HTMLMediaElement.play()/pause() — it throws
// "Not implemented" and logs noisily to the console. Sound playback is
// never under test itself (see moveSound.test.ts for the classification
// logic that is), so just stub them out.
if (typeof HTMLMediaElement !== 'undefined') {
  HTMLMediaElement.prototype.play = () => Promise.resolve()
  HTMLMediaElement.prototype.pause = () => {}
}
