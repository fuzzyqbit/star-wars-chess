import { Chess } from "../vendor/chess.mjs";
import { Game, WINDOW_W, WINDOW_H } from "./game.js";

async function boot() {
  const canvas = document.getElementById("board");
  if (!canvas) return;

  // Devicepixel-ratio crispness.
  const dpr = window.devicePixelRatio || 1;
  canvas.width = WINDOW_W * dpr;
  canvas.height = WINDOW_H * dpr;
  canvas.style.aspectRatio = `${WINDOW_W} / ${WINDOW_H}`;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  // Re-create logical-size context via setTransform on every draw not needed:
  // we set the scale once after sizing the bitmap.

  const game = new Game(canvas, Chess);
  // Patch canvas size constants: the Game uses 800x900 logical coords; the
  // canvas bitmap is dpr*800 x dpr*900. We've already applied ctx.scale, so
  // subsequent draw calls in logical units map to the right physical pixels.
  // The Game constructor saved this.ctx before scaling — fetch a fresh ref:
  game.ctx = canvas.getContext("2d");

  await game.start();
}

boot().catch(err => {
  console.error(err);
  const c = document.getElementById("board");
  if (c) {
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#faf3e0";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#a00";
    ctx.font = "20px Helvetica, Arial";
    ctx.textAlign = "center";
    ctx.fillText("Failed to load. See console.", c.width / 2, c.height / 2);
  }
});
