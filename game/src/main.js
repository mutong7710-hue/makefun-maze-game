// Lantern Deep — game state, input, levels, guards, and screenshot staging.
// Carry your lantern through eight dark mazes. Gather three lantern shards
// hidden in dead ends to unseal the exit portal, and mind the wraith guards.

import {
  DIRS,
  canMove,
  deadEnds,
  distanceMap,
  farthestCell,
  generateMaze,
  hashSeed,
  key,
  shortestPath,
  spreadPoints,
} from "./maze.js";
import { THEMES, drawBoard, drawMinimap } from "./render.js";
import {
  ensureAudio,
  isMuted,
  playBump,
  playHint,
  playHurt,
  playLose,
  playPortal,
  playShard,
  playStep,
  playUnlock,
  playWin,
  toggleMuted,
} from "./audio.js";

const BOARD_SIZE = 640;
const MINIMAP_SIZE = 280;
const SHARDS_PER_LEVEL = 3;
const MAX_HEARTS = 3;
const PLAYER_STEP_MS = 118;
const GUARD_STEP_MS = 265;
const HINT_MS = 2200;
const HINT_PENALTY_MS = 5000;
const BEST_KEY = "lantern-deep-best-score";

const LEVELS = [
  { size: 11, guards: 0, loops: 0.1 },
  { size: 13, guards: 0, loops: 0.09 },
  { size: 15, guards: 1, loops: 0.09 },
  { size: 17, guards: 1, loops: 0.08 },
  { size: 19, guards: 2, loops: 0.08 },
  { size: 21, guards: 2, loops: 0.07 },
  { size: 23, guards: 3, loops: 0.07 },
  { size: 25, guards: 3, loops: 0.06 },
];

const $ = (id) => document.getElementById(id);
const boardCanvas = $("board");
const minimapCanvas = $("minimap");
const boardCtx = boardCanvas.getContext("2d");
const minimapCtx = minimapCanvas.getContext("2d");

const params = new URLSearchParams(window.location.search);
const shotMode = params.get("shot");
const baseSeed = Number.parseInt(params.get("seed") || "", 10);
const runSeed = Number.isFinite(baseSeed) ? baseSeed : Math.floor(Math.random() * 1e9);

const state = {
  mode: "title", // title | playing | paused | complete | over | won
  levelIndex: 0,
  maze: null,
  theme: THEMES[0],
  start: { x: 0, y: 0 },
  exit: { x: 0, y: 0 },
  shards: [],
  shardsCollected: 0,
  shardsTotal: SHARDS_PER_LEVEL,
  guards: [],
  player: { x: 0, y: 0, renderX: 0, renderY: 0, facing: { x: 1, y: 0 } },
  explored: new Set(),
  lanternRadius: 3.4,
  boardSize: BOARD_SIZE,
  minimapSize: MINIMAP_SIZE,
  elapsedMs: 0,
  steps: 0,
  par: 0,
  hearts: MAX_HEARTS,
  score: 0,
  levelScore: 0,
  stars: 0,
  hintPath: null,
  hintUntil: 0,
  compassTarget: null,
  particles: [],
  trail: [],
  invulnerableUntil: 0,
  message: "",
  messageUntil: 0,
  now: performance.now(),
  shot: Boolean(shotMode),
};

let heldDirs = [];
let clickPath = [];
let lastStepAt = 0;
let lastGuardStepAt = 0;
let lastFrameAt = performance.now();
let levelStartedAt = performance.now();
let pausedAccumMs = 0;
let pauseStartedAt = 0;
let bumpCooldownUntil = 0;

// localStorage can throw in some sandboxed frames; the game must not care.
function readBestScore() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) || "0", 10) || 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  try {
    if (score > readBestScore()) window.localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // Best-score persistence is a nicety, never a blocker.
  }
}

function formatTime(ms) {
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSeconds = Math.floor(totalTenths / 10);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return (
    String(minutes).padStart(2, "0") +
    ":" +
    String(seconds).padStart(2, "0") +
    "." +
    tenths
  );
}

