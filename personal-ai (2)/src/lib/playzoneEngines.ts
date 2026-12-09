import { Chess, type Move } from 'chess.js';
import type { GameDifficulty, GameMode, PlayZoneGameId } from '../types/persona';
import type { MCQQuestion, PlayZoneRiddleData, PlayZoneWordData } from './api';

// ============================================================================
// Game Catalog Metadata (All 10 Fully Playable Games)
// ============================================================================
export interface PlayZoneGameMeta {
  id: PlayZoneGameId;
  name: string;
  tagline: string;
  category: 'Strategy' | 'Brain & Logic' | 'AI Knowledge' | 'Quick Arcade';
  supportedModes: GameMode[];
  voiceLaunchPhrase: string;
  instructions: string[];
  supportsReplay: boolean;
}

export const PLAYZONE_CATALOG: PlayZoneGameMeta[] = [
  {
    id: 'tic-tac-toe',
    name: 'Tic Tac Toe',
    tagline: 'Outsmart NEXORA Minimax AI or play local 2-player.',
    category: 'Strategy',
    supportedModes: ['ai', 'practice', 'challenge', 'multiplayer'],
    voiceLaunchPhrase: '"Play Tic Tac Toe"',
    instructions: [
      'Align 3 of your marks (X) horizontally, vertically, or diagonally.',
      'Hard mode uses unbeatable Minimax; Medium blocks threats; Easy lets you practice.',
      'Ask NEXORA for a Hint anytime or tap Explain Mistake after a round.',
    ],
    supportsReplay: true,
  },
  {
    id: 'chess',
    name: 'Chess',
    tagline: 'Full-rules chess engine against NEXORA AI (Easy, Medium, Hard).',
    category: 'Strategy',
    supportedModes: ['ai', 'practice', 'challenge', 'multiplayer'],
    voiceLaunchPhrase: '"NEXORA, let\'s play chess"',
    instructions: [
      'Tap a White piece to highlight all legal destination squares and tap to move.',
      'All official FIDE rules apply (check, checkmate, castling, en passant, promotion).',
      'Use Hint to see the top tactical move or switch to Multiplayer for local 2-player.',
    ],
    supportsReplay: true,
  },
  {
    id: 'word-puzzle',
    name: 'Word Puzzle',
    tagline: 'Decode hidden words with progressive AI clues and hints.',
    category: 'Brain & Logic',
    supportedModes: ['ai', 'practice', 'challenge'],
    voiceLaunchPhrase: '"Play Word Puzzle"',
    instructions: [
      'Guess letters using the on-screen keyboard or your physical keyboard.',
      'You have 6 mistakes (4 in Challenge mode) before the round ends.',
      'Tap AI Hint for progressive clues or generate fresh AI words anytime.',
    ],
    supportsReplay: true,
  },
  {
    id: 'quiz-battle',
    name: 'AI Quiz Battle',
    tagline: 'Head-to-head knowledge battle with NEXORA AI.',
    category: 'AI Knowledge',
    supportedModes: ['ai', 'practice', 'challenge'],
    voiceLaunchPhrase: '"Start a quiz"',
    instructions: [
      'Pick any topic or generate a fresh AI quiz pack in English, Hindi, or Hinglish.',
      'Compete head-to-head against NEXORA AI across 5 timed questions.',
      'Say "Next question" or tap Next to advance after seeing the explanation.',
    ],
    supportsReplay: true,
  },
  {
    id: 'sudoku',
    name: 'Sudoku',
    tagline: 'Validated 9×9 logic puzzles with live conflict check & hints.',
    category: 'Brain & Logic',
    supportedModes: ['practice', 'challenge', 'ai'],
    voiceLaunchPhrase: '"Play Sudoku"',
    instructions: [
      'Fill every row, column, and 3×3 box with digits 1–9 without repeating.',
      'Tap an empty cell and choose a number below (or press 1–9 on your keyboard).',
      'Use AI Hint to reveal the exact legal value for your selected cell.',
    ],
    supportsReplay: true,
  },
  {
    id: 'memory-match',
    name: 'Memory Match',
    tagline: 'Match hidden Aurora glyphs solo, vs AI memory, or 2-player.',
    category: 'Brain & Logic',
    supportedModes: ['ai', 'practice', 'challenge', 'multiplayer'],
    voiceLaunchPhrase: '"Play Memory Match"',
    instructions: [
      'Flip two cards per turn to uncover matching pairs.',
      'In Play with AI mode, NEXORA remembers seen cards according to difficulty.',
      'Find more pairs than NEXORA (or clear the board fast in Practice) to win.',
    ],
    supportsReplay: true,
  },
  {
    id: 'riddle-challenge',
    name: 'Riddle Challenge',
    tagline: 'Crack AI-generated riddles with layered hints.',
    category: 'AI Knowledge',
    supportedModes: ['ai', 'practice', 'challenge'],
    voiceLaunchPhrase: '"Play Riddle Challenge"',
    instructions: [
      'Read or listen to NEXORA\'s riddle and type or speak your answer.',
      'Request up to 3 progressive hints if you get stuck.',
      'Build a streak across fresh Gemini-powered riddles.',
    ],
    supportsReplay: true,
  },
  {
    id: 'rock-paper-scissors',
    name: 'Rock Paper Scissors',
    tagline: 'Pattern-adaptive AI opponent — play by click or voice.',
    category: 'Quick Arcade',
    supportedModes: ['ai', 'challenge', 'multiplayer'],
    voiceLaunchPhrase: '"Play Rock Paper Scissors"',
    instructions: [
      'Choose Rock, Paper, or Scissors — or simply say your move aloud.',
      'Hard mode analyzes your move tendencies; first to 3 wins takes the match.',
      'Switch to Multiplayer for pass-and-play hidden picks.',
    ],
    supportsReplay: true,
  },
  {
    id: 'number-guessing',
    name: 'Number Guessing',
    tagline: 'Hunt down NEXORA\'s secret number using smart hot/cold feedback.',
    category: 'Quick Arcade',
    supportedModes: ['ai', 'practice', 'challenge'],
    voiceLaunchPhrase: '"Play Number Guessing"',
    instructions: [
      'NEXORA picks a secret integer based on difficulty (1–50, 1–100, or 1–500).',
      'After every guess you receive Higher/Lower + proximity temperature feedback.',
      'Ask for an AI Hint to narrow your optimal search range.',
    ],
    supportsReplay: true,
  },
  {
    id: 'twenty-questions',
    name: '20 Questions',
    tagline: 'Guess NEXORA\'s secret or let NEXORA guess what you\'re thinking.',
    category: 'AI Knowledge',
    supportedModes: ['ai', 'practice', 'challenge'],
    voiceLaunchPhrase: '"Play 20 Questions"',
    instructions: [
      'Choose either "Guess NEXORA\'s Secret" or "NEXORA Guesses Yours".',
      'Ask up to 20 Yes/No questions to identify the hidden person, place, or object.',
      'Powered by live NEXORA AI reasoning with natural conversation.',
    ],
    supportsReplay: true,
  },
];

