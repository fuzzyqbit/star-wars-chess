import {
  THEMES,
  ROLE_MAP,
  SPRITE_EXTENSIONS,
  DEFAULT_THEME,
} from "./themes.js";

export const SPRITE_SIZE = 96;

const ASSETS_BASE = "assets/images";

// Edge-aware near-white background strip. Port of pieces.py _strip_background.
function stripBackground(srcCanvas, opts = {}) {
  const whiteThresh = opts.whiteThresh ?? 232;
  const tolerance = opts.tolerance ?? 55;
  const feather = opts.feather ?? 2;

  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  const idx = (x, y) => (y * w + x) * 4;
  const isNearWhite = (r, g, b) =>
    r >= whiteThresh && g >= whiteThresh && b >= whiteThresh;

  // BFS flood-fill from each near-white edge pixel.
  // Threshold uses squared color distance against the seed pixel.
  function flood(sx, sy) {
    const seedR = data[idx(sx, sy)];
    const seedG = data[idx(sx, sy) + 1];
    const seedB = data[idx(sx, sy) + 2];
    const tol2 = tolerance * tolerance;
    const stack = [(sy * w + sx)];
    while (stack.length) {
      const p = stack.pop();
      const x = p % w;
      const y = (p - x) / w;
      const i = p * 4;
      if (data[i + 3] === 0) continue;
      const dr = data[i] - seedR;
      const dg = data[i + 1] - seedG;
      const db = data[i + 2] - seedB;
      // PIL-style: sum of squared diffs <= tol^2 across channels.
      if (dr * dr + dg * dg + db * db > tol2) continue;
      data[i + 3] = 0;
      if (x > 0) stack.push(p - 1);
      if (x < w - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - w);
      if (y < h - 1) stack.push(p + w);
    }
  }

  // Walk all edge pixels.
  for (let x = 0; x < w; x++) {
    if (data[idx(x, 0) + 3] !== 0) {
      const i = idx(x, 0);
      if (isNearWhite(data[i], data[i + 1], data[i + 2])) flood(x, 0);
    }
    if (data[idx(x, h - 1) + 3] !== 0) {
      const i = idx(x, h - 1);
      if (isNearWhite(data[i], data[i + 1], data[i + 2])) flood(x, h - 1);
    }
  }
  for (let y = 1; y < h - 1; y++) {
    if (data[idx(0, y) + 3] !== 0) {
      const i = idx(0, y);
      if (isNearWhite(data[i], data[i + 1], data[i + 2])) flood(0, y);
    }
    if (data[idx(w - 1, y) + 3] !== 0) {
      const i = idx(w - 1, y);
      if (isNearWhite(data[i], data[i + 1], data[i + 2])) flood(w - 1, y);
    }
  }

  // Halo attenuation: fade alpha where a bright pixel sits next to
  // transparency. Cheap edge-check on alpha (no Gaussian; subjective gain
  // not worth the cost in JS).
  const alphaCopy = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) alphaCopy[i] = data[i * 4 + 3];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const i = p * 4;
      if (alphaCopy[p] < 255 || alphaCopy[p] === 0) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (!isNearWhite(r, g, b)) continue;
      // Bright pixel; check if any 4-neighbor is transparent.
      const nbrs = [
        x > 0 ? alphaCopy[p - 1] : 255,
        x < w - 1 ? alphaCopy[p + 1] : 255,
        y > 0 ? alphaCopy[p - w] : 255,
        y < h - 1 ? alphaCopy[p + w] : 255,
      ];
      if (nbrs.some(v => v < 200)) {
        data[i + 3] = Math.round(alphaCopy[p] * 0.4);
      }
    }
  }

  // Simple soft-feather: 1-pass 3x3 box blur on alpha at edge pixels.
  if (feather > 0) {
    const aSrc = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) aSrc[i] = data[i * 4 + 3];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        // Only smooth on boundary pixels (cheap).
        const c = aSrc[p];
        const u = aSrc[p - w], d = aSrc[p + w];
        const l = aSrc[p - 1], r = aSrc[p + 1];
        if (c === 0 || c === 255) continue;
        data[p * 4 + 3] = Math.round((c * 4 + u + d + l + r) / 8);
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return srcCanvas;
}

async function tryFetchImage(url) {
  try {
    const resp = await fetch(url, { cache: "force-cache" });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await createImageBitmap(blob);
  } catch (_) {
    return null;
  }
}

async function findSprite(theme, side, role) {
  const aliases = THEMES[theme][`${side}_aliases`];
  for (const alias of aliases) {
    for (const ext of SPRITE_EXTENSIONS) {
      const url = `${ASSETS_BASE}/${alias}_${role}.${ext}`;
      const bmp = await tryFetchImage(url);
      if (bmp) return bmp;
    }
  }
  return null;
}

function fitSquare(bmp, size) {
  const w = bmp.width, h = bmp.height;
  const scale = size / Math.max(w, h);
  const nw = Math.max(1, Math.round(w * scale));
  const nh = Math.max(1, Math.round(h * scale));
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, (size - nw) / 2, (size - nh) / 2, nw, nh);
  return c;
}

function placeholder(letter, side, size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, size, size);
  const light = side === "light";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = light ? "#fafafa" : "#282828";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = light ? "#282828" : "#fafafa";
  ctx.stroke();
  ctx.fillStyle = light ? "#282828" : "#fafafa";
  ctx.font = `bold ${Math.round(size * 0.5)}px Helvetica, Arial`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, size / 2, size / 2 + 2);
  return c;
}

export class SpriteLib {
  constructor() {
    this.theme = DEFAULT_THEME;
    // map "theme|side|letter" -> HTMLCanvasElement (RGBA, square)
    this.base = new Map();
    this.loading = null;
  }

  async setTheme(theme) {
    if (!THEMES[theme]) return;
    this.theme = theme;
    await this.loadAll();
  }

  async loadAll() {
    const jobs = [];
    for (const side of ["light", "dark"]) {
      for (const [letter, role] of Object.entries(ROLE_MAP)) {
        const key = `${this.theme}|${side}|${letter}`;
        if (this.base.has(key)) continue;
        jobs.push((async () => {
          const bmp = await findSprite(this.theme, side, role);
          let canvas;
          if (bmp) {
            const stage = document.createElement("canvas");
            stage.width = bmp.width;
            stage.height = bmp.height;
            stage.getContext("2d").drawImage(bmp, 0, 0);
            stripBackground(stage);
            canvas = fitSquare(stage.transferToImageBitmap
              ? await createImageBitmap(stage)
              : stage, SPRITE_SIZE);
          } else {
            canvas = placeholder(letter, side, SPRITE_SIZE);
          }
          this.base.set(key, canvas);
        })());
      }
    }
    await Promise.all(jobs);
  }

  get(side, letter, alpha = 1.0) {
    const key = `${this.theme}|${side}|${letter}`;
    const base = this.base.get(key);
    if (!base) return null;
    if (alpha >= 0.999) return base;
    // Draw at given alpha into a fresh canvas.
    const c = document.createElement("canvas");
    c.width = base.width;
    c.height = base.height;
    const ctx = c.getContext("2d");
    ctx.globalAlpha = alpha;
    ctx.drawImage(base, 0, 0);
    return c;
  }

  themeMeta() {
    return THEMES[this.theme];
  }

  characterName(side, letter) {
    return THEMES[this.theme].characters[`${side}_${letter}`];
  }

  factionName(side) {
    return THEMES[this.theme][`${side}_name`];
  }
}
