// extension/content-script.js
// Injects a "Review on Anahess" button into Chess.com's finished-game
// pages. Anchored to the board's persistent icon row (Share/Add to
// Collection/Favorites/Flip Board) rather than Chess.com's own "Game
// Review" button, because that button only exists while Chess.com's own
// post-game modal is open — dismissing it removes "Game Review" from the
// page entirely. See docs/superpowers/specs/
// 2026-09-18-chesscom-review-extension-design.md for the verified DOM/URL
// findings this is built on.
//
// manifest.json matches all of chess.com, not just /game/live|daily/*,
// so the script (and its MutationObserver) is already present and
// watching from before a live game ends, in case DOM/URL changes at
// that moment turn out not to be a full page navigation. extractGameId()
// below is what actually gates the button to real finished-game pages.
//
// Verified live (2026-09-20): right when a live game ends, the tab's URL
// is just /game/{id} — no /live/ or /daily/ segment at all. That segment
// only shows up on a *different* route reached separately (e.g. clicking
// a row in Game History navigates fresh to /game/live/{id}?username=...).
// The original /game/(?:live|daily)/(\d+)/ regex required that segment,
// so it silently returned null right after finishing a game — matching
// the reported bug exactly. Made the segment optional so both forms
// resolve to the same game ID.

const ANAHESS_URL = 'https://anahess.vercel.app'

const BUTTON_ID = 'anahess-review-button'

function extractGameId(pathname) {
  const match = pathname.match(/\/game\/(?:(?:live|daily)\/)?(\d+)/)
  return match ? match[1] : null
}

function findIconRow() {
  // Chess.com's persistent icon row includes a "Flip Board" control,
  // confirmed present regardless of the post-game modal's open/dismissed
  // state (see spec). Its accessible name is stable even if Chess.com
  // restyles the row's classes.
  //
  // Chess.com actually has TWO elements with aria-label="Flip Board" on
  // this page: a cramped top-right board-controls cluster (Settings/Voice
  // Move/Focus/Theatre/Flip/Emoji — the one with the expanding Settings
  // gear that shoves its siblings around) and the roomy bottom icon row
  // (Share/Add to Collection/.../Flip Board) this was actually meant to
  // anchor to. A bare `[aria-label="Flip Board"]` query matches the first
  // one in DOM order — the wrong, cramped one — so this scopes the query
  // to the bottom row's container class instead.
  const flipBoardButton = document.querySelector('.game-icons-container-component [aria-label="Flip Board"]')
  return flipBoardButton ? flipBoardButton.parentElement : null
}

function handleButtonClick() {
  const gameId = extractGameId(window.location.pathname)
  if (!gameId) return

  chrome.storage.sync.get(['chesscomUsername'], (result) => {
    if (!result.chesscomUsername) {
      chrome.runtime.sendMessage('openOptions')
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