// ============================================================================
// Web Audio Futuristic Sound Synthesizer (Zero external audio assets)
// ============================================================================
let sharedAudioCtx: AudioContext | null = null;

export function playGameSound(
  type: 'click' | 'move' | 'win' | 'loss' | 'hint' | 'error',
  enabled: boolean
): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    const ctx = sharedAudioCtx;
    const now = ctx.currentTime;

    const tone = (freq: number, start: number, dur: number, gainPeak: number, oscType: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = oscType;
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };

    if (type === 'click') tone(520, 0, 0.06, 0.045, 'triangle');
    else if (type === 'move') tone(640, 0, 0.09, 0.055, 'sine');
    else if (type === 'hint') {
      tone(587, 0, 0.1, 0.05, 'sine');
      tone(880, 0.09, 0.14, 0.05, 'sine');
    } else if (type === 'win') {
      tone(523.25, 0, 0.12, 0.06, 'triangle');
      tone(659.25, 0.11, 0.12, 0.06, 'triangle');
      tone(783.99, 0.22, 0.22, 0.07, 'triangle');
    } else if (type === 'loss') {
      tone(349.23, 0, 0.15, 0.06, 'sawtooth');
      tone(261.63, 0.14, 0.24, 0.05, 'sawtooth');
    } else if (type === 'error') {
      tone(220, 0, 0.12, 0.05, 'square');
    }
  } catch {
    // Ignore audio context autoplay restrictions silently
  }
}

