import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "../web/vendor/chess.mjs";
import { AdaptiveAI, MAX_SKILL } from "../web/js/ai.js";

// White to move; the black queen on d5 is attacked by the white pawn on e4 and free to take.
const FREE_QUEEN = "4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1";

test("a new player starts on an easy setting", () => {
  assert.ok(new AdaptiveAI().skill <= 1);
});

test("winning many games never pushes the AI past its cap", () => {
  const ai = new AdaptiveAI();
  for (let i = 0; i < 20; i++) ai.observeGameResult(true, false);
  assert.equal(ai.skill, MAX_SKILL);
  assert.ok(MAX_SKILL <= 4);
});

test("the AI always returns a legal move", () => {
  const ai = new AdaptiveAI();
  const chess = new Chess();
  for (let i = 0; i < 20 && !chess.isGameOver(); i++) {
    const m = ai.getMove(chess);
    assert.ok(chess.moves().includes(m.san));
    chess.move(m);
  }
});

test("when it plays its best idea it takes the free queen", () => {
  const ai = new AdaptiveAI({ random: () => 0 });
  ai.skill = MAX_SKILL;
  assert.equal(ai.getMove(new Chess(FREE_QUEEN)).san, "exd5");
});

test("a beginner setting sometimes misses the free queen", () => {
  const ai = new AdaptiveAI({ random: () => 0.999 });
  ai.skill = 0;
  assert.notEqual(ai.getMove(new Chess(FREE_QUEEN)).san, "exd5");
});

test("a beginner setting still takes the free queen most of the time", () => {
  let seed = 12345;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const ai = new AdaptiveAI({ random });
  ai.skill = 1;
  let took = 0;
  for (let i = 0; i < 200; i++) if (ai.getMove(new Chess(FREE_QUEEN)).san === "exd5") took++;
  assert.ok(took > 100 && took < 200, `took ${took}/200`);
});
