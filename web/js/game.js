import {
  BoardView, BOARD_PX, BOARD_SIZE, COLOR_BG, COLOR_CHECK,
  COLOR_HIGHLIGHT, COLOR_LAST_MOVE,
} from "./board.js";
import { SpriteLib, SPRITE_SIZE } from "./pieces.js";
import { FxLayer } from "./fx.js";
import { AdaptiveAI } from "./ai.js";
import {
  THEMES, DEFAULT_THEME, ENDGAME_MESSAGES, ENDGAME_DRAW,
} from "./themes.js";

export const WINDOW_W = 800;
export const DESKTOP_H = 900;
// The logical canvas height. On a tall phone it grows to match the screen
// (see setViewport) so the page fills the phone instead of leaving bars.
export let WINDOW_H = DESKTOP_H;
const BOARD_ORIGIN_X = (WINDOW_W - BOARD_PX) / 2;
let BOARD_ORIGIN_Y = 90;
let HUD_Y0 = 820;
let HUD_Y1 = 870;
// Phone layout: bigger text, two rows of big buttons, bigger dialogs.
let PHONE = false;
let FONT = 1;          // multiplies the HUD font sizes
let OVERLAY_K = 1;     // scale of the dialogs
let OVERLAY_DY = 0;    // vertical shift that centres the dialogs

// Pure: picks the layout for a screen of this shape (width x height in CSS px).
export function layoutFor(viewW, viewH) {
  const aspect = viewH / viewW;
  if (!(aspect > 1.25)) {
    return { phone: false, h: DESKTOP_H, boardY: 90, hudY0: 820, hudY1: 870, font: 1, k: 1, dy: 0 };
  }
  const h = Math.min(1700, Math.round(WINDOW_W * aspect));
  const extra = h - DESKTOP_H;
  return {
    phone: true,
    h,
    boardY: 110 + Math.round(Math.max(0, extra) * 0.25),
    hudY0: h - 190,
    hudY1: h - 30,
    font: 1.9,
    k: 1.3,
    dy: Math.round((h - DESKTOP_H) / 2),
  };
}

const PIECE_LETTER = { p: "P", n: "N", b: "B", r: "R", q: "Q", k: "K" };

function cellKey(c, r) { return `${c},${r}`; }

function squareToCell(sq) {
  // chess.js square like "e4" -> (file, displayRow)
  const file = sq.charCodeAt(0) - 97;
  const rank = parseInt(sq[1], 10) - 1;
  return [file, 7 - rank];
}

function cellToSquare(col, row) {
  const rank = 7 - row + 1;
  return String.fromCharCode(97 + col) + String(rank);
}

export class Game {
  constructor(canvas, ChessCls) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.ChessCls = ChessCls;

    this.chess = new ChessCls();
    this.board = new BoardView(BOARD_ORIGIN_X, BOARD_ORIGIN_Y);
    this.sprites = new SpriteLib();
    this.fx = new FxLayer(this.board, this.sprites);

    this.theme = DEFAULT_THEME;
    this.mode = "vs_ai"; // or "hotseat"
    this.playerColor = "w";
    this.ai = new AdaptiveAI();

    this.selected = null; // [c,r]
    this.legalDests = new Set(); // keys "c,r"
    this.lastMove = null; // { from: [c,r], to: [c,r] }
    this.status = "";

    this.introActive = false;
    this.promoActive = false;
    this.endgameActive = false;
    this.pendingPromo = null; // {fromSq, toSq}
    this.endgameTitle = "";
    this.endgameBody = "";
    this.endgameSubtitle = "";

    // HUD button hitboxes registered by _buildHud.
    this.buttons = [];
    this.starsCache = null;

    this._aiTimer = null;
    this._scale = 1; // device-px to logical-px scale (set in main)