// ============================================================================
// 1. Tic-Tac-Toe Engine (Exact Minimax)
// ============================================================================
export type TTTCell = 'X' | 'O' | null;
export const TTT_WIN_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function checkTTTWinner(board: TTTCell[]): { winner: 'X' | 'O' | 'draw' | null; line: number[] | null } {
  for (const line of TTT_WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'draw', line: null };
  }
  return { winner: null, line: null };
}

function minimaxTTT(board: TTTCell[], isMaximizing: boolean, aiMark: 'X' | 'O', humanMark: 'X' | 'O', depth: number): number {
  const { winner } = checkTTTWinner(board);
  if (winner === aiMark) return 10 - depth;
  if (winner === humanMark) return depth - 10;
  if (winner === 'draw') return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = aiMark;
        best = Math.max(best, minimaxTTT(board, false, aiMark, humanMark, depth + 1));
        board[i] = null;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = humanMark;
        best = Math.min(best, minimaxTTT(board, true, aiMark, humanMark, depth + 1));
        board[i] = null;
      }
    }
    return best;
  }
}

export function getBestTTTMove(
  board: TTTCell[],
  mark: 'X' | 'O',
  difficulty: GameDifficulty
): number {
  const available = board.map((c, i) => (c === null ? i : -1)).filter((i) => i !== -1);
  if (available.length === 0) return -1;

  const opp: 'X' | 'O' = mark === 'X' ? 'O' : 'X';

  if (difficulty === 'easy' && Math.random() < 0.65) {
    return available[Math.floor(Math.random() * available.length)];
  }
  if (difficulty === 'medium' && Math.random() < 0.35) {
    // Still take immediate winning move or block immediate loss
    for (const idx of available) {
      const copy = [...board];
      copy[idx] = mark;
      if (checkTTTWinner(copy).winner === mark) return idx;
    }
    for (const idx of available) {
      const copy = [...board];
      copy[idx] = opp;
      if (checkTTTWinner(copy).winner === opp) return idx;
    }
    return available[Math.floor(Math.random() * available.length)];
  }

  let bestScore = -Infinity;
  let bestMove = available[0];
  for (const idx of available) {
    const copy = [...board];
    copy[idx] = mark;
    const score = minimaxTTT(copy, false, mark, opp, 0);
    if (score > bestScore) {
      bestScore = score;
      bestMove = idx;
    }
  }
  return bestMove;
}

// ============================================================================
// 2. Chess AI Engine (100% Legal Moves via chess.js + Alpha-Beta Search)
// ============================================================================
const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5', 'c4', 'f4', 'c5', 'f5']);

function evaluateChessBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) {
    return 0;
  }

  const board = chess.board();
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      let val = PIECE_VALUES[piece.type] || 0;
      if (CENTER_SQUARES.has(piece.square)) val += 22;
      if (piece.type === 'p') {
        val += piece.color === 'w' ? (6 - r) * 8 : (r - 1) * 8;
      }
      score += piece.color === 'w' ? val : -val;
    }
  }
  return score;
}

