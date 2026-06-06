// Attack FX layer. Items drawn each frame from the active list; expired
// items removed. No DOM-level "anim" tag like Tkinter — Canvas redraws
// every frame anyway, so we just keep a list of effect objects.

const WEAPON_BY_ROLE = {
  K: "saber",
  Q: "saber",
  B: "saber",
  N: "blaster",
  R: "cannon",
  P: "blaster",
};

const SABER_COLORS = {
  light: ["#dbe9ff", "#3aa0ff"],
  dark: ["#ffd6d6", "#ff3838"],
};
const BLASTER_COLORS = {
  light: ["#e8f6ff", "#3aa0ff"],
  dark: ["#ffe2d6", "#ff5a1f"],
};
const CANNON_COLORS = {
  light: ["#e6ffe6", "#39c93b"],
  dark: ["#ffe2d6", "#ff3838"],
};

export class FxLayer {
  constructor(board, sprites) {
    this.board = board;
    this.sprites = sprites;
    this.suspended = new Set(); // cell keys "c,r"
    this.movers = []; // attacker slides
    this.fades = []; // victim fade outs
    this.attacks = []; // weapon FX
    this.shakes = []; // shake rings
    this._seq = 0;
  }

  isBusy() {
    return (
      this.movers.length +
      this.fades.length +
      this.attacks.length +
      this.shakes.length
    ) > 0;
  }

  animateMove(fromCell, toCell, side, letter, onDone, frames = 14) {
    this.suspended.add(`${fromCell[0]},${fromCell[1]}`);
    this._addSlide(fromCell, toCell, side, letter, frames, onDone);
  }

  animateCapture(
    fromCell, toCell, atkSide, atkLetter, vicSide, vicLetter,
    onDone, frames = 18,
  ) {
    const fKey = `${fromCell[0]},${fromCell[1]}`;
    const tKey = `${toCell[0]},${toCell[1]}`;
    this.suspended.add(fKey);
    this.suspended.add(tKey);

    const weapon = WEAPON_BY_ROLE[atkLetter] || "saber";
    if (weapon === "blaster") {
      this._addBlaster(fromCell, toCell, atkSide, frames);
    } else if (weapon === "cannon") {
      this._addCannon(fromCell, toCell, atkSide, frames);
    } else {
      this._addSaber(toCell, atkSide, frames);
    }

    this._addShake(toCell, frames);
    this._addFade(toCell, vicSide, vicLetter, frames);

    const wrappedDone = () => {
      this.suspended.delete(tKey);
      onDone();
    };
    this._addSlide(fromCell, toCell, atkSide, atkLetter, frames, wrappedDone);
  }

  // ----- add helpers -----

  _addSlide(fromCell, toCell, side, letter, frames, onDone) {
    const [sx, sy] = this.board.cellCenter(...fromCell);
    const [ex, ey] = this.board.cellCenter(...toCell);
    this.movers.push({
      fromCell, sx, sy, ex, ey, side, letter, frames, i: 0, onDone,
    });
  }

  _addFade(cell, side, letter, frames) {
    const [cx, cy] = this.board.cellCenter(...cell);
    this.fades.push({ cell, cx, cy, side, letter, frames, i: 0 });
  }

  _addSaber(cell, atkSide, frames) {
    const [cx, cy] = this.board.cellCenter(...cell);
    const [glow, core] = SABER_COLORS[atkSide] || SABER_COLORS.light;
    this.attacks.push({
      kind: "saber", cx, cy, glow, core,
      frames: Math.max(6, frames - 4), i: 0,
    });
  }

  _addBlaster(fromCell, toCell, atkSide, frames) {
    const [sx, sy] = this.board.cellCenter(...fromCell);
    const [ex, ey] = this.board.cellCenter(...toCell);
    const [glow, core] = BLASTER_COLORS[atkSide] || BLASTER_COLORS.light;
    this.attacks.push({
      kind: "blaster", sx, sy, ex, ey, glow, core,
      travel: Math.max(6, frames - 6), frames, i: 0,
    });
  }

  _addCannon(fromCell, toCell, atkSide, frames) {
    const [sx, sy] = this.board.cellCenter(...fromCell);
    const [ex, ey] = this.board.cellCenter(...toCell);
    const [glow, core] = CANNON_COLORS[atkSide] || CANNON_COLORS.light;
    this.attacks.push({
      kind: "cannon", sx, sy, ex, ey, glow, core,
      travel: Math.max(5, frames - 8), frames, i: 0,
    });
  }

  _addShake(cell, frames) {
    const [cx, cy] = this.board.cellCenter(...cell);
    this.shakes.push({
      cx, cy, frames: Math.min(8, frames), i: 0,
    });
  }

  // ----- per-frame step + draw -----

  step() {
    // Movers.
    for (let i = this.movers.length - 1; i >= 0; i--) {
      const m = this.movers[i];
      m.i++;
      if (m.i >= m.frames) {
        this.suspended.delete(`${m.fromCell[0]},${m.fromCell[1]}`);
        this.movers.splice(i, 1);
        m.onDone();
      }
    }
    // Fades.
    for (let i = this.fades.length - 1; i >= 0; i--) {
      const f = this.fades[i];
      f.i++;
      if (f.i >= f.frames) {
        this.suspended.delete(`${f.cell[0]},${f.cell[1]}`);
        this.fades.splice(i, 1);
      }
    }
    // Attacks.
    for (let i = this.attacks.length - 1; i >= 0; i--) {
      const a = this.attacks[i];
      a.i++;
      if (a.i > a.frames) this.attacks.splice(i, 1);
    }
    // Shakes.
    for (let i = this.shakes.length - 1; i >= 0; i--) {
      const s = this.shakes[i];
      s.i++;
      if (s.i > s.frames) this.shakes.splice(i, 1);
    }
  }

