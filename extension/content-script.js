// extension/content-script.js
// Injects a "Review on Anahess" button into Chess.com's finished-game
// pages. Anchored to the board's persistent icon row (Share/Add to
// Collection/Favorites/Flip Board) rather than Chess.com's own "Game
// Review" button, because that button only exists while Chess.com's own
// post-game modal is open — dismissing it removes "Game Review" from the
// page entirely. See docs/superpowers/specs/
// 2026-09-18-chesscom-review-extension-design.md for the verified DOM/URL
// findings this is built on.

// TODO after Task 3's deploy: replace with the real printed Vercel URL.
const ANAHESS_URL = 'https://anahess.vercel.app'

const BUTTON_ID = 'anahess-review-button'

function extractGameId(pathname) {
  const match = pathname.match(/\/game\/(?:live|daily)\/(\d+)/)
  return match ? match[1] : null
}

function findIconRow() {
  // Chess.com's persistent icon row includes a "Flip Board" control,
  // confirmed present regardless of the post-game modal's open/dismissed
  // state (see spec). Its accessible name is stable even if Chess.com
  // restyles the row's classes.
  const flipBoardButton = document.querySelector('[aria-label="Flip Board"]')
  return flipBoardButton ? flipBoardButton.parentElement : null
}

function handleButtonClick() {
  const gameId = extractGameId(window.location.pathname)
  if (!gameId) return

  chrome.storage.sync.get(['chesscomUsername'], (result) => {
    if (!result.chesscomUsername) {
      chrome.runtime.openOptionsPage()
      return
    }
    const url = `${ANAHESS_URL}/?chesscomUser=${encodeURIComponent(result.chesscomUsername)}&gameId=${encodeURIComponent(gameId)}`
    window.open(url, '_blank')
  })
}

function injectButton() {
  if (document.getElementById(BUTTON_ID)) return // already injected
  if (!extractGameId(window.location.pathname)) return // not a game page we recognize

  const iconRow = findIconRow()
  if (!iconRow) return

  const button = document.createElement('button')
  button.id = BUTTON_ID
  button.className = 'anahess-review-button'
  button.type = 'button'
  button.textContent = 'Review on Anahess'
  button.addEventListener('click', handleButtonClick)
  iconRow.appendChild(button)
}

injectButton()

// Chess.com is a React SPA — its own re-renders can replace the icon row
// (and with it, our injected button) without a full page navigation.
// Re-attempt injection whenever the DOM changes; injectButton() itself is
// a no-op if the button's already present, so this is safe to call often.
const observer = new MutationObserver(() => injectButton())
observer.observe(document.body, { childList: true, subtree: true })
