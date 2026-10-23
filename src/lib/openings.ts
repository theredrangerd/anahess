// src/lib/openings.ts
// A small curated book of named openings, matched against the actual moves
// played (SAN, in order from the starting position) — the same "book move"
// idea coachingEngine.ts already uses for its BOOK_PLY_COUNT, just used
// here to name the opening rather than to skip coaching commentary on it.
// Not a full ECO database (that's thousands of entries) — this covers the
// openings and named variations players actually reach most often, which
// is enough to label the large majority of real games. A game that departs
// from book earlier than any entry here, or heads somewhere this list
// doesn't cover, just has no opening name — better than guessing wrong.

export interface OpeningInfo {
  name: string
  /** ECO code, when confidently known. Omitted rather than guessed. */
  eco?: string
}

interface OpeningEntry extends OpeningInfo {
  moves: string[]
}

// Ordered roughly by first move, deepest/most-specific variations listed
// after their parent line — order doesn't affect matching (identifyOpening
// always picks the longest matching prefix), it just keeps related lines
// grouped for readability.
const BOOK: OpeningEntry[] = [
  // --- 1.e4 ---
  { moves: ['e4'], name: "King's Pawn Opening" },
  { moves: ['e4', 'e5'], name: "King's Pawn Game", eco: 'C20' },
  { moves: ['e4', 'e5', 'f4'], name: "King's Gambit", eco: 'C30' },
  { moves: ['e4', 'e5', 'f4', 'exf4'], name: 'King’s Gambit Accepted', eco: 'C33' },
  { moves: ['e4', 'e5', 'f4', 'Bc5'], name: 'King’s Gambit Declined', eco: 'C30' },
  { moves: ['e4', 'e5', 'Nc3'], name: 'Vienna Game', eco: 'C25' },
  { moves: ['e4', 'e5', 'Bc4'], name: 'Bishop’s Opening', eco: 'C23' },
  { moves: ['e4', 'e5', 'd4'], name: 'Center Game', eco: 'C21' },
  { moves: ['e4', 'e5', 'd4', 'exd4', 'c3'], name: 'Danish Gambit', eco: 'C21' },
  { moves: ['e4', 'e5', 'Nf3'], name: "King's Knight Opening", eco: 'C40' },
  { moves: ['e4', 'e5', 'Nf3', 'Nf6'], name: 'Petrov’s Defense (Russian Game)', eco: 'C42' },
  { moves: ['e4', 'e5', 'Nf3', 'd6'], name: 'Philidor Defense', eco: 'C41' },
  { moves: ['e4', 'e5', 'Nf3', 'f5'], name: 'Latvian Gambit', eco: 'C40' },
  { moves: ['e4', 'e5', 'Nf3', 'd5'], name: 'Elephant Gambit', eco: 'C40' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6'], name: 'Open Game', eco: 'C44' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'], name: 'Scotch Game', eco: 'C45' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'], name: 'Three Knights Game', eco: 'C46' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'], name: 'Four Knights Game', eco: 'C47' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], name: 'Italian Game', eco: 'C50' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], name: 'Italian Game: Giuoco Piano', eco: 'C53' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4'], name: 'Italian Game: Evans Gambit', eco: 'C51' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7'], name: 'Italian Game: Hungarian Defense', eco: 'C50' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'], name: 'Italian Game: Two Knights Defense', eco: 'C55' },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5'],
    name: 'Italian Game: Two Knights Defense, Fried Liver Attack',
    eco: 'C57',
  },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], name: 'Ruy Lopez', eco: 'C60' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'], name: 'Ruy Lopez: Berlin Defense', eco: 'C65' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'f5'], name: 'Ruy Lopez: Schliemann Defense', eco: 'C63' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], name: 'Ruy Lopez: Morphy Defense', eco: 'C70' },
  { moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'], name: 'Ruy Lopez: Exchange Variation', eco: 'C68' },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7'],
    name: 'Ruy Lopez: Closed Variation',
    eco: 'C84',
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Nxe4'],
    name: 'Ruy Lopez: Open Variation',
    eco: 'C80',
  },
  { moves: ['e4', 'c5'], name: 'Sicilian Defense', eco: 'B20' },
  { moves: ['e4', 'c5', 'c3'], name: 'Sicilian Defense: Alapin Variation', eco: 'B22' },
  { moves: ['e4', 'c5', 'Nc3'], name: 'Sicilian Defense: Closed Variation', eco: 'B23' },
  { moves: ['e4', 'c5', 'd4', 'cxd4', 'c3'], name: 'Sicilian Defense: Smith-Morra Gambit', eco: 'B21' },
  { moves: ['e4', 'c5', 'Nf3'], name: 'Sicilian Defense', eco: 'B27' },
  { moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'g6'], name: 'Sicilian Defense: Accelerated Dragon', eco: 'B34' },
  {
    moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e5'],
    name: 'Sicilian Defense: Sveshnikov Variation',
    eco: 'B33',
  },
  {
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'],
    name: 'Sicilian Defense: Najdorf Variation',
    eco: 'B90',
  },
  {
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'],
    name: 'Sicilian Defense: Dragon Variation',
    eco: 'B70',
  },
  {
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'e6'],
    name: 'Sicilian Defense: Scheveningen Variation',
    eco: 'B80',
  },
  { moves: ['e4', 'e6'], name: 'French Defense', eco: 'C00' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'e5'], name: 'French Defense: Advance Variation', eco: 'C02' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'exd5', 'exd5'], name: 'French Defense: Exchange Variation', eco: 'C01' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'Nd2'], name: 'French Defense: Tarrasch Variation', eco: 'C03' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Bb4'], name: 'French Defense: Winawer Variation', eco: 'C15' },
  { moves: ['e4', 'e6', 'd4', 'd5', 'Nc3', 'Nf6'], name: 'French Defense: Classical Variation', eco: 'C11' },
  { moves: ['e4', 'c6'], name: 'Caro-Kann Defense', eco: 'B10' },
  { moves: ['e4', 'c6', 'd4', 'd5', 'e5'], name: 'Caro-Kann Defense: Advance Variation', eco: 'B12' },
  { moves: ['e4', 'c6', 'd4', 'd5', 'exd5', 'cxd5'], name: 'Caro-Kann Defense: Exchange Variation', eco: 'B13' },
  { moves: ['e4', 'c6', 'Nc3', 'd5', 'Nf3'], name: 'Caro-Kann Defense: Two Knights Attack', eco: 'B10' },
  {
    moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'],
    name: 'Caro-Kann Defense: Classical Variation',
    eco: 'B18',
  },
  { moves: ['e4', 'd5'], name: 'Scandinavian Defense', eco: 'B01' },
  { moves: ['e4', 'd5', 'exd5', 'Qxd5'], name: 'Scandinavian Defense', eco: 'B01' },
  { moves: ['e4', 'd5', 'exd5', 'Nf6'], name: 'Scandinavian Defense: Modern Variation', eco: 'B01' },
  { moves: ['e4', 'd6', 'd4', 'Nf6', 'Nc3', 'g6'], name: 'Pirc Defense', eco: 'B07' },
  { moves: ['e4', 'g6'], name: 'Modern Defense', eco: 'B06' },
  { moves: ['e4', 'Nf6'], name: "Alekhine's Defense", eco: 'B02' },
  { moves: ['e4', 'Nc6'], name: 'Nimzowitsch Defense', eco: 'B00' },

  // --- 1.d4 ---
  { moves: ['d4'], name: "Queen's Pawn Opening" },
  { moves: ['d4', 'd5'], name: "Queen's Pawn Game", eco: 'D00' },
  { moves: ['d4', 'd5', 'c4'], name: "Queen's Gambit", eco: 'D06' },
  { moves: ['d4', 'd5', 'c4', 'dxc4'], name: "Queen's Gambit Accepted", eco: 'D20' },
  { moves: ['d4', 'd5', 'c4', 'e6'], name: "Queen's Gambit Declined", eco: 'D30' },
  {
    moves: ['d4', 'd5', 'c4', 'e6', 'cxd5', 'exd5'],
    name: "Queen's Gambit Declined: Exchange Variation",
    eco: 'D35',
  },
  {
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'c5'],
    name: "Queen's Gambit Declined: Tarrasch Defense",
    eco: 'D32',
  },
  { moves: ['d4', 'd5', 'c4', 'Nc6'], name: 'Chigorin Defense', eco: 'D07' },
  { moves: ['d4', 'd5', 'c4', 'c6'], name: 'Slav Defense', eco: 'D10' },
  { moves: ['d4', 'd5', 'c4', 'c6', 'Nc3', 'Nf6', 'Nf3', 'e6'], name: 'Semi-Slav Defense', eco: 'D43' },
  { moves: ['d4', 'd5', 'Nc3', 'Nf6', 'Bg5'], name: 'Veresov Attack', eco: 'D01' },
  { moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'], name: 'London System', eco: 'D02' },
  { moves: ['d4', 'd5', 'Nf3', 'Nf6', 'e3'], name: 'Colle System', eco: 'D05' },
  { moves: ['d4', 'Nf6', 'Bf4'], name: 'London System', eco: 'A45' },
  { moves: ['d4', 'Nf6', 'Bg5'], name: 'Trompowsky Attack', eco: 'A45' },
  { moves: ['d4', 'Nf6', 'Nf3', 'e6', 'Bg5'], name: 'Torre Attack', eco: 'A46' },
  { moves: ['d4', 'Nf6', 'c4', 'd6'], name: 'Old Indian Defense', eco: 'A53' },
  { moves: ['d4', 'Nf6', 'c4', 'e6'], name: 'Indian Defense', eco: 'A50' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], name: 'Nimzo-Indian Defense', eco: 'E20' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6'], name: "Queen's Indian Defense", eco: 'E12' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'Bb4+'], name: 'Bogo-Indian Defense', eco: 'E11' },
  { moves: ['d4', 'Nf6', 'c4', 'e6', 'g3'], name: 'Catalan Opening', eco: 'E00' },
  { moves: ['d4', 'Nf6', 'c4', 'g6'], name: 'King’s Indian Defense', eco: 'E60' },
  {
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O'],
    name: 'King’s Indian Defense: Classical Variation',
    eco: 'E90',
  },
  {
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'f3'],
    name: 'King’s Indian Defense: Sämisch Variation',
    eco: 'E80',
  },
  {
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nf3', 'Bg7', 'g3'],
    name: 'King’s Indian Defense: Fianchetto Variation',
    eco: 'E67',
  },
  { moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5'], name: 'Grünfeld Defense', eco: 'D80' },
  { moves: ['d4', 'Nf6', 'c4', 'c5'], name: 'Benoni Defense', eco: 'A56' },
  { moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6'], name: 'Modern Benoni', eco: 'A60' },
  { moves: ['d4', 'Nf6', 'c4', 'c5', 'd5', 'b5'], name: 'Benko Gambit', eco: 'A57' },
  { moves: ['d4', 'f5'], name: 'Dutch Defense', eco: 'A80' },

  // --- Flank openings ---
  { moves: ['c4'], name: 'English Opening', eco: 'A10' },
  { moves: ['c4', 'e5'], name: 'English Opening: Reversed Sicilian', eco: 'A20' },
  { moves: ['c4', 'c5'], name: 'English Opening: Symmetrical Variation', eco: 'A30' },
  { moves: ['c4', 'Nf6'], name: 'English Opening', eco: 'A15' },
  { moves: ['Nf3'], name: 'Zukertort Opening', eco: 'A04' },
  { moves: ['Nf3', 'd5', 'c4'], name: 'Réti Opening', eco: 'A09' },
  { moves: ['f4'], name: "Bird's Opening", eco: 'A02' },
  { moves: ['b4'], name: 'Polish Opening (Sokolsky)', eco: 'A00' },
  { moves: ['g4'], name: "Grob's Attack", eco: 'A00' },
  { moves: ['e3'], name: "Van't Kruijs Opening", eco: 'A00' },
  { moves: ['b3'], name: 'Nimzo-Larsen Attack', eco: 'A01' },
]

/**
 * Longest book entry whose moves exactly prefix `moves` (SAN, in order from
 * the starting position) — the same "most specific match wins" approach a
 * real opening book uses, so e.g. a Najdorf still reports as "Sicilian
 * Defense: Najdorf Variation" rather than just "Sicilian Defense" once the
 * game has gone that deep, but a game that leaves book after 4 plies still
 * gets the shorter, more general name instead of no name at all.
 */
export function identifyOpening(moves: string[]): OpeningInfo | undefined {
  let best: OpeningEntry | undefined

  for (const entry of BOOK) {
    if (entry.moves.length > moves.length) continue
    if (best && entry.moves.length <= best.moves.length) continue
    if (entry.moves.every((san, i) => moves[i] === san)) {
      best = entry
    }
  }

  return best ? { name: best.name, eco: best.eco } : undefined
}

/**
 * Whether `moves` (SAN from the start) is still inside one of the named
 * lines above — a prefix of some entry, or the whole of one. Lets the
 * coaching treat moves of a recognized (even dubious) opening as book.
 */
export function isKnownOpeningLine(moves: string[]): boolean {
  if (moves.length === 0) return false
  return BOOK.some((entry) => moves.length <= entry.moves.length && moves.every((san, i) => entry.moves[i] === san))
}
