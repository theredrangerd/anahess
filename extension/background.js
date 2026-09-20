// extension/background.js
// Content scripts cannot call chrome.runtime.openOptionsPage() directly —
// that API requires a privileged extension context. This service worker
// relays the request from content-script.js.
chrome.runtime.onMessage.addListener((message) => {
  if (message === 'openOptions') chrome.runtime.openOptionsPage()
})