function alphaBetaChess(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean
): number {
  if (depth === 0 || chess.isGameOver()) {
    return evaluateChessBoard(chess);
  }
  const moves = chess.moves({ verbose: true });
  // Order captures first for better alpha-beta pruning
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  if (maximizingWhite) {
    let maxEval = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const ev = alphaBetaChess(chess, depth - 1, alpha, beta, false);
      chess.undo();
      if (ev > maxEval) maxEval = ev;
      if (ev > alpha) alpha = ev;
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const m of moves) {
      chess.move(m);
      const ev = alphaBetaChess(chess, depth - 1, alpha, beta, true);
      chess.undo();
      if (ev < minEval) minEval = ev;
      if (ev < beta) beta = ev;
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

export function chooseChessAIMove(fen: string, difficulty: GameDifficulty): Move | null {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) return null;

  const maximizingWhite = chess.turn() === 'w';
  if (difficulty === 'easy') {
    // 55% random legal move, 45% shallow depth-1 pick
    if (Math.random() < 0.55) {
      return moves[Math.floor(Math.random() * moves.length)];
    }
  }

  const depth = difficulty === 'hard' ? 2 : 1;
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  let bestMove = moves[0];
  let bestScore = maximizingWhite ? -Infinity : Infinity;

  for (const m of moves) {
    chess.move(m);
    const jitter = difficulty === 'easy' ? (Math.random() - 0.5) * 40 : (Math.random() - 0.5) * 4;
    const score = alphaBetaChess(chess, depth, -Infinity, Infinity, !maximizingWhite) + jitter;
    chess.undo();

    if (maximizingWhite ? score > bestScore : score < bestScore) {
      bestScore = score;
      bestMove = m;
    }
  }

  return bestMove;
}

// ============================================================================
// 3. Seeded Sudoku Generator & Validator
// ============================================================================
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function isSudokuSafe(grid: number[][], row: number, col: number, num: number): boolean {
  for (let i = 0; i < 9; i++) {
    if (grid[row][i] === num || grid[i][col] === num) return false;
  }
  const br = Math.floor(row / 3) * 3;
  const bc = Math.floor(col / 3) * 3;
  for (let r = br; r < br + 3; r++) {
    for (let c = bc; c < bc + 3; c++) {
      if (grid[r][c] === num) return false;
    }
  }
  return true;
}

function solveSudokuGrid(grid: number[][], rng: () => number): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] === 0) {
        const nums = shuffleWithRng([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
        for (const num of nums) {
          if (isSudokuSafe(grid, r, c, num)) {
            grid[r][c] = num;
            if (solveSudokuGrid(grid, rng)) return true;
            grid[r][c] = 0;
          }
        }
        return false;
      }
    }
  }
  return true;
}

export function generateSudokuPuzzle(
  difficulty: GameDifficulty,
  seed: number
): { puzzle: number[][]; solution: number[][] } {
  const rng = mulberry32(seed);
  const solution = Array.from({ length: 9 }, () => Array(9).fill(0));
  solveSudokuGrid(solution, rng);

  const puzzle = solution.map((row) => [...row]);
  const blanks = difficulty === 'easy' ? 34 : difficulty === 'hard' ? 52 : 44;
  const positions = shuffleWithRng(
    Array.from({ length: 81 }, (_, idx) => idx),
    rng
  );

  for (let i = 0; i < blanks; i++) {
    const pos = positions[i];
    puzzle[Math.floor(pos / 9)][pos % 9] = 0;
  }

  return { puzzle, solution };
}

// ============================================================================
// 4. Memory Match Card Deck Generator
// ============================================================================
export const MEMORY_SYMBOLS = [
  { id: 'aurora', label: 'Aurora', glyph: '✦' },
  { id: 'orbit', label: 'Orbit', glyph: '◎' },
  { id: 'bolt', label: 'Pulse', glyph: '⚡' },
  { id: 'prism', label: 'Prism', glyph: '◆' },
  { id: 'star', label: 'Nova', glyph: '★' },
  { id: 'wave', label: 'Wave', glyph: '≈' },
  { id: 'moon', label: 'Lunar', glyph: '☾' },
  { id: 'sun', label: 'Solar', glyph: '☀' },
  { id: 'crown', label: 'Apex', glyph: '♛' },
  { id: 'shield', label: 'Aegis', glyph: '⛨' },
  { id: 'hex', label: 'Matrix', glyph: '⬡' },
  { id: 'infinity', label: 'Flux', glyph: '∞' },
];

