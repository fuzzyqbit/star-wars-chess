// Lightweight minimax AI. No Stockfish dependency — keeps GH Pages static
// and zero-vendor. Skill 0..4 maps to search depth and mistake rate; adapts to player's
// average centipawn loss across a rolling window (mirrors AdaptiveAI).

import { applyTemperature, pickIndex } from "./sampler.js";

const STORAGE_KEY = "swchess_rating";

// Easier than before: the AI never searches deeper than two plies and never
// goes above skill 4. It picks among its candidate moves with a temperature
// (borrowed from Chess Ladder), so at low skill it plays natural-looking
// mistakes instead of always finding the best move.
export const MAX_SKILL = 4;
const START_SKILL = 1;
// Higher = flatter odds = more mistakes. Index is the skill (0..MAX_SKILL).
const TEMPERATURE = [3, 2.4, 1.8, 1.3, 1];
// A pawn's worth of score difference makes a move e times less likely at T = 1.
const SCORE_SCALE = 100;

const PIECE_VALUES = {
  p: 100, n: 320, b: 330, r: 500, q: 900, k: 0,
};

// Lightweight piece-square nudges (white perspective). Encourages
// development + center control; mirrored for black.
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, -20, -20, 10, 10, 5,
    5, -5, -10, 0, 0, -10, -5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, 5, 10, 25, 25, 10, 5, 5,
    10, 10, 20, 30, 30, 20, 10, 10,
    50, 50, 50, 50, 50, 50, 50, 50,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

function fileRank(square) {
  // square = "e4"
  const file = square.charCodeAt(0) - 97; // a..h -> 0..7
  const rank = parseInt(square[1], 10) - 1; // 1..8 -> 0..7
  return [file, rank];
}

function pstIndex(file, rank, color) {
  // Tables are arranged from white's perspective with rank 0 at TOP of array
  // (a8..h8 first). We have rank 0 = white's first rank = bottom; so flip.
  const r = color === "w" ? 7 - rank : rank;
  return r * 8 + file;
}

function evaluate(chess) {
  // Side-to-move-relative score (negamax-style). Positive = good for us.
  if (chess.isCheckmate()) return -100000;
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  let score = 0;
  const board = chess.board(); // 8x8 array, top-left = a8
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = board[r][f];
      if (!sq) continue;
      const val = PIECE_VALUES[sq.type] || 0;
      const pst = PST[sq.type];
      // board[r] starts at rank 8 (r=0). In chess.js board() top row = rank 8.
      const realRank = 7 - r; // 0..7 (white's first rank = 0)
      const pstVal = pst ? pst[pstIndex(f, realRank, sq.color)] : 0;
      const total = val + pstVal;
      score += sq.color === "w" ? total : -total;
    }
  }
  return chess.turn() === "w" ? score : -score;
}

function orderMoves(chess, moves) {
  // Push captures and promotions to the front.
  return moves
    .map(m => {
      let score = 0;
      if (m.captured) {
        score += 10 * (PIECE_VALUES[m.captured] || 0)
          - (PIECE_VALUES[m.piece] || 0);
      }
      if (m.promotion) score += 800;
      if (m.san && m.san.endsWith("+")) score += 50;
      return { m, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(x => x.m);
}

function negamax(chess, depth, alpha, beta) {
  if (depth === 0 || chess.isGameOver()) {
    return { score: evaluate(chess), move: null };
  }
  let best = -Infinity;
  let bestMove = null;
  const moves = orderMoves(chess, chess.moves({ verbose: true }));
  for (const m of moves) {
    chess.move(m);
    const res = negamax(chess, depth - 1, -beta, -alpha);
    const score = -res.score;
    chess.undo();
    if (score > best) {
      best = score;
      bestMove = m;
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return { score: best, move: bestMove };
}

export class AdaptiveAI {
  constructor({ random = Math.random } = {}) {
    this.random = random;
    this.skill = START_SKILL; // 0..MAX_SKILL
    this.cplWindow = []; // recent player centipawn losses
    this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      this.skill = Math.max(0, Math.min(MAX_SKILL, data.skill ?? START_SKILL));
      this.cplWindow = (data.cpl || []).slice(-10);
    } catch (_) {}
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        skill: this.skill,
        cpl: this.cplWindow.slice(-10),
      }));
    } catch (_) {}
  }

  statusText() {
    return `AI skill ${this.skill}/${MAX_SKILL}   depth ${this._depth()}`;
  }

  _depth() {
    // Skill 0..2 only looks at its own move; 3..4 also sees the reply.
    return this.skill <= 2 ? 1 : 2;
  }

  getMove(chessApi) {
    const moves = chessApi.moves({ verbose: true });
    if (!moves.length) return null;

    // Score every legal move on a clone, best first.
    const clone = new chessApi.constructor(chessApi.fen());
    const depth = this._depth();
    const scored = moves.map((m) => {
      clone.move(m);
      const score = -negamax(clone, depth - 1, -Infinity, Infinity).score;
      clone.undo();
      return { m, score };
    }).sort((x, y) => y.score - x.score);

    // Turn the scores into odds, flatten them by the skill's temperature, and pick.
    const best = scored[0].score;
    const odds = applyTemperature(
      scored.map((x) => Math.exp((x.score - best) / SCORE_SCALE)),
      TEMPERATURE[this.skill],
    );
    return scored[pickIndex(odds, this.random)].m;
  }

  observePlayerMove(chessBefore, playedMove) {
    // Approximate CPL: best eval at chessBefore vs played-move eval. Use
    // depth-2 to keep this cheap.
    const ChessCls = chessBefore.constructor;
    const a = new ChessCls(chessBefore.fen());
    const { score: bestScore } = negamax(a, 2, -Infinity, Infinity);
    const b = new ChessCls(chessBefore.fen());
    b.move(playedMove);
    // Negamax score is from side-to-move perspective; flip for opponent.
    const { score: oppScore } = negamax(b, 2, -Infinity, Infinity);
    const playedScore = -oppScore;
    const loss = Math.max(0, bestScore - playedScore);
    this.cplWindow.push(loss);
    if (this.cplWindow.length > 10) this.cplWindow.shift();
    this._adapt();
    this._save();
  }

  observeGameResult(playerWon, isDraw) {
    if (isDraw) return;
    if (playerWon) this.skill = Math.min(MAX_SKILL, this.skill + 1);
    else this.skill = Math.max(0, this.skill - 1);
    this._save();
  }

  _adapt() {
    if (this.cplWindow.length < 5) return;
    const avg = this.cplWindow.reduce((a, b) => a + b, 0)
      / this.cplWindow.length;
    if (avg < 60) this.skill = Math.min(MAX_SKILL, this.skill + 1);
    else if (avg > 200) this.skill = Math.max(0, this.skill - 1);
  }

  shutdown() {
    this._save();
  }
}