function setMessage(text, durationMs = 2400) {
  state.message = text;
  state.messageUntil = state.now + durationMs;
  const el = $("message");
  el.textContent = text;
  el.classList.add("visible");
}

function clearMessageIfExpired() {
  if (state.message && state.now > state.messageUntil) {
    state.message = "";
    $("message").classList.remove("visible");
  }
}

function revealAround(x, y, radius) {
  const r = Math.ceil(radius);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.sqrt(dx * dx + dy * dy) > radius + 0.4) continue;
      const cx = x + dx;
      const cy = y + dy;
      if (cx >= 0 && cy >= 0 && cx < state.maze.cols && cy < state.maze.rows) {
        state.explored.add(key(cx, cy));
      }
    }
  }
}

function burst(x, y, color, count = 18, speed = 0.045) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (0.4 + Math.random());
    state.particles.push({
      x: x + 0.5,
      y: y + 0.5,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 0.012,
      life: 0.7 + Math.random() * 0.6,
      size: 0.035 + Math.random() * 0.05,
      color,
    });
  }
}

function buildLevel(levelIndex, seedOverride) {
  const config = LEVELS[levelIndex];
  const seed = seedOverride !== undefined ? seedOverride : hashSeed(runSeed, "level", levelIndex + 1);
  const maze = generateMaze(config.size, config.size, seed, config.loops);
  state.levelIndex = levelIndex;
  state.maze = maze;
  state.theme = THEMES[levelIndex % THEMES.length];
  state.start = { x: 0, y: maze.rows - 1 };
  const far = farthestCell(maze, state.start);
  state.exit = far.cell;
  // Par: shortest route that still visits every shard, approximated by the
  // start->exit distance plus detours; computed exactly once shards exist.
  const ends = deadEnds(maze).filter(
    (cell) =>
      !(cell.x === state.start.x && cell.y === state.start.y) &&
      !(cell.x === state.exit.x && cell.y === state.exit.y)
  );
  const shardCells = spreadPoints(
    maze,
    ends.length >= SHARDS_PER_LEVEL ? ends : maze.cells.map((c) => ({ x: c.x, y: c.y })),
    SHARDS_PER_LEVEL,
    [state.start, state.exit],
    hashSeed(seed, "shards")
  );
  state.shards = shardCells.map((cell, index) => ({
    x: cell.x,
    y: cell.y,
    collected: false,
    phase: index * 2.1,
  }));
  state.shardsCollected = 0;
  state.par = computePar();
  state.player = {
    x: state.start.x,
    y: state.start.y,
    renderX: state.start.x,
    renderY: state.start.y,
    facing: { x: 1, y: 0 },
  };
  state.explored = new Set();
  revealAround(state.player.x, state.player.y, state.lanternRadius);
  state.guards = [];
  const distFromStart = distanceMap(maze, state.start);
  const guardCandidates = maze.cells
    .map((cell) => ({ x: cell.x, y: cell.y, d: distFromStart.get(key(cell.x, cell.y)) || 0 }))
    .filter((cell) => cell.d >= Math.floor(config.size * 0.8))
    .sort((a, b) => b.d - a.d);
  const usedGuardCells = new Set();
  for (let i = 0; i < config.guards && guardCandidates.length > 0; i++) {
    let pickIndex = Math.floor((i * guardCandidates.length) / Math.max(1, config.guards)) % guardCandidates.length;
    while (usedGuardCells.has(key(guardCandidates[pickIndex].x, guardCandidates[pickIndex].y))) {
      pickIndex = (pickIndex + 1) % guardCandidates.length;
    }
    const pick = guardCandidates[pickIndex];
    usedGuardCells.add(key(pick.x, pick.y));
    state.guards.push({
      x: pick.x,
      y: pick.y,
      renderX: pick.x,
      renderY: pick.y,
      home: { x: pick.x, y: pick.y },
      patrolTarget: null,
      mode: "patrol",
      phase: i * 1.7,
    });
  }
  state.steps = 0;
  state.elapsedMs = 0;
  state.hintPath = null;
  state.particles = [];
  state.trail = [];
  state.invulnerableUntil = 0;
  heldDirs = [];
  clickPath = [];
  levelStartedAt = performance.now();
  pausedAccumMs = 0;
  updateCompass();
  syncHud();
}

