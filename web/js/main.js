import { Chess } from "../vendor/chess.mjs";
import { Game, WINDOW_W, DESKTOP_H as WINDOW_H_DESKTOP } from "./game.js";

async function boot() {
  const canvas = document.getElementById("board");
  if (!canvas) return;

  const app = document.getElementById("app");
  const dpr = window.devicePixelRatio || 1;
  const ctx = canvas.getContext("2d");
  const game = new Game(canvas, Chess);

  // Size the canvas to the usable screen (inside the iPhone safe areas). On a
  // tall phone the game's height grows to match, so it fills the screen.
  function fit() {
    const cs = getComputedStyle(app);
    const w = app.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const h = app.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const logicalH = game.setViewport(w, h);
    canvas.width = Math.round(WINDOW_W * dpr);
    canvas.height = Math.round(logicalH * dpr);
    canvas.style.aspectRatio = `${WINDOW_W} / ${logicalH}`;
    canvas.classList.toggle("phone", logicalH !== WINDOW_H_DESKTOP);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    game.ctx = canvas.getContext("2d");
  }
  fit();
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", fit);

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