  drawSprite(ctx, sprite, cx, cy, size, alpha) {
    if (!sprite) return;
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  draw(ctx, spriteSize) {
    // Movers (smoothstep slide).
    for (const m of this.movers) {
      const t = Math.min(1, m.i / m.frames);
      const t2 = t * t * (3 - 2 * t);
      const x = m.sx + (m.ex - m.sx) * t2;
      const y = m.sy + (m.ey - m.sy) * t2;
      const sprite = this.sprites.get(m.side, m.letter, 1.0);
      this.drawSprite(ctx, sprite, x, y, spriteSize, 1.0);
    }

    // Victim fades.
    for (const f of this.fades) {
      const alpha = Math.max(0, 1 - f.i / f.frames);
      if (alpha > 0) {
        const sprite = this.sprites.get(f.side, f.letter, 1.0);
        this.drawSprite(ctx, sprite, f.cx, f.cy, spriteSize, alpha);
      }
    }

    // Attack FX.
    for (const a of this.attacks) {
      if (a.kind === "saber") this._drawSaber(ctx, a);
      else if (a.kind === "blaster") this._drawBlaster(ctx, a);
      else if (a.kind === "cannon") this._drawCannon(ctx, a);
    }

    // Shakes.
    for (const s of this.shakes) {
      const amp = 6 * (1 - s.i / s.frames);
      const ox = ((s.i % 2 === 0) ? 1 : -1) * amp;
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 2;
      ctx.strokeRect(s.cx - 30 + ox, s.cy - 30, 60, 60);
    }
  }

  _drawSaber(ctx, a) {
    const total = a.frames;
    const i = Math.min(a.i, total);
    const t = i / total;
    const t2 = t * t * (3 - 2 * t);
    const ang = (135 - 90 * t2) * Math.PI / 180;
    const radius = 30;
    const dx = Math.cos(ang) * radius;
    const dy = -Math.sin(ang) * radius;

    // Trailing motion-blur segments.
    for (const [k, width] of [[2, 10], [1, 6], [0, 3]]) {
      const tb = Math.max(0, t2 - k * 0.08);
      const ab = (135 - 90 * tb) * Math.PI / 180;
      const bdx = Math.cos(ab) * radius;
      const bdy = -Math.sin(ab) * radius;
      ctx.strokeStyle = a.glow;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.cx - bdx, a.cy - bdy);
      ctx.lineTo(a.cx + bdx, a.cy + bdy);
      ctx.stroke();
    }
    ctx.strokeStyle = a.core;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a.cx - dx, a.cy - dy);
    ctx.lineTo(a.cx + dx, a.cy + dy);
    ctx.stroke();

    if (t2 > 0.45 && t2 < 0.7) {
      ctx.fillStyle = hexA(a.glow, 0.5);
      ctx.beginPath();
      ctx.arc(a.cx, a.cy, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawBlaster(ctx, a) {
    if (a.i <= a.travel) {
      const t = a.i / a.travel;
      const px = a.sx + (a.ex - a.sx) * t;
      const py = a.sy + (a.ey - a.sy) * t;
      const dx = a.ex - a.sx, dy = a.ey - a.sy;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const boltLen = 22;
      ctx.lineCap = "round";
      ctx.strokeStyle = a.glow;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(px - ux * boltLen, py - uy * boltLen);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.strokeStyle = a.core;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(px - ux * boltLen * 0.7, py - uy * boltLen * 0.7);
      ctx.lineTo(px, py);
      ctx.stroke();
    } else {
      const f = (a.i - a.travel) / Math.max(1, a.frames - a.travel);
      const r = 8 + 18 * (1 - Math.abs(0.5 - f) * 2);
      ctx.fillStyle = hexA(a.glow, 0.55);
      ctx.beginPath();
      ctx.arc(a.ex, a.ey, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = a.core;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  _drawCannon(ctx, a) {
    if (a.i <= a.travel) {
      const t = a.i / a.travel;
      const px = a.sx + (a.ex - a.sx) * t;
      const py = a.sy + (a.ey - a.sy) * t;
      const dx = a.ex - a.sx, dy = a.ey - a.sy;
      const d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      ctx.fillStyle = a.glow;
      ctx.strokeStyle = a.core;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = a.core;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px - ux * 30, py - uy * 30);
      ctx.lineTo(px, py);
      ctx.stroke();
    } else {
      const f = (a.i - a.travel) / Math.max(1, a.frames - a.travel);
      const r = 10 + 38 * f;
      ctx.strokeStyle = a.core;
      ctx.lineWidth = Math.max(1, 6 * (1 - f));
      ctx.beginPath();
      ctx.arc(a.ex, a.ey, r, 0, Math.PI * 2);
      ctx.stroke();
      const r2 = 6 + 22 * f;
      ctx.fillStyle = hexA(a.glow, 0.4 * (1 - f));
      ctx.beginPath();
      ctx.arc(a.ex, a.ey, r2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function hexA(hex, alpha) {
  const m = hex.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return hex;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
