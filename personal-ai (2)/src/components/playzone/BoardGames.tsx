import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Chess, type Square } from 'chess.js';
import { Lightbulb, RotateCcw, Sparkles, Undo2, Loader2 } from 'lucide-react';
import {
  checkTTTWinner,
  getBestTTTMove,
  chooseChessAIMove,
  generateSudokuPuzzle,
  isSudokuSafe,
  generateMemoryDeck,
  playGameSound,
  type TTTCell,
  type MemoryCard,
} from '../../lib/playzoneEngines';
import { callPlayZoneAI } from '../../lib/api';
import type {
  GameDifficulty,
  GameMode,
  GameOutcome,
  LanguageCode,
  PlayZoneVoiceSignal,
} from '../../types/persona';

export interface GameSessionProps {
  difficulty: GameDifficulty;
  mode: GameMode;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  language: LanguageCode;
  paused: boolean;
  seed: number;
  assistantName: string;
  voiceSignal: PlayZoneVoiceSignal | null;
  speakLine: (text: string) => void;
  onFinishGame: (result: { outcome: GameOutcome; score: string; replaySeed?: number }) => void;
}

// ============================================================================
// 1. TIC TAC TOE
// ============================================================================
export function TicTacToeGame({
  difficulty,
  mode,
  soundEnabled,
  language,
  paused,
  seed,
  assistantName,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [board, setBoard] = useState<TTTCell[]>(Array(9).fill(null));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [hintCell, setHintCell] = useState<number | null>(null);
  const [coachTip, setCoachTip] = useState<string>(
    mode === 'multiplayer'
      ? 'Local 2-Player mode: Player X moves first.'
      : `You are X. ${assistantName} plays O on ${difficulty} difficulty.`
  );
  const [loadingTip, setLoadingTip] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const lastSignalRef = useRef<string | null>(null);

  const { winner, line } = checkTTTWinner(board);

  // Reset when seed/difficulty/mode changes
  useEffect(() => {
    setBoard(Array(9).fill(null));
    setTurn('X');
    setHintCell(null);
    setRecorded(false);
    setCoachTip(
      mode === 'multiplayer'
        ? 'Local 2-Player mode: Player X moves first.'
        : `You are X. ${assistantName} plays O on ${difficulty} difficulty.`
    );
  }, [seed, difficulty, mode, assistantName]);

  // Record finished match once
  useEffect(() => {
    if (!winner || recorded) return;
    setRecorded(true);
    if (winner === 'X') {
      playGameSound('win', soundEnabled);
      const msg = mode === 'multiplayer' ? 'Player X wins the match!' : 'Brilliant play! You defeated NEXORA.';
      setCoachTip(msg);
      speakLine(msg);
      onFinishGame({ outcome: 'win', score: 'X Wins', replaySeed: seed });
    } else if (winner === 'O') {
      playGameSound(mode === 'multiplayer' ? 'win' : 'loss', soundEnabled);
      const msg =
        mode === 'multiplayer'
          ? 'Player O wins the match!'
          : `${assistantName} wins this round! Tap "Explain Mistake" to see how to counter.`;
      setCoachTip(msg);
      speakLine(msg);
      onFinishGame({ outcome: mode === 'multiplayer' ? 'win' : 'loss', score: 'O Wins', replaySeed: seed });
    } else {
      playGameSound('click', soundEnabled);
      const msg = 'It is a draw! Perfectly balanced.';
      setCoachTip(msg);
      speakLine(msg);
      onFinishGame({ outcome: 'draw', score: 'Draw', replaySeed: seed });
    }
  }, [winner, recorded, mode, assistantName, soundEnabled, speakLine, onFinishGame, seed]);

  // AI turn trigger
  useEffect(() => {
    if (paused || winner || mode === 'multiplayer' || turn !== 'O') return;
    const timer = window.setTimeout(() => {
      const effDiff: GameDifficulty = mode === 'challenge' ? 'hard' : mode === 'practice' ? 'easy' : difficulty;
      const move = getBestTTTMove(board, 'O', effDiff);
      if (move >= 0) {
        setBoard((prev) => {
          if (prev[move] !== null) return prev;
          const next = [...prev];
          next[move] = 'O';
          return next;
        });
        playGameSound('move', soundEnabled);
        setTurn('X');
        setHintCell(null);
      }
    }, 360);
    return () => window.clearTimeout(timer);
  }, [turn, board, winner, paused, mode, difficulty, soundEnabled]);

  const handleCellClick = useCallback(
    (idx: number) => {
      if (paused || winner || board[idx] !== null) return;
      if (mode !== 'multiplayer' && turn !== 'X') return;
      const next = [...board];
      next[idx] = turn;
      setBoard(next);
      playGameSound('move', soundEnabled);
      setHintCell(null);
      setTurn(turn === 'X' ? 'O' : 'X');
    },
    [paused, winner, board, mode, turn, soundEnabled]
  );

  const handleHint = useCallback(() => {
    if (winner || paused) return;
    const best = getBestTTTMove(board, turn, 'hard');
    if (best >= 0) {
      setHintCell(best);
      playGameSound('hint', soundEnabled);
      const row = Math.floor(best / 3) + 1;
      const col = (best % 3) + 1;
      const msg = `Recommended square: Row ${row}, Column ${col}.`;
      setCoachTip(msg);
      speakLine(msg);
    }
  }, [board, turn, winner, paused, soundEnabled, speakLine]);

  // Voice signal support (hint / spoken square)
  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'hint') {
      handleHint();
    } else if (voiceSignal.command === 'move' && voiceSignal.payload) {
      const p = voiceSignal.payload.toLowerCase();
      const map: Record<string, number> = {
        'top left': 0,
        'top center': 1,
        'top right': 2,
        'middle left': 3,
        center: 4,
        middle: 4,
        'middle right': 5,
        'bottom left': 6,
        'bottom center': 7,
        'bottom right': 8,
      };
      for (const [k, idx] of Object.entries(map)) {
        if (p.includes(k)) {
          handleCellClick(idx);
          break;
        }
      }
    }
  }, [voiceSignal, handleHint, handleCellClick]);

  const explainMistake = async () => {
    setLoadingTip(true);
    try {
      const summary = `Board cells 0-8: ${board.map((c, i) => `${i}:${c || '-'}`).join(', ')}. Result: ${winner || 'in progress'}.`;
      const res = await callPlayZoneAI<{ tip: string }>({
        action: 'coach_hint',
        game: 'Tic Tac Toe',
        difficulty,
        language,
        stateSummary: summary,
      });
      setCoachTip(res.data.tip);
      speakLine(res.data.tip);
    } catch {
      setCoachTip('Control the center square (5) early and watch for two-way forks on opposite corners.');
    } finally {
      setLoadingTip(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 flex flex-col items-center">
        <div className="grid grid-cols-3 gap-3 w-full max-w-[340px]">
          {board.map((cell, idx) => {
            const isWinCell = line?.includes(idx);
            const isHint = hintCell === idx && cell === null;
            return (
              <button
                key={idx}
                type="button"
                disabled={Boolean(cell) || Boolean(winner) || paused}
                onClick={() => handleCellClick(idx)}
                className={`aspect-square rounded-2xl border text-4xl font-display font-bold flex items-center justify-center transition-all cursor-pointer disabled:cursor-default ${
                  isWinCell
                    ? 'border-[#00D68F] bg-[#00D68F]/15 text-[#00D68F] shadow-[0_0_24px_rgba(0,214,143,0.3)]'
                    : isHint
                      ? 'border-[#38D9FF] bg-[#38D9FF]/15 shadow-[0_0_20px_rgba(56,217,255,0.35)] animate-pulse'
                      : 'border-[#263851] bg-[#101A2B] hover:border-[#38D9FF]/60'
                } ${cell === 'X' ? 'text-[#38D9FF]' : cell === 'O' ? 'text-[#A78BFA]' : ''}`}
              >
                {cell}
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-5 nx-card p-5 space-y-4">
        <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
          <span>Turn: <strong className="text-[#F4F7FF]">{winner ? 'Finished' : `Player ${turn}`}</strong></span>
          <span className="capitalize text-[#38D9FF]">{mode} · {difficulty}</span>
        </div>

        <div className="rounded-xl border border-[#263851] bg-[#090E1C]/80 p-4 text-xs sm:text-sm text-[#F4F7FF] leading-relaxed">
          {coachTip}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(winner) || paused}
            onClick={handleHint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            AI Hint
          </button>
          <button
            type="button"
            disabled={loadingTip}
            onClick={() => void explainMistake()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-violet text-xs disabled:opacity-40 cursor-pointer"
          >
            {loadingTip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Explain Strategy
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. CHESS (100% Legal Rules via chess.js + Alpha-Beta AI)
// ============================================================================
const UNICODE_PIECES: Record<string, string> = {
  wp: '♙',
  wn: '♘',
  wb: '♗',
  wr: '♖',
  wq: '♕',
  wk: '♔',
  bp: '♟',
  bn: '♞',
  bb: '♝',
  br: '♜',
  bq: '♛',
  bk: '♚',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export function ChessGame({
  difficulty,
  mode,
  soundEnabled,
  language,
  paused,
  seed,
  assistantName,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [fen, setFen] = useState(() => new Chess().fen());
  const [historySan, setHistorySan] = useState<string[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [coachText, setCoachText] = useState(
    `You play White. ${assistantName} plays Black (${difficulty}). Tap any White piece to see legal moves.`
  );
  const [aiThinking, setAiThinking] = useState(false);
  const [loadingCoach, setLoadingCoach] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const lastSignalRef = useRef<string | null>(null);

  const chess = new Chess(fen);
  const board = chess.board();
  const isOver = chess.isGameOver();
  const inCheck = chess.inCheck();

  const legalTargets = new Set<string>(
    selectedSquare
      ? chess.moves({ square: selectedSquare, verbose: true }).map((m) => m.to)
      : []
  );

  // Reset on new seed/mode/difficulty
  useEffect(() => {
    setFen(new Chess().fen());
    setHistorySan([]);
    setSelectedSquare(null);
    setHintMove(null);
    setLastMove(null);
    setAiThinking(false);
    setRecorded(false);
    setCoachText(
      mode === 'multiplayer'
        ? 'Local 2-Player Chess: White moves first.'
        : `You play White. ${assistantName} plays Black (${difficulty}). Tap any White piece to move.`
    );
  }, [seed, mode, difficulty, assistantName]);

  // Check game completion
  useEffect(() => {
    if (!isOver || recorded) return;
    setRecorded(true);
    const c = new Chess(fen);
    if (c.isCheckmate()) {
      const whiteWon = c.turn() === 'b';
      if (whiteWon) {
        playGameSound('win', soundEnabled);
        const msg = 'Checkmate! White wins the chess match!';
        setCoachText(msg);
        speakLine(msg);
        onFinishGame({ outcome: 'win', score: `Checkmate (${historySan.length} ply)`, replaySeed: seed });
      } else {
        playGameSound(mode === 'multiplayer' ? 'win' : 'loss', soundEnabled);
        const msg =
          mode === 'multiplayer'
            ? 'Checkmate! Black wins!'
            : `Checkmate! ${assistantName} wins. Tap Coach Analysis to review the position.`;
        setCoachText(msg);
        speakLine(msg);
        onFinishGame({
          outcome: mode === 'multiplayer' ? 'win' : 'loss',
          score: `Checkmate (${historySan.length} ply)`,
          replaySeed: seed,
        });
      }
    } else {
      playGameSound('click', soundEnabled);
      const msg = 'Game drawn (stalemate or insufficient material).';
      setCoachText(msg);
      speakLine(msg);
      onFinishGame({ outcome: 'draw', score: `Draw (${historySan.length} ply)`, replaySeed: seed });
    }
  }, [isOver, recorded, fen, historySan.length, mode, assistantName, soundEnabled, speakLine, onFinishGame, seed]);

  // AI Black move
  useEffect(() => {
    const c = new Chess(fen);
    if (paused || c.isGameOver() || mode === 'multiplayer' || c.turn() !== 'b') return;
    setAiThinking(true);
    const timer = window.setTimeout(() => {
      const effDiff: GameDifficulty = mode === 'challenge' ? 'hard' : mode === 'practice' ? 'easy' : difficulty;
      const move = chooseChessAIMove(fen, effDiff);
      if (move) {
        const nextChess = new Chess(fen);
        const executed = nextChess.move(move);
        if (executed) {
          setFen(nextChess.fen());
          setHistorySan((prev) => [...prev, executed.san]);
          setLastMove({ from: executed.from, to: executed.to });
          setHintMove(null);
          playGameSound('move', soundEnabled);
          setCoachText(
            nextChess.inCheck()
              ? `${assistantName} played ${executed.san} — Check!`
              : `${assistantName} played ${executed.san}. Your turn.`
          );
        }
      }
      setAiThinking(false);
    }, 420);
    return () => {
      window.clearTimeout(timer);
      setAiThinking(false);
    };
  }, [fen, paused, mode, difficulty, assistantName, soundEnabled]);

  const handleSquareClick = (sq: Square) => {
    if (paused || isOver || aiThinking) return;
    if (mode !== 'multiplayer' && chess.turn() !== 'w') return;

    // Attempt move if target square is legal
    if (selectedSquare && legalTargets.has(sq)) {
      const nextChess = new Chess(fen);
      const executed = nextChess.move({ from: selectedSquare, to: sq, promotion: 'q' });
      if (executed) {
        setFen(nextChess.fen());
        setHistorySan((prev) => [...prev, executed.san]);
        setLastMove({ from: executed.from, to: executed.to });
        setSelectedSquare(null);
        setHintMove(null);
        playGameSound('move', soundEnabled);
        setCoachText(`You played ${executed.san}.`);
        return;
      }
    }

    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      setSelectedSquare(sq);
      playGameSound('click', soundEnabled);
    } else {
      setSelectedSquare(null);
    }
  };

  const handleHint = useCallback(() => {
    if (paused || isOver || aiThinking) return;
    const best = chooseChessAIMove(fen, 'hard');
    if (best) {
      setHintMove({ from: best.from, to: best.to });
      playGameSound('hint', soundEnabled);
      const msg = `Suggested move: ${best.san} (${best.from} to ${best.to}).`;
      setCoachText(msg);
      speakLine(msg);
    }
  }, [fen, paused, isOver, aiThinking, soundEnabled, speakLine]);

  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'hint') {
      handleHint();
    }
  }, [voiceSignal, handleHint]);

  const handleUndo = () => {
    if (historySan.length === 0 || aiThinking) return;
    const replay = new Chess();
    const cut = mode === 'multiplayer' ? 1 : Math.min(2, historySan.length);
    const keep = historySan.slice(0, historySan.length - cut);
    for (const san of keep) replay.move(san);
    setFen(replay.fen());
    setHistorySan(keep);
    setSelectedSquare(null);
    setLastMove(null);
    setHintMove(null);
    setRecorded(false);
    setCoachText('Move undone.');
  };

  const askCoachAnalysis = async () => {
    setLoadingCoach(true);
    try {
      const res = await callPlayZoneAI<{ tip: string }>({
        action: 'coach_hint',
        game: 'Chess',
        difficulty,
        language,
        stateSummary: `FEN: ${fen}. Recent moves: ${historySan.slice(-8).join(' ')}. Turn: ${chess.turn() === 'w' ? 'White' : 'Black'}. In check: ${inCheck}.`,
      });
      setCoachText(res.data.tip);
      speakLine(res.data.tip);
    } catch {
      setCoachText('Focus on developing knights and bishops toward the center and keeping your king safe.');
    } finally {
      setLoadingCoach(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* 8x8 Midnight Aurora Chessboard */}
      <div className="lg:col-span-7 flex flex-col items-center">
        <div className="w-full max-w-[460px] aspect-square rounded-2xl overflow-hidden border-2 border-[#263851] shadow-[0_0_40px_rgba(56,217,255,0.14)] grid grid-cols-8 grid-rows-8">
          {RANKS.map((rank, rIdx) =>
            FILES.map((file, cIdx) => {
              const sq = `${file}${rank}` as Square;
              const piece = board[rIdx][cIdx];
              const isDarkSq = (rIdx + cIdx) % 2 === 1;
              const isSelected = selectedSquare === sq;
              const isLegal = legalTargets.has(sq);
              const isLast = lastMove?.from === sq || lastMove?.to === sq;
              const isHint = hintMove?.from === sq || hintMove?.to === sq;
              const isCheckedKing = inCheck && piece?.type === 'k' && piece.color === chess.turn();

              return (
                <button
                  key={sq}
                  type="button"
                  onClick={() => handleSquareClick(sq)}
                  aria-label={`Square ${sq}`}
                  className={`relative flex items-center justify-center select-none transition-colors cursor-pointer ${
                    isCheckedKing
                      ? 'bg-[#FF5C70]/55'
                      : isSelected
                        ? 'bg-[#38D9FF]/45'
                        : isHint
                          ? 'bg-[#A78BFA]/45'
                          : isLast
                            ? 'bg-[#38D9FF]/22'
                            : isDarkSq
                              ? 'bg-[#101A2B]'
                              : 'bg-[#1D324D]'
                  }`}
                >
                  {piece && (
                    <span
                      className={`text-2xl sm:text-3xl leading-none ${
                        piece.color === 'w'
                          ? 'text-[#F4F7FF] drop-shadow-[0_1px_4px_rgba(56,217,255,0.55)]'
                          : 'text-[#A78BFA] drop-shadow-[0_1px_4px_rgba(9,14,28,0.95)]'
                      }`}
                    >
                      {UNICODE_PIECES[`${piece.color}${piece.type}`]}
                    </span>
                  )}
                  {isLegal && !piece && (
                    <span className="w-2.5 h-2.5 rounded-full bg-[#38D9FF]/80 shadow-[0_0_8px_#38D9FF]" />
                  )}
                  {isLegal && piece && (
                    <span className="absolute inset-1 rounded-full border-2 border-[#38D9FF]" />
                  )}
                  {cIdx === 0 && (
                    <span className="absolute top-0.5 left-1 text-[9px] font-mono text-[#8EA6C5]/60">
                      {rank}
                    </span>
                  )}
                  {rIdx === 7 && (
                    <span className="absolute bottom-0.5 right-1 text-[9px] font-mono text-[#8EA6C5]/60">
                      {file}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Chess Control & Coaching Panel */}
      <div className="lg:col-span-5 nx-card p-5 space-y-4">
        <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
          <span>
            Turn:{' '}
            <strong className="text-[#F4F7FF]">
              {isOver ? 'Game Over' : aiThinking ? `${assistantName} thinking...` : chess.turn() === 'w' ? 'White' : 'Black'}
            </strong>
          </span>
          {inCheck && !isOver && <span className="font-semibold text-[#FF5C70]">CHECK</span>}
        </div>

        <div className="rounded-xl border border-[#263851] bg-[#090E1C]/80 p-4 text-xs sm:text-sm text-[#F4F7FF] leading-relaxed">
          {coachText}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isOver || aiThinking || paused}
            onClick={handleHint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            Best Move Hint
          </button>
          <button
            type="button"
            disabled={loadingCoach}
            onClick={() => void askCoachAnalysis()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg nx-btn-violet text-xs disabled:opacity-40 cursor-pointer"
          >
            {loadingCoach ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Coach Analysis
          </button>
          {mode !== 'challenge' && (
            <button
              type="button"
              disabled={historySan.length === 0 || aiThinking}
              onClick={handleUndo}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#263851] text-xs text-[#8EA6C5] hover:text-[#F4F7FF] disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </button>
          )}
        </div>

        <div className="pt-3 border-t border-[#263851] space-y-1.5">
          <p className="text-[11px] font-medium text-[#8EA6C5]">Move History ({historySan.length} moves)</p>
          <div className="max-h-36 overflow-y-auto font-mono text-xs text-[#F4F7FF]/90 flex flex-wrap gap-x-3 gap-y-1">
            {historySan.length === 0 ? (
              <span className="text-[#8EA6C5] font-sans">No moves played yet.</span>
            ) : (
              historySan.map((san, idx) => (
                <span key={idx}>
                  {idx % 2 === 0 ? <span className="text-[#8EA6C5] mr-1">{Math.floor(idx / 2) + 1}.</span> : null}
                  {san}
                </span>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. SUDOKU (Validated 9x9 Seeded Generator + Live Conflict Check + Hints)
// ============================================================================
export function SudokuGame({
  difficulty,
  mode,
  soundEnabled,
  paused,
  seed,
  voiceSignal,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [data, setData] = useState(() => generateSudokuPuzzle(difficulty, seed));
  const [grid, setGrid] = useState<number[][]>(() => data.puzzle.map((r) => [...r]));
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [statusMsg, setStatusMsg] = useState('Select an empty cell and enter a digit 1–9.');
  const [completed, setCompleted] = useState(false);
  const lastSignalRef = useRef<string | null>(null);

  const maxMistakes = mode === 'challenge' ? 3 : 99;

  useEffect(() => {
    const fresh = generateSudokuPuzzle(difficulty, seed);
    setData(fresh);
    setGrid(fresh.puzzle.map((r) => [...r]));
    setSelected(null);
    setMistakes(0);
    setHintsUsed(0);
    setCompleted(false);
    setStatusMsg('Select an empty cell and enter a digit 1–9.');
  }, [difficulty, seed]);

  const placeNumber = useCallback(
    (num: number) => {
      if (paused || completed || !selected) return;
      const [r, c] = selected;
      if (data.puzzle[r][c] !== 0) return;

      const next = grid.map((row) => [...row]);
      next[r][c] = num;
      setGrid(next);

      if (num !== 0 && num !== data.solution[r][c]) {
        const nextMistakes = mistakes + 1;
        setMistakes(nextMistakes);
        playGameSound('error', soundEnabled);
        if (nextMistakes >= maxMistakes) {
          setCompleted(true);
          const msg = 'Challenge ended — reached 3 mistakes. Try again!';
          setStatusMsg(msg);
          speakLine(msg);
          onFinishGame({ outcome: 'loss', score: `${nextMistakes} mistakes`, replaySeed: seed });
          return;
        }
        setStatusMsg(`Cell (${r + 1},${c + 1}) does not match the solution — check row, column, and 3×3 box.`);
        return;
      }

      playGameSound('move', soundEnabled);
      const solved = next.every((row, ri) => row.every((val, ci) => val === data.solution[ri][ci]));
      if (solved) {
        setCompleted(true);
        playGameSound('win', soundEnabled);
        const msg = `Sudoku solved cleanly with ${mistakes} mistakes and ${hintsUsed} hints!`;
        setStatusMsg(msg);
        speakLine(msg);
        onFinishGame({ outcome: 'win', score: `Solved (${hintsUsed} hints)`, replaySeed: seed });
      }
    },
    [paused, completed, selected, data, grid, mistakes, maxMistakes, soundEnabled, speakLine, onFinishGame, seed, hintsUsed]
  );

  // Keyboard 1-9 input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || completed || !selected) return;
      if (e.key >= '1' && e.key <= '9') placeNumber(Number(e.key));
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') placeNumber(0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paused, completed, selected, placeNumber]);

  const giveHint = useCallback(() => {
    if (paused || completed) return;
    let target = selected;
    if (!target || grid[target[0]][target[1]] === data.solution[target[0]][target[1]]) {
      outer: for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          if (grid[r][c] !== data.solution[r][c]) {
            target = [r, c];
            break outer;
          }
        }
      }
    }
    if (!target) return;
    const [r, c] = target;
    const val = data.solution[r][c];
    const next = grid.map((row) => [...row]);
    next[r][c] = val;
    setGrid(next);
    setSelected([r, c]);
    setHintsUsed((h) => h + 1);
    playGameSound('hint', soundEnabled);
    setStatusMsg(`Hint placed ${val} at Row ${r + 1}, Column ${c + 1}.`);
  }, [paused, completed, selected, grid, data.solution, soundEnabled]);

  useEffect(() => {
    if (!voiceSignal || voiceSignal.id === lastSignalRef.current) return;
    lastSignalRef.current = voiceSignal.id;
    if (voiceSignal.command === 'hint') giveHint();
  }, [voiceSignal, giveHint]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 flex flex-col items-center">
        <div className="w-full max-w-[440px] aspect-square grid grid-cols-9 border-2 border-[#38D9FF]/50 rounded-xl overflow-hidden bg-[#090E1C]">
          {grid.map((row, r) =>
            row.map((val, c) => {
              const isGiven = data.puzzle[r][c] !== 0;
              const isSel = selected?.[0] === r && selected?.[1] === c;
              const isWrong = val !== 0 && !isGiven && val !== data.solution[r][c];
              const tempGrid = grid.map((rw) => [...rw]);
              tempGrid[r][c] = 0;
              const hasConflict = val !== 0 && !isGiven && !isSudokuSafe(tempGrid, r, c, val);
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => setSelected([r, c])}
                  className={`flex items-center justify-center font-mono text-sm sm:text-base transition-colors cursor-pointer border-[#263851]/60 border-r border-b ${
                    c === 2 || c === 5 ? 'border-r-2 border-r-[#38D9FF]/45' : ''
                  } ${r === 2 || r === 5 ? 'border-b-2 border-b-[#38D9FF]/45' : ''} ${
                    isSel
                      ? 'bg-[#38D9FF]/25'
                      : isGiven
                        ? 'bg-[#101A2B]'
                        : 'bg-[#14243A]/75 hover:bg-[#14243A]'
                  } ${
                    isWrong || hasConflict
                      ? 'text-[#FF5C70] font-bold'
                      : isGiven
                        ? 'text-[#F4F7FF] font-semibold'
                        : 'text-[#38D9FF] font-medium'
                  }`}
                >
                  {val === 0 ? '' : val}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="lg:col-span-5 nx-card p-5 space-y-4">
        <div className="flex items-center justify-between text-xs text-[#8EA6C5]">
          <span>Mistakes: <strong className={mistakes > 0 ? 'text-[#FFB547]' : 'text-[#00D68F]'}>{mistakes}{mode === 'challenge' ? ` / ${maxMistakes}` : ''}</strong></span>
          <span>Hints: <strong className="text-[#38D9FF]">{hintsUsed}</strong></span>
        </div>

        <p className="text-xs text-[#F4F7FF] rounded-lg border border-[#263851] bg-[#090E1C]/80 p-3">
          {statusMsg}
        </p>

        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button
              key={n}
              type="button"
              disabled={!selected || completed || paused}
              onClick={() => placeNumber(n)}
              className="py-2.5 rounded-lg border border-[#263851] bg-[#101A2B] font-mono text-sm font-semibold text-[#F4F7FF] hover:border-[#38D9FF] hover:text-[#38D9FF] disabled:opacity-40 cursor-pointer"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={!selected || completed || paused}
            onClick={() => placeNumber(0)}
            className="py-2.5 rounded-lg border border-[#263851] bg-[#101A2B] text-xs font-medium text-[#8EA6C5] hover:border-[#FF5C70] hover:text-[#FF5C70] disabled:opacity-40 cursor-pointer"
          >
            Clear
          </button>
        </div>

        <button
          type="button"
          disabled={completed || paused}
          onClick={giveHint}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg nx-btn-cyan text-xs disabled:opacity-40 cursor-pointer"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          Reveal Selected Cell Hint
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// 4. MEMORY MATCH (Solo Practice, Play vs Memory-Aware AI, Local 2-Player)
// ============================================================================
export function MemoryMatchGame({
  difficulty,
  mode,
  soundEnabled,
  paused,
  seed,
  assistantName,
  speakLine,
  onFinishGame,
}: GameSessionProps) {
  const [cards, setCards] = useState<MemoryCard[]>(() => generateMemoryDeck(difficulty, seed));
  const [flipped, setFlipped] = useState<number[]>([]);
  const [turn, setTurn] = useState<'p1' | 'p2'>('p1');
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [moves, setMoves] = useState(0);
  const [busy, setBusy] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const seenMemoryRef = useRef<Map<number, string>>(new Map());

  const isSolo = mode === 'practice' || mode === 'challenge';
  const opponentLabel = mode === 'multiplayer' ? 'Player 2' : assistantName;

  useEffect(() => {
    setCards(generateMemoryDeck(difficulty, seed));
    setFlipped([]);
    setTurn('p1');
    setScores({ p1: 0, p2: 0 });
    setMoves(0);
    setBusy(false);
    setRecorded(false);
    seenMemoryRef.current.clear();
  }, [difficulty, seed, mode]);

  const allMatched = cards.length > 0 && cards.every((c) => c.matched);

  useEffect(() => {
    if (!allMatched || recorded) return;
    setRecorded(true);
    if (isSolo) {
      playGameSound('win', soundEnabled);
      speakLine(`Memory board cleared in ${moves} moves!`);
      onFinishGame({ outcome: 'win', score: `${moves} moves`, replaySeed: seed });
    } else if (scores.p1 > scores.p2) {
      playGameSound('win', soundEnabled);
      speakLine(`You win Memory Match ${scores.p1} to ${scores.p2}!`);
      onFinishGame({ outcome: 'win', score: `${scores.p1} - ${scores.p2}`, replaySeed: seed });
    } else if (scores.p2 > scores.p1) {
      playGameSound(mode === 'multiplayer' ? 'win' : 'loss', soundEnabled);
      speakLine(`${opponentLabel} wins Memory Match ${scores.p2} to ${scores.p1}.`);
      onFinishGame({
        outcome: mode === 'multiplayer' ? 'win' : 'loss',
        score: `${scores.p1} - ${scores.p2}`,
        replaySeed: seed,
      });
    } else {
      playGameSound('click', soundEnabled);
      speakLine(`Memory Match ended in a tie ${scores.p1} to ${scores.p2}.`);
      onFinishGame({ outcome: 'draw', score: `${scores.p1} - ${scores.p2}`, replaySeed: seed });
    }
  }, [allMatched, recorded, isSolo, moves, scores, mode, opponentLabel, soundEnabled, speakLine, onFinishGame, seed]);

  const resolvePair = useCallback(
    (firstIdx: number, secondIdx: number, activeTurn: 'p1' | 'p2') => {
      setBusy(true);
      const a = cards[firstIdx];
      const b = cards[secondIdx];
      seenMemoryRef.current.set(firstIdx, a.pairId);
      seenMemoryRef.current.set(secondIdx, b.pairId);

      window.setTimeout(() => {
        if (a.pairId === b.pairId) {
          playGameSound('hint', soundEnabled);
          setCards((prev) =>
            prev.map((c, i) => (i === firstIdx || i === secondIdx ? { ...c, matched: true } : c))
          );
          setScores((prev) => ({ ...prev, [activeTurn]: prev[activeTurn] + 1 }));
        } else {
          playGameSound('click', soundEnabled);
          if (!isSolo) setTurn(activeTurn === 'p1' ? 'p2' : 'p1');
        }
        setFlipped([]);
        setMoves((m) => m + 1);
        setBusy(false);
      }, 650);
    },
    [cards, isSolo, soundEnabled]
  );

  // AI turn in Play with AI mode
  useEffect(() => {
    if (paused || allMatched || busy || isSolo || mode === 'multiplayer' || turn !== 'p2') return;
    const unmatched = cards.map((c, idx) => (!c.matched ? idx : -1)).filter((i) => i !== -1);
    if (unmatched.length < 2) return;

    const timer = window.setTimeout(() => {
      const recallChance = difficulty === 'hard' ? 0.9 : difficulty === 'medium' ? 0.55 : 0.2;
      let pairPick: [number, number] | null = null;

      if (Math.random() < recallChance) {
        const byPair = new Map<string, number[]>();
        for (const idx of unmatched) {
          const seenId = seenMemoryRef.current.get(idx);
          if (seenId) {
            const list = byPair.get(seenId) || [];
            list.push(idx);
            byPair.set(seenId, list);
            if (list.length === 2) {
              pairPick = [list[0], list[1]];
              break;
            }
          }
        }
      }

      if (!pairPick) {
        const i1 = unmatched[Math.floor(Math.random() * unmatched.length)];
        const rest = unmatched.filter((i) => i !== i1);
        const i2 = rest[Math.floor(Math.random() * rest.length)];
        pairPick = [i1, i2];
      }

      setFlipped([pairPick[0], pairPick[1]]);
      resolvePair(pairPick[0], pairPick[1], 'p2');
    }, 520);

    return () => window.clearTimeout(timer);
  }, [paused, allMatched, busy, isSolo, mode, turn, cards, difficulty, resolvePair]);

  const handleCardClick = (idx: number) => {
    if (paused || busy || allMatched || cards[idx].matched || flipped.includes(idx)) return;
    if (!isSolo && mode !== 'multiplayer' && turn !== 'p1') return;

    playGameSound('click', soundEnabled);
    seenMemoryRef.current.set(idx, cards[idx].pairId);
    const nextFlipped = [...flipped, idx];
    setFlipped(nextFlipped);
    if (nextFlipped.length === 2) {
      resolvePair(nextFlipped[0], nextFlipped[1], turn);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#8EA6C5]">
        <div className="flex items-center gap-4">
          <span>
            You: <strong className="font-mono text-[#38D9FF]">{scores.p1}</strong>
          </span>
          {!isSolo && (
            <span>
              {opponentLabel}: <strong className="font-mono text-[#A78BFA]">{scores.p2}</strong>
            </span>
          )}
          <span>
            Moves: <strong className="font-mono text-[#F4F7FF]">{moves}</strong>
          </span>
        </div>
        {!isSolo && !allMatched && (
          <span className="font-medium text-[#38D9FF]">
            Turn: {turn === 'p1' ? 'You' : opponentLabel}
          </span>
        )}
      </div>

      <div
        className={`grid gap-3 max-w-2xl mx-auto ${
          cards.length > 16 ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-4'
        }`}
      >
        {cards.map((card, idx) => {
          const revealed = card.matched || flipped.includes(idx);
          return (
            <button
              key={card.uid}
              type="button"
              disabled={revealed || busy || paused}
              onClick={() => handleCardClick(idx)}
              className={`aspect-square rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                card.matched
                  ? 'border-[#00D68F]/60 bg-[#00D68F]/12 text-[#00D68F]'
                  : revealed
                    ? 'border-[#38D9FF] bg-[#38D9FF]/15 text-[#F4F7FF] shadow-[0_0_20px_rgba(56,217,255,0.25)]'
                    : 'border-[#263851] bg-[#101A2B] hover:border-[#38D9FF]/60 text-[#38D9FF]/45'
              }`}
            >
              {revealed ? (
                <>
                  <span className="text-2xl sm:text-3xl leading-none">{card.glyph}</span>
                  <span className="text-[10px] font-medium opacity-85">{card.label}</span>
                </>
              ) : (
                <RotateCcw className="w-4 h-4 opacity-40" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