    this._bindEvents();
  }

  async start() {
    await this.sprites.loadAll();
    this._buildHud();
    this._applyBoardOrientation();
    this._showIntro();
    this._loop();
  }

  // ----- input -----

  _bindEvents() {
    this.canvas.addEventListener("pointerdown", (e) => this._onPointerDown(e));
    window.addEventListener("keydown", (e) => this._onKey(e));
  }

  setScale(scale) { this._scale = scale; }

  _logicalCoords(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (WINDOW_W / rect.width);
    const y = (ev.clientY - rect.top) * (WINDOW_H / rect.height);
    return [x, y];
  }

  _onPointerDown(ev) {
    ev.preventDefault();
    const [x, y] = this._logicalCoords(ev);

    // Overlay buttons take priority.
    if (this.endgameActive) {
      this._hitEndgame(x, y - OVERLAY_DY);
      return;
    }
    if (this.promoActive) {
      this._hitPromo(...this._toOverlay(x, y));
      return;
    }
    if (this.introActive) {
      this._hitIntro(...this._toOverlay(x, y));
      return;
    }
    // HUD buttons.
    for (const b of this.buttons) {
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) {
        b.handler();
        return;
      }
    }
    // Board.
    this._onBoardClick(x, y);
  }

  _onBoardClick(x, y) {
    if (this.fx.isBusy() || this.chess.isGameOver()) return;
    const cell = this.board.screenToCell(x, y);
    if (!cell) return;
    if (this.mode === "vs_ai" && this.chess.turn() !== this.playerColor) {
      return;
    }
    const [col, row] = cell;
    const sq = cellToSquare(col, row);
    const piece = this.chess.get(sq);

    if (!this.selected) {
      if (piece && piece.color === this.chess.turn()) {
        this.selected = [col, row];
        this.legalDests = this._computeLegalDests(sq);
      }
      return;
    }

    const fromSq = cellToSquare(this.selected[0], this.selected[1]);
    if (this._isPromotionTarget(fromSq, sq)) {
      this._openPromoPicker(fromSq, sq);
      return;
    }
    const candidate = { from: fromSq, to: sq };
    const moves = this.chess.moves({ verbose: true });
    const match = moves.find(m => m.from === fromSq && m.to === sq);
    if (match) {
      this._playMove(match);
      return;
    }
    if (piece && piece.color === this.chess.turn()) {
      this.selected = [col, row];
      this.legalDests = this._computeLegalDests(sq);
    } else {
      this.selected = null;
      this.legalDests = new Set();
    }
  }

  _onKey(ev) {
    if (ev.key === "u" || ev.key === "U") this.undo();
    if (ev.key === "Escape") {
      if (this.endgameActive) this._dismissEndgame();
      else if (this.promoActive) this._cancelPromo();
    }
    if (ev.key === "Enter") {
      if (this.endgameActive) this._dismissEndgame();
      else if (this.introActive) this._commitIntro();
    }
  }

  _computeLegalDests(fromSq) {
    const out = new Set();
    for (const m of this.chess.moves({ verbose: true, square: fromSq })) {
      out.add(cellKey(...squareToCell(m.to)));
    }
    return out;
  }

  _isPromotionTarget(fromSq, toSq) {
    const moves = this.chess.moves({ verbose: true, square: fromSq });
    return moves.some(m => m.to === toSq && m.promotion);
  }

  // ----- moves -----

  _playMove(move) {
    const fromCell = squareToCell(move.from);
    const toCell = squareToCell(move.to);
    const moving = this.chess.get(move.from);
    if (!moving) return;
    const side = moving.color === "w" ? "light" : "dark";
    const letter = PIECE_LETTER[moving.type];
    const victim = this.chess.get(move.to);
    const isCapture = !!victim || move.flags.includes("e");

    this.selected = null;
    this.legalDests = new Set();

    const chessBefore = new this.ChessCls(this.chess.fen());
    const playerJustMoved = chessBefore.turn() === this.playerColor;

    const finish = () => {
      this.chess.move(move);
      this.lastMove = { from: fromCell, to: toCell };
      if (this.ai && playerJustMoved && this.mode === "vs_ai") {
        try { this.ai.observePlayerMove(chessBefore, move); } catch (_) {}
      }
      this._checkGameEnd();
    };

    if (isCapture) {
      let vicSide, vicLetter;
      if (victim) {
        vicSide = victim.color === "w" ? "light" : "dark";
        vicLetter = PIECE_LETTER[victim.type];
      } else {
        // en passant — captured pawn is opposite color
        vicSide = moving.color === "w" ? "dark" : "light";
        vicLetter = "P";
      }
      this.fx.animateCapture(
        fromCell, toCell, side, letter, vicSide, vicLetter, finish,
      );
    } else {
      this.fx.animateMove(fromCell, toCell, side, letter, finish);
    }
  }

  _aiMove() {
    if (this.fx.isBusy() || this.chess.isGameOver()) return;
    if (this.mode !== "vs_ai" || !this.ai) return;
    if (this.chess.turn() === this.playerColor) return;
    const move = this.ai.getMove(this.chess);
    if (move) this._playMove(move);
  }

  _checkGameEnd() {
    if (!this.chess.isGameOver()) return;
    this.status = "Game over.";
    if (this.ai && this.mode === "vs_ai") {
      if (this.chess.isCheckmate()) {
        const loserTurn = this.chess.turn();
        const playerWon = loserTurn !== this.playerColor;
        try { this.ai.observeGameResult(playerWon, false); } catch (_) {}
      } else {
        try { this.ai.observeGameResult(false, true); } catch (_) {}
      }
    }
    this._showEndgame();
  }

  undo() {
    if (this.introActive || this.promoActive || this.endgameActive) return;
    if (this.fx.isBusy()) return;
    if (this.chess.history().length === 0) return;
    const pops = (this.mode === "vs_ai"
      && this.chess.history().length >= 2) ? 2 : 1;
    for (let i = 0; i < pops; i++) this.chess.undo();
    this.selected = null;
    this.legalDests = new Set();
    const hist = this.chess.history({ verbose: true });
    if (hist.length) {
      const last = hist[hist.length - 1];
      this.lastMove = {
        from: squareToCell(last.from),
        to: squareToCell(last.to),
      };
    } else {
      this.lastMove = null;
    }
    this.status = "Undo.";
  }

  newGame() {
    if (this.fx.isBusy()) return;
    this.endgameActive = false;
    this.promoActive = false;
    this.pendingPromo = null;
    this.chess = new this.ChessCls();
    this.selected = null;
    this.legalDests = new Set();
    this.lastMove = null;
    this.status = "New game.";
  }

  // ----- layout -----

  // Called by main.js with the usable screen size. Returns the logical height
  // the canvas should have.
  setViewport(viewW, viewH) {
    const L = layoutFor(viewW, viewH);
    PHONE = L.phone;
    WINDOW_H = L.h;
    BOARD_ORIGIN_Y = L.boardY;
    HUD_Y0 = L.hudY0;
    HUD_Y1 = L.hudY1;
    FONT = L.font;
    OVERLAY_K = L.k;
    OVERLAY_DY = L.dy;
    this.board.originY = BOARD_ORIGIN_Y;
    this.starsCache = null;
    this._buildHud();
    return WINDOW_H;
  }

  // Dialogs are drawn in a 800x900 space that is scaled up and centred.
  _toOverlay(x, y) {
    return [
      (x - WINDOW_W / 2) / OVERLAY_K + WINDOW_W / 2,
      (y - OVERLAY_DY - DESKTOP_H / 2) / OVERLAY_K + DESKTOP_H / 2,
    ];
  }

  _overlayBegin(ctx) {
    ctx.save();
    ctx.translate(WINDOW_W / 2, DESKTOP_H / 2 + OVERLAY_DY);
    ctx.scale(OVERLAY_K, OVERLAY_K);
    ctx.translate(-WINDOW_W / 2, -DESKTOP_H / 2);
  }

  // ----- HUD -----

  _buildHud() {
    this.buttons = [];
    if (PHONE) {
      // Two rows: three buttons, then two.
      const r1 = [HUD_Y0, HUD_Y0 + 76];
      const r2 = [HUD_Y0 + 90, HUD_Y1];
      this._addButton("btn_mode", 20, r1[0], 270, r1[1], () => this.toggleMode());
      this._addButton("btn_side", 275, r1[0], 525, r1[1], () => this.toggleSide());
      this._addButton("btn_theme", 530, r1[0], 780, r1[1], () => this.toggleTheme());
      this._addButton("btn_reset", 20, r2[0], 395, r2[1], () => this.newGame());
      this._addButton("btn_undo", 405, r2[0], 780, r2[1], () => this.undo());
      return;
    }
    this._addButton("btn_mode", 20, HUD_Y0, 160, HUD_Y1,
      () => this.toggleMode());
    this._addButton("btn_reset", 170, HUD_Y0, 280, HUD_Y1,
      () => this.newGame());
    this._addButton("btn_side", 290, HUD_Y0, 440, HUD_Y1,
      () => this.toggleSide());
    this._addButton("btn_theme", 450, HUD_Y0, 620, HUD_Y1,
      () => this.toggleTheme());
    this._addButton("btn_undo", 630, HUD_Y0, 780, HUD_Y1,
      () => this.undo());
  }

  _addButton(tag, x0, y0, x1, y1, handler) {
    this.buttons.push({ tag, x0, y0, x1, y1, handler });
  }

  toggleMode() {
    if (this.fx.isBusy()) return;
    if (this.mode === "vs_ai") {
      this.mode = "hotseat";
      if (this.ai) { this.ai.shutdown(); this.ai = null; }
    } else {
      this.mode = "vs_ai";
      if (!this.ai) this.ai = new AdaptiveAI();
    }
    this._applyBoardOrientation();
    this.newGame();
  }

  toggleSide() {
    if (this.fx.isBusy()) return;
    this.playerColor = this.playerColor === "w" ? "b" : "w";
    this._applyBoardOrientation();
    this.newGame();
  }

  async toggleTheme() {
    if (this.fx.isBusy()) return;
    const themes = Object.keys(THEMES);
    const idx = themes.indexOf(this.theme);
    this.theme = themes[(idx + 1) % themes.length];
    await this.sprites.setTheme(this.theme);
    this.newGame();
  }

  _applyBoardOrientation() {
    this.board.flipped = (
      this.mode === "vs_ai" && this.playerColor === "b"
    );
  }

  // ----- intro overlay -----

  _showIntro() {
    this.introActive = true;
  }

  _hitIntro(x, y) {
    const py0 = 150;
    // Theme buttons.
    const themeOg = { x0: 160, y0: py0 + 110, x1: 470, y1: py0 + 160 };
    const themeCw = { x0: 490, y0: py0 + 110, x1: 680, y1: py0 + 160 };
    const sideL  = { x0: 160, y0: py0 + 220, x1: 470, y1: py0 + 270 };
    const sideD  = { x0: 490, y0: py0 + 220, x1: 680, y1: py0 + 270 };
    const modeAi = { x0: 160, y0: py0 + 330, x1: 470, y1: py0 + 380 };
    const modeHs = { x0: 490, y0: py0 + 330, x1: 680, y1: py0 + 380 };
    const start  = { x0: 280, y0: py0 + 430, x1: 520, y1: py0 + 490 };
    const hit = b => (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    if (hit(themeOg)) { this._introPickTheme("original"); return; }
    if (hit(themeCw)) { this._introPickTheme("clone_wars"); return; }
    if (hit(sideL))   { this._introPickSide("w"); return; }
    if (hit(sideD))   { this._introPickSide("b"); return; }
    if (hit(modeAi))  { this._introPickMode("vs_ai"); return; }
    if (hit(modeHs))  { this._introPickMode("hotseat"); return; }
    if (hit(start))   { this._commitIntro(); return; }
  }

  async _introPickTheme(theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    await this.sprites.setTheme(theme);
  }

  _introPickSide(color) {
    this.playerColor = color;
    this._applyBoardOrientation();
  }

  _introPickMode(mode) {
    if (mode === this.mode) return;
    if (mode === "hotseat") {
      if (this.ai) { this.ai.shutdown(); this.ai = null; }
    } else if (!this.ai) {
      this.ai = new AdaptiveAI();
    }
    this.mode = mode;
    this._applyBoardOrientation();
  }

  _commitIntro() {
    this.introActive = false;
    this.newGame();
  }

  // ----- promotion picker -----

  _openPromoPicker(fromSq, toSq) {
    this.pendingPromo = { fromSq, toSq };
    this.promoActive = true;
  }

  _hitPromo(x, y) {
    const px0 = 180, py0 = 320, px1 = WINDOW_W - 180, py1 = 500;
    const slotW = Math.floor((px1 - px0 - 40) / 4);
    const roles = ["q", "r", "b", "n"];
    for (let i = 0; i < 4; i++) {
      const sx0 = px0 + 20 + i * slotW;
      const sx1 = sx0 + slotW - 8;
      const sy0 = py0 + 60, sy1 = py1 - 20;
      if (x >= sx0 && x <= sx1 && y >= sy0 && y <= sy1) {
        this._resolvePromo(roles[i]);
        return;
      }
    }
  }

  _resolvePromo(promotion) {
    if (!this.pendingPromo) return;
    const { fromSq, toSq } = this.pendingPromo;
    this.promoActive = false;
    this.pendingPromo = null;
    const moves = this.chess.moves({ verbose: true });
    const m = moves.find(
      mm => mm.from === fromSq && mm.to === toSq
        && mm.promotion === promotion,
    );
    if (m) this._playMove(m);
  }

  _cancelPromo() {
    this.promoActive = false;
    this.pendingPromo = null;
  }

  // ----- endgame overlay -----

  _showEndgame() {
    const result = this._resultString();
    let key;
    const out = this.chess.isCheckmate()
      ? (this.chess.turn() === "w" ? "dark" : "light")
      : null;
    if (out === "light") key = `${this.theme}_light`;
    else if (out === "dark") key = `${this.theme}_dark`;
    if (key && ENDGAME_MESSAGES[key]) {
      this.endgameTitle = ENDGAME_MESSAGES[key].title;
      this.endgameBody = ENDGAME_MESSAGES[key].body;
    } else {
      this.endgameTitle = ENDGAME_DRAW.title;
      this.endgameBody = ENDGAME_DRAW.body;
    }
    this.endgameSubtitle = result;
    this.starsCache = null;
    this.endgameActive = true;
  }

  _resultString() {
    if (this.chess.isCheckmate()) {
      return this.chess.turn() === "w"
        ? "0-1   (Checkmate)" : "1-0   (Checkmate)";
    }
    if (this.chess.isStalemate()) return "1/2-1/2   (Stalemate)";
    if (this.chess.isThreefoldRepetition()) return "1/2-1/2   (Repetition)";
    if (this.chess.isInsufficientMaterial()) {
      return "1/2-1/2   (Insufficient Material)";
    }
    if (this.chess.isDraw()) return "1/2-1/2   (Draw)";
    return "Game Over";
  }

  _hitEndgame(x, y) {
    const bx0 = 280, by0 = 600, bx1 = 520, by1 = 660;
    if (x >= bx0 && x <= bx1 && y >= by0 && y <= by1) {
      this._dismissEndgame();
    }
  }

  _dismissEndgame() {
    this.endgameActive = false;
    this.newGame();
  }

  // ----- main render loop -----

  _loop() {
    const tick = () => {
      this.fx.step();
      // Auto-AI dispatch.
      if (
        !this.introActive
        && !this.promoActive
        && !this.endgameActive
        && this.mode === "vs_ai"
        && this.ai
        && !this.fx.isBusy()
        && !this.chess.isGameOver()
        && this.chess.turn() !== this.playerColor
        && !this._aiTimer
      ) {
        this._aiTimer = setTimeout(() => {
          this._aiTimer = null;
          this._aiMove();
        }, 180);
      }
      this._render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = COLOR_BG;
    ctx.fillRect(0, 0, WINDOW_W, WINDOW_H);

    // Title.
    ctx.fillStyle = "#222";
    ctx.font = `bold ${PHONE ? 40 : 24}px Helvetica, Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const titleY = PHONE ? BOARD_ORIGIN_Y - 56 : 36;
    ctx.fillText("STAR WARS CHESS", WINDOW_W / 2, titleY);
    const meta = this.sprites.themeMeta();
    ctx.fillStyle = "#666";
    ctx.font = `italic ${PHONE ? 22 : 11}px Helvetica, Arial`;
    ctx.fillText(
      `${meta.light_name}  vs  ${meta.dark_name}`,
      WINDOW_W / 2, titleY + (PHONE ? 30 : 24),
    );

    // Highlights.
    const highlights = new Map();
    if (this.lastMove) {
      highlights.set(
        cellKey(...this.lastMove.from), COLOR_LAST_MOVE,
      );
      highlights.set(
        cellKey(...this.lastMove.to), COLOR_LAST_MOVE,
      );
    }
    if (this.selected) {
      highlights.set(cellKey(...this.selected), COLOR_HIGHLIGHT);
    }
    if (this.chess.inCheck()) {
      // Find king of current turn.
      const board = this.chess.board();
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const sq = board[r][f];
          if (sq && sq.type === "k" && sq.color === this.chess.turn()) {
            const rank = 7 - r;
            highlights.set(cellKey(f, 7 - rank), COLOR_CHECK);
          }
        }
      }
    }

    this.board.draw(ctx, highlights);

    // Legal dots.
    const occupied = this._occupiedCells();
    this.board.drawLegalDots(ctx, this.legalDests, occupied);

    // Static pieces.
    this._drawPieces(ctx);

    // FX (movers/fades/attacks/shakes).
    this.fx.draw(ctx, SPRITE_SIZE);

    // HUD area below board.
    this._drawHudBelowBoard(ctx);
    this._drawButtons(ctx);

    // Overlays.
    if (this.promoActive) this._drawPromoOverlay(ctx);
    if (this.introActive) this._drawIntroOverlay(ctx);
    if (this.endgameActive) this._drawEndgameOverlay(ctx);

    ctx.restore();
  }

  _occupiedCells() {
    const out = new Set();
    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if (board[r][f]) {
          const rank = 7 - r;
          out.add(cellKey(f, 7 - rank));
        }
      }
    }
    return out;
  }

  _drawPieces(ctx) {
    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = board[r][f];
        if (!sq) continue;
        const rank = 7 - r;
        const col = f;
        const row = 7 - rank;
        const key = cellKey(col, row);
        if (this.fx.suspended.has(key)) continue;
        const side = sq.color === "w" ? "light" : "dark";
        const letter = PIECE_LETTER[sq.type];
        const sprite = this.sprites.get(side, letter, 1.0);
        if (!sprite) continue;
        const [cx, cy] = this.board.cellCenter(col, row);
        ctx.drawImage(
          sprite, cx - SPRITE_SIZE / 2, cy - SPRITE_SIZE / 2,
          SPRITE_SIZE, SPRITE_SIZE,
        );
      }
    }
  }

  _drawHudBelowBoard(ctx) {
    const meta = this.sprites.themeMeta();
    let turnLabel;
    if (this.chess.isGameOver()) {
      turnLabel = this._resultString();
    } else {
      const name = this.chess.turn() === "w"
        ? `${meta.light_name} (White)`
        : `${meta.dark_name} (Black)`;
      turnLabel = `Turn: ${name}`;
      if (
        this.mode === "vs_ai"
        && this.chess.turn() !== this.playerColor
      ) {
        turnLabel += "   AI thinking...";
      }
    }
    ctx.fillStyle = "#222";
    ctx.font = `bold ${Math.round(14 * FONT)}px Helvetica, Arial`;
    ctx.textAlign = "center";
    const textY = BOARD_ORIGIN_Y + BOARD_PX;
    ctx.fillText(turnLabel, WINDOW_W / 2, textY + Math.round(28 * (PHONE ? 1.4 : 1)));
    ctx.fillStyle = "#555";
    ctx.font = `${Math.round(11 * FONT)}px Helvetica, Arial`;
    ctx.fillText(
      this.status, WINDOW_W / 2, textY + Math.round(50 * (PHONE ? 1.7 : 1)),
    );

    if (PHONE) {
      // Skill line and hint sit centred under the status, above the buttons.
      ctx.fillStyle = "#333";
      ctx.font = "bold 20px Helvetica, Arial";
      ctx.textAlign = "center";
      ctx.fillText(
        this.ai ? this.ai.statusText() : "Hotseat — 2 players",
        WINDOW_W / 2, textY + 140,
      );
      ctx.fillStyle = "#666";
      ctx.font = "18px Helvetica, Arial";
      ctx.fillText("Tap a piece, then where it goes.", WINDOW_W / 2, textY + 170);
      return;
    }

    // Place above the button row so they don't overlap touch targets.
    if (this.ai) {
      ctx.fillStyle = "#333";
      ctx.font = "bold 11px Helvetica, Arial";
      ctx.textAlign = "right";
      ctx.fillText(this.ai.statusText(), WINDOW_W - 30, HUD_Y0 - 22);
    } else {
      ctx.fillStyle = "#333";
      ctx.font = "bold 11px Helvetica, Arial";
      ctx.textAlign = "right";
      ctx.fillText("Hotseat — 2 players", WINDOW_W - 30, HUD_Y0 - 22);
    }
    ctx.fillStyle = "#666";
    ctx.font = "10px Helvetica, Arial";
    ctx.textAlign = "right";
    ctx.fillText(
      "Tap piece, then destination. 'u' = undo.",
      WINDOW_W - 30, HUD_Y0 - 8,
    );
  }

  _drawButtons(ctx) {
    const meta = this.sprites.themeMeta();
    const labels = {
      btn_mode: this.mode === "vs_ai" ? "Mode: VS AI" : "Mode: HOTSEAT",
      btn_reset: "New Game",
      btn_side: `Play: ${this.playerColor === "w"
        ? meta.light_name : meta.dark_name}`,
      btn_theme: `Theme: ${this.theme === "original"
        ? "Original" : "Clone Wars"}`,
      btn_undo: "Undo (u)",
    };
    for (const b of this.buttons) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#3c763d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#3c763d";
      ctx.font = `bold ${PHONE ? 25 : 14}px Helvetica, Arial`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        labels[b.tag] || b.tag,
        (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2,
      );
    }
  }

  // ----- overlays -----

  _drawIntroOverlay(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, WINDOW_W, WINDOW_H);
    this._overlayBegin(ctx);
    this._drawIntroOverlayBody(ctx);
    ctx.restore();
  }

  _drawIntroOverlayBody(ctx) {
    const meta = this.sprites.themeMeta();
    const py0 = 150;
    const px0 = 120, px1 = WINDOW_W - 120, py1 = 660;
    ctx.fillStyle = "#faf3e0";
    ctx.strokeStyle = "#3c763d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.rect(px0, py0, px1 - px0, py1 - py0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#222";
    ctx.font = "bold 22px Helvetica, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("CHOOSE YOUR PATH", WINDOW_W / 2, py0 + 50);

    const drawBtn = (x0, y0, x1, y1, label, selected) => {
      ctx.fillStyle = selected ? "#a3d977" : "#ffffff";
      ctx.strokeStyle = "#3c763d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(x0, y0, x1 - x0, y1 - y0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#222";
      ctx.font = "bold 12px Helvetica, Arial";
      ctx.textBaseline = "middle";
      ctx.fillText(label, (x0 + x1) / 2, (y0 + y1) / 2);
      ctx.textBaseline = "alphabetic";
    };

    ctx.fillStyle = "#666";
    ctx.font = "bold 12px Helvetica, Arial";
    ctx.fillText("THEME", WINDOW_W / 2, py0 + 100);
    drawBtn(160, py0 + 110, 470, py0 + 160,
      "Original Trilogy", this.theme === "original");
    drawBtn(490, py0 + 110, 680, py0 + 160,
      "Clone Wars", this.theme === "clone_wars");

    ctx.fillStyle = "#666";
    ctx.fillText("SIDE", WINDOW_W / 2, py0 + 210);
    drawBtn(160, py0 + 220, 470, py0 + 270,
      `${meta.light_name} (White)`, this.playerColor === "w");
    drawBtn(490, py0 + 220, 680, py0 + 270,
      `${meta.dark_name} (Black)`, this.playerColor === "b");

    ctx.fillStyle = "#666";
    ctx.fillText("MODE", WINDOW_W / 2, py0 + 320);
    drawBtn(160, py0 + 330, 470, py0 + 380,
      "VS AI", this.mode === "vs_ai");
    drawBtn(490, py0 + 330, 680, py0 + 380,
      "Hotseat (2P)", this.mode === "hotseat");

    drawBtn(280, py0 + 430, 520, py0 + 490, "START", true);
  }

  _drawPromoOverlay(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, WINDOW_W, WINDOW_H);
    this._overlayBegin(ctx);
    this._drawPromoOverlayBody(ctx);
    ctx.restore();
  }

  _drawPromoOverlayBody(ctx) {
    const px0 = 180, py0 = 320, px1 = WINDOW_W - 180, py1 = 500;
    ctx.fillStyle = "#faf3e0";
    ctx.strokeStyle = "#3c763d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.rect(px0, py0, px1 - px0, py1 - py0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#222";
    ctx.font = "bold 16px Helvetica, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("PROMOTE TO", WINDOW_W / 2, py0 + 30);

    const side = this.chess.turn() === "w" ? "light" : "dark";
    const slots = [
      ["Q"], ["R"], ["B"], ["N"],
    ];
    const slotW = Math.floor((px1 - px0 - 40) / 4);
    for (let i = 0; i < 4; i++) {
      const letter = slots[i][0];
      const sx0 = px0 + 20 + i * slotW;
      const sx1 = sx0 + slotW - 8;
      const sy0 = py0 + 60, sy1 = py1 - 20;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#3c763d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(sx0, sy0, sx1 - sx0, sy1 - sy0);
      ctx.fill();
      ctx.stroke();
      const sprite = this.sprites.get(side, letter, 1.0);
      if (sprite) {
        ctx.drawImage(
          sprite,
          (sx0 + sx1) / 2 - SPRITE_SIZE / 2,
          (sy0 + sy1) / 2 - SPRITE_SIZE / 2 - 6,
          SPRITE_SIZE, SPRITE_SIZE,
        );
      }
      ctx.fillStyle = "#222";
      ctx.font = "bold 12px Helvetica, Arial";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(letter, (sx0 + sx1) / 2, sy1 - 14);
    }
  }

  _drawEndgameOverlay(ctx) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, WINDOW_W, WINDOW_H);

    // Stars.
    if (!this.starsCache) {
      const rng = mulberry32(0xC0FFEE ^ this.endgameTitle.length);
      const stars = [];
      for (let i = 0; i < 180; i++) {
        stars.push([
          Math.floor(rng() * WINDOW_W),
          Math.floor(rng() * WINDOW_H),
          ["#ffffff", "#cfd8ff", "#fff0c8", "#a0a8c0"][
            Math.floor(rng() * 4)
          ],
        ]);
      }
      this.starsCache = stars;
    }
    for (const [sx, sy, color] of this.starsCache) {
      ctx.fillStyle = color;
      ctx.fillRect(sx, sy, 2, 2);
    }

    ctx.save();
    ctx.translate(0, OVERLAY_DY);
    ctx.fillStyle = "#ffe81f";
    ctx.font = "bold 30px Helvetica, Arial";
    ctx.textAlign = "center";
    ctx.fillText(this.endgameTitle, WINDOW_W / 2, 220);

    ctx.font = "16px Helvetica, Arial";
    const lines = this.endgameBody.split("\n");
    let y = 340;
    for (const line of lines) {
      ctx.fillText(line, WINDOW_W / 2, y);
      y += 28;
    }

    ctx.fillStyle = "#aaaaaa";
    ctx.font = "italic 12px Helvetica, Arial";
    ctx.fillText(this.endgameSubtitle, WINDOW_W / 2, 560);

    const bx0 = 280, by0 = 600, bx1 = 520, by1 = 660;
    ctx.fillStyle = "#ffe81f";
    ctx.strokeStyle = "#ffe81f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(bx0, by0, bx1 - bx0, by1 - by0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#000";
    ctx.font = "bold 16px Helvetica, Arial";
    ctx.textBaseline = "middle";
    ctx.fillText("PLAY AGAIN", (bx0 + bx1) / 2, (by0 + by1) / 2);
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#888";
    ctx.font = "10px Helvetica, Arial";
    ctx.fillText(
      "Press Enter or Esc to play again.",
      WINDOW_W / 2, by1 + 30,
    );
    ctx.restore();
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  };
}