export interface MemoryCard {
  uid: number;
  pairId: string;
  label: string;
  glyph: string;
  matched: boolean;
}

export function generateMemoryDeck(difficulty: GameDifficulty, seed: number): MemoryCard[] {
  const rng = mulberry32(seed);
  const pairsCount = difficulty === 'easy' ? 6 : difficulty === 'hard' ? 12 : 8;
  const chosen = MEMORY_SYMBOLS.slice(0, pairsCount);
  const doubled = [...chosen, ...chosen].map((s, idx) => ({
    uid: idx,
    pairId: s.id,
    label: s.label,
    glyph: s.glyph,
    matched: false,
  }));
  return shuffleWithRng(doubled, rng);
}

// ============================================================================
// 5. Pattern-Adaptive Rock Paper Scissors AI
// ============================================================================
export type RPSMove = 'rock' | 'paper' | 'scissors';

export function evaluateRPS(player: RPSMove, ai: RPSMove): 'win' | 'loss' | 'draw' {
  if (player === ai) return 'draw';
  if (
    (player === 'rock' && ai === 'scissors') ||
    (player === 'paper' && ai === 'rock') ||
    (player === 'scissors' && ai === 'paper')
  ) {
    return 'win';
  }
  return 'loss';
}

const COUNTER_MOVE: Record<RPSMove, RPSMove> = {
  rock: 'paper',
  paper: 'scissors',
  scissors: 'rock',
};

export function chooseRPSAIMove(history: RPSMove[], difficulty: GameDifficulty): RPSMove {
  const moves: RPSMove[] = ['rock', 'paper', 'scissors'];
  if (difficulty === 'easy' || history.length < 2) {
    return moves[Math.floor(Math.random() * 3)];
  }

  // Count player frequency & last repeat bias
  const counts: Record<RPSMove, number> = { rock: 0, paper: 0, scissors: 0 };
  for (const m of history.slice(-6)) counts[m]++;
  const predicted = (Object.keys(counts) as RPSMove[]).sort((a, b) => counts[b] - counts[a])[0];

  const adaptChance = difficulty === 'hard' ? 0.68 : 0.4;
  if (Math.random() < adaptChance) {
    return COUNTER_MOVE[predicted];
  }
  return moves[Math.floor(Math.random() * 3)];
}

// ============================================================================
// 6. Curated Instant Fallback Banks (Word Puzzle, Quiz Battle, Riddles, 20Q)
// ============================================================================
export const FALLBACK_WORDS: Record<GameDifficulty, PlayZoneWordData[]> = {
  easy: [
    {
      word: 'ORBIT',
      category: 'Space',
      clue: 'The curved path a planet takes around a star.',
      hints: ['Starts with the letter O', 'Satellites stay in this around Earth', '5 letters long'],
    },
    {
      word: 'SPARK',
      category: 'Energy',
      clue: 'A tiny glowing flash of light or electricity.',
      hints: ['Starts with S', 'Can ignite a fire or an idea', 'Ends with K'],
    },
    {
      word: 'CLOUD',
      category: 'Nature & Tech',
      clue: 'Floats in the sky and also hosts modern apps.',
      hints: ['Starts with C', 'Brings rain on Earth', 'Ends with D'],
    },
  ],
  medium: [
    {
      word: 'AURORA',
      category: 'Astronomy',
      clue: 'Glowing curtains of cyan and violet light in polar skies.',
      hints: ['Starts and ends with A', 'Also known as Northern Lights', 'Contains two R letters'],
    },
    {
      word: 'CIPHER',
      category: 'Security',
      clue: 'An algorithm used to encrypt secret messages.',
      hints: ['Starts with C', 'Essential in cryptography', '6 letters, ends with R'],
    },
    {
      word: 'NEURAL',
      category: 'Artificial Intelligence',
      clue: 'Relating to a brain-inspired network of nodes.',
      hints: ['Starts with N', 'Paired with the word "network"', '6 letters long'],
    },
  ],
  hard: [
    {
      word: 'QUANTUM',
      category: 'Physics',
      clue: 'The smallest discrete unit of physical energy.',
      hints: ['Starts with Q', 'Used in next-generation supercomputing', '7 letters long'],
    },
    {
      word: 'HORIZON',
      category: 'Astronomy',
      clue: 'The apparent line where the sky meets the Earth or a black hole boundary.',
      hints: ['Starts with H', 'Event ___ surrounds a black hole', 'Ends with N'],
    },
    {
      word: 'ECLIPSE',
      category: 'Space',
      clue: 'When one celestial body casts a shadow across another.',
      hints: ['Starts with E', 'Can be solar or lunar', '7 letters long'],
    },
  ],
};