// Exact par via trying every shard visit order (only 3 shards, so 6 routes).
function computePar() {
  const points = [state.start, ...state.shards, state.exit];
  const leg = (a, b) => {
    const path = shortestPath(state.maze, a, b);
    return path.length > 0 ? path.length - 1 : 9999;
  };
  let best = Infinity;
  const orders = [
    [1, 2, 3],
    [1, 3, 2],
    [2, 1, 3],
    [2, 3, 1],
    [3, 1, 2],
    [3, 2, 1],
  ];
  for (const order of orders) {
    let total = 0;
    let cursor = points[0];
    for (const index of order) {
      total += leg(cursor, points[index]);
      cursor = points[index];
    }
    total += leg(cursor, points[4]);
    if (total < best) best = total;
  }
  return best;
}

function updateCompass() {
  if (state.shardsCollected >= state.shardsTotal) {
    state.compassTarget = { x: state.exit.x, y: state.exit.y, kind: "exit" };
    return;
  }
  const dist = distanceMap(state.maze, state.player);
  let best = null;
  let bestDist = Infinity;
  for (const shard of state.shards) {
    if (shard.collected) continue;
    const d = dist.get(key(shard.x, shard.y));
    if (d !== undefined && d < bestDist) {
      bestDist = d;
      best = shard;
    }
  }
  state.compassTarget = best ? { x: best.x, y: best.y, kind: "shard" } : null;
}

function syncHud() {
  $("level-name").textContent =
    "LEVEL " + (state.levelIndex + 1) + " / " + LEVELS.length + " — " + state.theme.name;
  $("hud-time").textContent = formatTime(state.elapsedMs);
  $("hud-steps").textContent = String(state.steps);
  $("hud-par").textContent = String(state.par);
  $("hud-score").textContent = String(state.score);
  $("hud-shards").innerHTML = state.shards
    .map((shard) => '<span class="shard-icon' + (shard.collected ? " got" : "") + '">&#9670;</span>')
    .join(" ") +
    ' <span class="shard-count">' + state.shardsCollected + "/" + state.shardsTotal + "</span>";
  $("hud-hearts").innerHTML = Array.from({ length: MAX_HEARTS }, (_, i) =>
    '<span class="heart' + (i < state.hearts ? " full" : " empty") + '">&#9829;</span>'
  ).join(" ");
  $("hud-mute").textContent = isMuted() ? "SOUND OFF (M)" : "SOUND ON (M)";
  const exploredPct = Math.round((state.explored.size / (state.maze.cols * state.maze.rows)) * 100);
  $("map-label").textContent = "MAP — fills as you explore (" + exploredPct + "%)";
}

function showOverlay(id) {
  for (const overlayId of ["title-overlay", "pause-overlay", "complete-overlay", "over-overlay"]) {
    $(overlayId).classList.toggle("hidden", overlayId !== id);
  }
  if (!id) {
    for (const overlayId of ["title-overlay", "pause-overlay", "complete-overlay", "over-overlay"]) {
      $(overlayId).classList.add("hidden");
    }
  }
}

function startRun() {
  ensureAudio();
  state.score = 0;
  state.hearts = MAX_HEARTS;
  buildLevel(0);
  state.mode = "playing";
  showOverlay(null);
  setMessage("Find 3 lantern shards, then reach the EXIT portal.");
}

