export const SQ = 80;
export const BOARD_SIZE = 8;
export const BOARD_PX = SQ * BOARD_SIZE;

export const COLOR_LIGHT = "#ebecd0";
export const COLOR_DARK = "#739552";
export const COLOR_BORDER = "#41603b";
export const COLOR_HIGHLIGHT = "#f6e58d";
export const COLOR_LEGAL = "#a3d977";
export const COLOR_LAST_MOVE = "#fff39a";
export const COLOR_CHECK = "#ff6b6b";
export const COLOR_BG = "#faf3e0";

export class BoardView {
  constructor(originX, originY) {
    this.originX = originX;
    this.originY = originY;
    this.flipped = false;
  }

  _view(col, row) {
    if (this.flipped) {
      return [BOARD_SIZE - 1 - col, BOARD_SIZE - 1 - row];
    }
    return [col, row];
  }

  screenToCell(x, y) {
    const c = Math.floor((x - this.originX) / SQ);
    const r = Math.floor((y - this.originY) / SQ);
    if (c < 0 || c >= BOARD_SIZE || r < 0 || r >= BOARD_SIZE) return null;
    return this._view(c, r); // _view is involutive
  }

  cellCenter(col, row) {
    const [vc, vr] = this._view(col, row);
    return [
      this.originX + (vc + 0.5) * SQ,
      this.originY + (vr + 0.5) * SQ,
    ];
  }

  cellRect(col, row) {
    const [vc, vr] = this._view(col, row);
    const x0 = this.originX + vc * SQ;
    const y0 = this.originY + vr * SQ;
    return [x0, y0, x0 + SQ, y0 + SQ];
  }

  draw(ctx, highlights) {
    highlights = highlights || new Map();

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const [x0, y0, x1, y1] = this.cellRect(c, r);
        let fill = (c + r) % 2 === 0 ? COLOR_LIGHT : COLOR_DARK;
        const key = `${c},${r}`;
        if (highlights.has(key)) fill = highlights.get(key);
        ctx.fillStyle = fill;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }

    // File / rank labels.
    const files = this.flipped ? "hgfedcba" : "abcdefgh";
    const ranks = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      ranks.push(this.flipped ? String(r + 1) : String(8 - r));
    }
    ctx.font = "bold 11px Helvetica, Arial";
    ctx.textBaseline = "alphabetic";
    for (let c = 0; c < BOARD_SIZE; c++) {
      const onLight = (c + 7) % 2 === 0;
      ctx.fillStyle = onLight ? COLOR_DARK : COLOR_LIGHT;
      ctx.textAlign = "right";
      ctx.fillText(
        files[c],
        this.originX + c * SQ + SQ - 6,
        this.originY + BOARD_SIZE * SQ - 6,
      );
    }
    for (let r = 0; r < BOARD_SIZE; r++) {
      const onLight = r % 2 === 0;
      ctx.fillStyle = onLight ? COLOR_DARK : COLOR_LIGHT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(
        ranks[r],
        this.originX + 4,
        this.originY + r * SQ + 4,
      );
    }

    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 4;
    ctx.strokeRect(
      this.originX - 4, this.originY - 4,
      BOARD_PX + 8, BOARD_PX + 8,
    );
  }

  drawLegalDots(ctx, cells, occupied) {
    for (const key of cells) {
      const [c, r] = key.split(",").map(Number);
      const [cx, cy] = this.cellCenter(c, r);
      if (occupied.has(key)) {
        ctx.beginPath();
        ctx.arc(cx, cy, SQ * 0.42, 0, Math.PI * 2);
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#2c2c2c";
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, SQ / 6, 0, Math.PI * 2);
        ctx.fillStyle = "#2c2c2c";
        ctx.fill();
      }
    }
  }
}