export const FALLBACK_QUIZ_QUESTIONS: MCQQuestion[] = [
  {
    question: 'Which planet in our solar system has the most extensive ring system?',
    options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'],
    correctIndex: 1,
    explanation: 'Saturn is famous for its bright, wide icy ring system spanning hundreds of thousands of kilometers.',
  },
  {
    question: 'What does HTTP stand for in web technology?',
    options: [
      'HyperText Transfer Protocol',
      'High Transmission Text Path',
      'Hybrid Terminal Transfer Process',
      'Hyperlink Transport Protocol',
    ],
    correctIndex: 0,
    explanation: 'HTTP stands for HyperText Transfer Protocol, the foundation of data communication on the Web.',
  },
  {
    question: 'Which gas makes up roughly 78% of Earth\'s atmosphere?',
    options: ['Oxygen', 'Carbon Dioxide', 'Nitrogen', 'Argon'],
    correctIndex: 2,
    explanation: 'Earth\'s dry atmosphere is approximately 78% nitrogen and 21% oxygen.',
  },
  {
    question: 'Who is widely credited as the first computer programmer for her work on Babbage\'s Analytical Engine?',
    options: ['Grace Hopper', 'Ada Lovelace', 'Katherine Johnson', 'Margaret Hamilton'],
    correctIndex: 1,
    explanation: 'Ada Lovelace published the first algorithm intended to be processed by a machine in 1843.',
  },
  {
    question: 'What is the chemical symbol for Gold?',
    options: ['Gd', 'Ag', 'Au', 'Go'],
    correctIndex: 2,
    explanation: 'Au comes from the Latin word for gold, "aurum".',
  },
];

export const FALLBACK_RIDDLES: PlayZoneRiddleData[] = [
  {
    riddle: 'I speak without a mouth and hear without ears. I have nobody, but I come alive with wind. What am I?',
    answer: 'Echo',
    aliases: ['an echo', 'echoes'],
    hints: ['You often hear me in mountains or empty halls.', 'I repeat what you say.', '4 letters, starts with E.'],
    explanation: 'An echo is reflected sound that repeats your voice without having a physical body.',
  },
  {
    riddle: 'The more of me you take, the more you leave behind. What am I?',
    answer: 'Footsteps',
    aliases: ['footstep', 'steps', 'footprints'],
    hints: ['You make them whenever you walk.', 'They appear on sand or snow.', 'Starts with F.'],
    explanation: 'Every step you take forward leaves a footstep behind you.',
  },
  {
    riddle: 'I have cities, but no houses. I have mountains, but no trees. I have water, but no fish. What am I?',
    answer: 'Map',
    aliases: ['a map', 'atlas', 'globe'],
    hints: ['Travelers use me to find directions.', 'I can be folded or viewed on a phone.', '3 letters, starts with M.'],
    explanation: 'A map represents cities, mountains, and oceans symbolically without real houses, trees, or fish.',
  },
];

export const TWENTY_Q_SECRETS = [
  'Smartphone',
  'Telescope',
  'Bicycle',
  'Piano',
  'Lighthouse',
  'Compass',
  'Umbrella',
  'Astronaut',
  'Volcano',
  'Penguin',
  'Chessboard',
  'Submarine',
];