function nextLevel() {
  ensureAudio();
  if (state.levelIndex + 1 >= LEVELS.length) {
    state.mode = "won";
    showComplete(true);
    return;
  }
  state.hearts = Math.min(MAX_HEARTS, state.hearts + 1);
  buildLevel(state.levelIndex + 1);
  state.mode = "playing";
  showOverlay(null);
  setMessage(
    state.guards.length > 0
      ? "Wraith guards patrol this deep. Do not let them touch you."
      : "Find 3 lantern shards, then reach the EXIT portal."
  );
}

function restartLevel() {
  ensureAudio();
  buildLevel(state.levelIndex);
  state.mode = "playing";
  showOverlay(null);
  setMessage("Level restarted. The lantern relights.");
}

function togglePause() {
  if (state.mode === "playing") {
    state.mode = "paused";
    pauseStartedAt = performance.now();
    showOverlay("pause-overlay");
  } else if (state.mode === "paused") {
    pausedAccumMs += performance.now() - pauseStartedAt;
    state.mode = "playing";
    showOverlay(null);
  }
}

function starsFor(steps, par, hearts) {
  if (steps <= Math.ceil(par * 1.25) && hearts === MAX_HEARTS) return 3;
  if (steps <= Math.ceil(par * 1.8)) return 2;
  return 1;
}

function showComplete(finalWin) {
  const stars = state.stars;
  $("complete-title").textContent = finalWin ? "THE LANTERN HEART IS LIT!" : "LEVEL COMPLETE!";
  $("complete-stars").innerHTML = [1, 2, 3]
    .map((i) => '<span class="star' + (i <= stars ? " lit" : "") + '">&#9733;</span>')
    .join(" ");
  $("complete-stats").innerHTML =
    "<div><span>TIME</span><strong>" + formatTime(state.elapsedMs) + "</strong></div>" +
    "<div><span>STEPS</span><strong>" + state.steps + "</strong></div>" +
    "<div><span>PAR</span><strong>" + state.par + "</strong></div>" +
    "<div><span>HEARTS</span><strong>" + state.hearts + " / " + MAX_HEARTS + "</strong></div>" +
    "<div><span>LEVEL SCORE</span><strong>+" + state.levelScore + "</strong></div>" +
    "<div><span>TOTAL SCORE</span><strong>" + state.score + "</strong></div>";
  $("next-button").textContent = finalWin ? "PLAY AGAIN" : "NEXT LEVEL";
  showOverlay("complete-overlay");
}

function completeLevel() {
  state.stars = starsFor(state.steps, state.par, state.hearts);
  const timeBonus = Math.max(0, 600 - Math.floor(state.elapsedMs / 1000) * 2);
  const stepBonus = Math.max(0, (state.par * 2 - state.steps) * 4);
  state.levelScore = 500 + state.stars * 250 + timeBonus + stepBonus + state.hearts * 100;
  state.score += state.levelScore;
  burst(state.exit.x, state.exit.y, "#2dffc4", 42, 0.07);
  playPortal();
  window.setTimeout(playWin, 260);
  saveBestScore(state.score);
  state.mode = "complete";
  syncHud();
  showComplete(state.levelIndex + 1 >= LEVELS.length);
}

function gameOver() {
  state.mode = "over";
  playLose();
  $("over-stats").innerHTML =
    "<div><span>REACHED</span><strong>Level " + (state.levelIndex + 1) + "</strong></div>" +
    "<div><span>TIME</span><strong>" + formatTime(state.elapsedMs) + "</strong></div>" +
    "<div><span>STEPS</span><strong>" + state.steps + "</strong></div>" +
    "<div><span>SCORE</span><strong>" + state.score + "</strong></div>";
  showOverlay("over-overlay");
}

