// extension/options.js
// Persists the one-time Chess.com username setting that content-script.js
// reads on every button click — see
// docs/superpowers/specs/2026-09-18-chesscom-review-extension-design.md.
const usernameInput = document.getElementById('username')
const saveButton = document.getElementById('save')
const status = document.getElementById('status')

chrome.storage.sync.get(['chesscomUsername'], (result) => {
  if (result.chesscomUsername) {
    usernameInput.value = result.chesscomUsername
  }
})

saveButton.addEventListener('click', () => {
  const value = usernameInput.value.trim()
  if (!value) {
    status.textContent = 'Enter a username first.'
    status.style.color = '#a02020'
    return
  }
  chrome.storage.sync.set({ chesscomUsername: value }, () => {
    status.textContent = 'Saved.'
    status.style.color = '#2a7a2a'
  })
})