function onEnterCell() {
  revealAround(state.player.x, state.player.y, state.lanternRadius);
  for (const shard of state.shards) {
    if (!shard.collected && shard.x === state.player.x && shard.y === state.player.y) {
      shard.collected = true;
      state.shardsCollected += 1;
      burst(shard.x, shard.y, "#ffb84d", 26, 0.06);
      if (state.shardsCollected >= state.shardsTotal) {
        playUnlock();
        setMessage("All 3 shards found — the EXIT portal is OPEN!");
        burst(state.exit.x, state.exit.y, "#2dffc4", 30, 0.06);
      } else {
        playShard();
        setMessage("Lantern shard " + state.shardsCollected + " / 3 — " + (3 - state.shardsCollected) + " to go.");
      }
      updateCompass();
    }
  }
  if (state.player.x === state.exit.x && state.player.y === state.exit.y) {
    if (state.shardsCollected >= state.shardsTotal) {
      completeLevel();
    } else if (state.now > bumpCooldownUntil) {
      bumpCooldownUntil = state.now + 1600;
      playBump();
      setMessage("The portal is sealed. Find 3 lantern shards first (" + state.shardsCollected + "/3).");
    }
  }
  checkGuardTouch();
  syncHud();
}

function tryStep(dir) {
  if (!canMove(state.maze, state.player.x, state.player.y, dir)) {
    if (state.now > bumpCooldownUntil) {
      bumpCooldownUntil = state.now + 500;
      playBump();
    }
    return false;
  }
  state.player.x += dir.dx;
  state.player.y += dir.dy;
  state.player.facing = { x: dir.dx, y: dir.dy };
  state.steps += 1;
  state.trail.push({ x: state.player.x, y: state.player.y, life: 1 });
  if (state.trail.length > 26) state.trail.shift();
  playStep();
  onEnterCell();
  return true;
}

function checkGuardTouch() {
  if (state.mode !== "playing" || state.now < state.invulnerableUntil) return;
  for (const guard of state.guards) {
    if (guard.x === state.player.x && guard.y === state.player.y) {
      hurtPlayer(guard);
      return;
    }
  }
}

function hurtPlayer(guard) {
  state.hearts -= 1;
  playHurt();
  burst(state.player.x, state.player.y, "#ff3d7e", 30, 0.07);
  syncHud();
  if (state.hearts <= 0) {
    gameOver();
    return;
  }
  state.invulnerableUntil = state.now + 2200;
  // Knocked back to the level entrance; shards already found stay found.
  state.player.x = state.start.x;
  state.player.y = state.start.y;
  state.player.renderX = state.start.x;
  state.player.renderY = state.start.y;
  clickPath = [];
  revealAround(state.player.x, state.player.y, state.lanternRadius);
  setMessage("A wraith caught you! " + state.hearts + (state.hearts === 1 ? " heart" : " hearts") + " left.");
  updateCompass();
  syncHud();
}

function moveGuards() {
  for (const guard of state.guards) {
    const distToPlayer = distanceMap(state.maze, guard).get(key(state.player.x, state.player.y));
    const seesPlayer = distToPlayer !== undefined && distToPlayer <= 6;
    guard.mode = seesPlayer ? "chase" : "patrol";
    let target = null;
    if (seesPlayer) {
      target = { x: state.player.x, y: state.player.y };
    } else {
      if (!guard.patrolTarget || (guard.x === guard.patrolTarget.x && guard.y === guard.patrolTarget.y)) {
        const ends = deadEnds(state.maze);
        const pool = ends.length > 0 ? ends : [{ x: guard.home.x, y: guard.home.y }];
        guard.patrolTarget = pool[Math.floor(Math.random() * pool.length)];
      }
      target = guard.patrolTarget;
    }
    const path = shortestPath(state.maze, guard, target);
    if (path.length > 1) {
      guard.x = path[1].x;
      guard.y = path[1].y;
    }
  }
  checkGuardTouch();
}

function showHint() {
  if (state.mode !== "playing") return;
  ensureAudio();
  let target = state.exit;
  if (state.shardsCollected < state.shardsTotal) {
    const dist = distanceMap(state.maze, state.player);
    let bestDist = Infinity;
    for (const shard of state.shards) {
      if (shard.collected) continue;
      const d = dist.get(key(shard.x, shard.y));
      if (d !== undefined && d < bestDist) {
        bestDist = d;
        target = shard;
      }
    }
  }
  state.hintPath = shortestPath(state.maze, state.player, target);
  state.hintUntil = state.now + HINT_MS;
  // The hint costs time: shift the level clock backwards by the penalty.
  levelStartedAt -= HINT_PENALTY_MS;
  playHint();
  setMessage("Hint shown (+5s). Follow the cyan trail.", 1800);
}

const KEY_DIRS = {
  ArrowUp: DIRS[0],
  KeyW: DIRS[0],
  ArrowRight: DIRS[1],
  KeyD: DIRS[1],
  ArrowDown: DIRS[2],
  KeyS: DIRS[2],
  ArrowLeft: DIRS[3],
  KeyA: DIRS[3],
};

window.addEventListener("keydown", (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    ensureAudio();
    if (state.mode === "playing" && !heldDirs.includes(dir)) heldDirs.push(dir);
    clickPath = [];
    return;
  }
  if (event.code === "Enter" || event.code === "Space") {
    event.preventDefault();
    ensureAudio();
    if (state.mode === "title" || state.mode === "over") startRun();
    else if (state.mode === "complete") {
      if (state.levelIndex + 1 >= LEVELS.length) startRun();
      else nextLevel();
    } else if (state.mode === "paused") togglePause();
  } else if (event.code === "KeyP" || event.code === "Escape") {
    if (state.mode === "playing" || state.mode === "paused") togglePause();
  } else if (event.code === "KeyR") {
    if (state.mode === "playing" || state.mode === "paused" || state.mode === "over") restartLevel();
  } else if (event.code === "KeyH") {
    showHint();
  } else if (event.code === "KeyM") {
    ensureAudio();
    toggleMuted();
    syncHud();
    setMessage(isMuted() ? "Sound off." : "Sound on.", 1200);
  }
});

window.addEventListener("keyup", (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) heldDirs = heldDirs.filter((held) => held !== dir);
});

boardCanvas.addEventListener("pointerdown", (event) => {
  ensureAudio();
  if (state.mode !== "playing") return;
  const rect = boardCanvas.getBoundingClientRect();
  const scaleX = BOARD_SIZE / rect.width;
  const scaleY = BOARD_SIZE / rect.height;
  const cellSize = BOARD_SIZE / state.maze.cols;
  const targetX = Math.floor(((event.clientX - rect.left) * scaleX) / cellSize);
  const targetY = Math.floor(((event.clientY - rect.top) * scaleY) / cellSize);
  if (targetX < 0 || targetY < 0 || targetX >= state.maze.cols || targetY >= state.maze.rows) return;
  const path = shortestPath(state.maze, state.player, { x: targetX, y: targetY });
  if (path.length > 1) {
    clickPath = path.slice(1);
    heldDirs = [];
  }
});

$("play-button").addEventListener("click", startRun);
$("resume-button").addEventListener("click", togglePause);
$("pause-restart-button").addEventListener("click", restartLevel);
$("next-button").addEventListener("click", () => {
  if (state.levelIndex + 1 >= LEVELS.length) startRun();
  else nextLevel();
});
$("retry-button").addEventListener("click", startRun);
$("hint-button").addEventListener("click", showHint);
$("pause-button").addEventListener("click", () => {
  if (state.mode === "playing" || state.mode === "paused") togglePause();
});
$("restart-button").addEventListener("click", () => {
  if (state.mode === "playing" || state.mode === "paused") restartLevel();
});
$("mute-button").addEventListener("click", () => {
  ensureAudio();
  toggleMuted();
  syncHud();
});

// ---- Screenshot staging -------------------------------------------------
// ?shot=cover|fog|guards|win&seed=N renders a believable mid-run frame:
// real maze, real fog, real HUD — just staged positions and counters, with
// nobody wandering off while the shutter is open.
function stageShot(scene) {
  const plans = {
    cover: { level: 2, exploreFraction: 0.62, shards: 2, hearts: 3, timeMs: 84200, steps: 137, score: 1240, hint: false },
    fog: { level: 1, exploreFraction: 0.36, shards: 1, hearts: 3, timeMs: 47300, steps: 64, score: 380, hint: true },
    guards: { level: 4, exploreFraction: 0.55, shards: 3, hearts: 2, timeMs: 128600, steps: 211, score: 2680, hint: false },
    win: { level: 2, exploreFraction: 0.92, shards: 3, hearts: 3, timeMs: 96400, steps: 118, score: 0, hint: false },
  };
  const plan = plans[scene] || plans.cover;
  buildLevel(plan.level, hashSeed(runSeed, "shot", scene));
  state.mode = "playing";
  state.hearts = plan.hearts;
  state.score = plan.score;
  state.steps = plan.steps;
  // Walk the solution route partway, exploring as a real player would.
  const route = shortestPath(state.maze, state.start, state.exit);
  const stopIndex = Math.max(2, Math.floor(route.length * (scene === "win" ? 0.96 : 0.58)));
  state.explored = new Set();
  for (let i = 0; i <= stopIndex && i < route.length; i++) {
    revealAround(route[i].x, route[i].y, state.lanternRadius);
  }
  // Top up exploration with BFS rings around the route until the target
  // fraction is reached, so the minimap fill matches the scene brief.
  const targetCells = Math.floor(state.maze.cols * state.maze.rows * plan.exploreFraction);
  const dist = distanceMap(state.maze, route[Math.floor(stopIndex / 2)]);
  const byDistance = state.maze.cells
    .map((cell) => ({ x: cell.x, y: cell.y, d: dist.get(key(cell.x, cell.y)) ?? 999 }))
    .sort((a, b) => a.d - b.d);
  for (const cell of byDistance) {
    if (state.explored.size >= targetCells) break;
    state.explored.add(key(cell.x, cell.y));
  }
  const spot = route[Math.min(stopIndex, route.length - 1)];
  state.player.x = spot.x;
  state.player.y = spot.y;
  state.player.renderX = spot.x;
  state.player.renderY = spot.y;
  const ahead = route[Math.min(stopIndex + 1, route.length - 1)];
  state.player.facing = { x: Math.sign(ahead.x - spot.x) || 1, y: Math.sign(ahead.y - spot.y) };
  revealAround(spot.x, spot.y, state.lanternRadius);
  // The exit must read as marked in every shot: explore its neighbourhood.
  revealAround(state.exit.x, state.exit.y, 1.6);
  state.shards.forEach((shard, index) => {
    shard.collected = index < plan.shards;
    if (!shard.collected) revealAround(shard.x, shard.y, 1.6);
  });
  state.shardsCollected = plan.shards;
  // Park guards in explored cells near the player so they are visible.
  const nearPlayer = distanceMap(state.maze, state.player);
  const guardSpots = state.maze.cells
    .map((cell) => ({ x: cell.x, y: cell.y, d: nearPlayer.get(key(cell.x, cell.y)) ?? 999 }))
    .filter((cell) => cell.d >= 3 && cell.d <= 6 && state.explored.has(key(cell.x, cell.y)))
    .sort((a, b) => a.d - b.d);
  if (scene === "guards") {
    // A third wraith closes in for the staged shot (level 5 normally has two).
    state.guards.push({
      x: state.player.x,
      y: state.player.y,
      renderX: state.player.x,
      renderY: state.player.y,
      home: { x: state.player.x, y: state.player.y },
      patrolTarget: null,
      mode: "chase",
      phase: 4.2,
    });
  }
  state.guards.forEach((guard, index) => {
    const spotCell = guardSpots[Math.min(index * 3, Math.max(0, guardSpots.length - 1))];
    if (spotCell) {
      guard.x = spotCell.x;
      guard.y = spotCell.y;
      guard.renderX = spotCell.x;
      guard.renderY = spotCell.y;
      guard.mode = scene === "guards" ? "chase" : "patrol";
    }
  });
  if (plan.hint) {
    const target = state.shards.find((shard) => !shard.collected) || state.exit;
    state.hintPath = shortestPath(state.maze, state.player, target);
    state.hintUntil = Number.POSITIVE_INFINITY;
  }
  // Freeze the clock at the staged value (it may tick a little; that is fine).
  levelStartedAt = performance.now() - plan.timeMs;
  pausedAccumMs = 0;
  state.elapsedMs = plan.timeMs;
  updateCompass();
  showOverlay(null);
  if (scene === "win") {
    state.player.x = state.exit.x;
    state.player.y = state.exit.y;
    state.player.renderX = state.exit.x;
    state.player.renderY = state.exit.y;
    state.stars = 3;
    state.levelScore = 1875;
    state.score = 3115;
    state.mode = "complete";
    showComplete(false);
  } else {
    setMessage(
      scene === "guards"
        ? "All 3 shards found — the EXIT portal is OPEN!"
        : "Lantern shard " + plan.shards + " / 3 — " + (3 - plan.shards) + " to go.",
      60000
    );
  }
  syncHud();
}

function update(now) {
  const dt = Math.min(50, now - lastFrameAt);
  lastFrameAt = now;
  state.now = now;
  if (state.mode === "playing") {
    state.elapsedMs = now - levelStartedAt - pausedAccumMs;
    if (!state.shot) {
      // Keyboard: most recently pressed direction wins; hold to run.
      if (heldDirs.length > 0 && now - lastStepAt >= PLAYER_STEP_MS) {
        const dir = heldDirs[heldDirs.length - 1];
        if (tryStep(dir)) lastStepAt = now;
        else lastStepAt = now - PLAYER_STEP_MS + 70;
      } else if (clickPath.length > 0 && now - lastStepAt >= PLAYER_STEP_MS) {
        const next = clickPath[0];
        const dir = DIRS.find(
          (candidate) => state.player.x + candidate.dx === next.x && state.player.y + candidate.dy === next.y
        );
        if (dir && tryStep(dir)) {
          clickPath.shift();
          lastStepAt = now;
        } else {
          clickPath = [];
        }
      }
      if (state.guards.length > 0 && now - lastGuardStepAt >= GUARD_STEP_MS) {
        lastGuardStepAt = now;
        moveGuards();
      }
    }
    if (state.hintPath && now > state.hintUntil) state.hintPath = null;
    $("hud-time").textContent = formatTime(state.elapsedMs);
  }
  // Smooth gliding toward logical cells for player and guards.
  const glide = Math.min(1, dt / 95);
  state.player.renderX += (state.player.x - state.player.renderX) * glide;
  state.player.renderY += (state.player.y - state.player.renderY) * glide;
  for (const guard of state.guards) {
    guard.renderX += (guard.x - guard.renderX) * Math.min(1, dt / 190);
    guard.renderY += (guard.y - guard.renderY) * Math.min(1, dt / 190);
  }
  for (const mote of state.trail) mote.life -= dt / 900;
  state.trail = state.trail.filter((mote) => mote.life > 0);
  for (const particle of state.particles) {
    particle.x += particle.vx * (dt / 16.7);
    particle.y += particle.vy * (dt / 16.7);
    particle.vy += 0.0006 * (dt / 16.7);
    particle.life -= dt / 850;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
  clearMessageIfExpired();
}

function frame(now) {
  update(now);
  drawBoard(boardCtx, state);
  drawMinimap(minimapCtx, state);
  window.requestAnimationFrame(frame);
}

// Boot: title screen over a real level-1 maze, or a staged shot scene.
const best = readBestScore();
$("best-score").textContent = best > 0 ? "BEST SCORE: " + best : "";
if (shotMode) {
  stageShot(shotMode);
} else {
  buildLevel(0);
  state.mode = "title";
  showOverlay("title-overlay");
  syncHud();
}
window.requestAnimationFrame(frame);
