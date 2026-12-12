// Lantern Deep — canvas rendering for the maze and the minimap.
// Fog model: cells near the player are lit, cells seen before stay dim,
// everything else is dark. The minimap always faintly marks the exit so the
// goal is never a mystery, but its corridors only fill in as you explore.

import { key } from "./maze.js";

export const THEMES = [
  { name: "Ember Hollow", floor: "#173a3a", floorAlt: "#143232", wall: "#0a1f22", wallTop: "#2b6b66", glow: "#ffb84d", accent: "#ffd27a" },
  { name: "Verdant Deep", floor: "#17382c", floorAlt: "#133024", wall: "#0a2018", wallTop: "#2f7a55", glow: "#c8f169", accent: "#e8ffb0" },
  { name: "Twilight Vault", floor: "#232848", floorAlt: "#1d2140", wall: "#10132c", wallTop: "#46539e", glow: "#ffb84d", accent: "#c9d4ff" },
  { name: "Crimson Shaft", floor: "#3a1f24", floorAlt: "#321a1f", wall: "#200e12", wallTop: "#8a3a44", glow: "#ffd27a", accent: "#ffb3a7" },
  { name: "Abyssal Teal", floor: "#0f3040", floorAlt: "#0c2836", wall: "#061a24", wallTop: "#1f6f8b", glow: "#7df0ff", accent: "#bffcff" },
  { name: "Gilded Crypt", floor: "#38301c", floorAlt: "#302816", wall: "#1e190c", wallTop: "#96803e", glow: "#ffe08a", accent: "#fff3c4" },
  { name: "Violet Hollow", floor: "#2c1f42", floorAlt: "#251a38", wall: "#150e26", wallTop: "#65449e", glow: "#ffb84d", accent: "#e3ccff" },
  { name: "The Lantern Heart", floor: "#123c38", floorAlt: "#0f332f", wall: "#071f1d", wallTop: "#35a08c", glow: "#ffcf6e", accent: "#fff0b8" },
];

const EXIT_COLOR = "#2dffc4";
const SHARD_COLOR = "#ffb84d";
const GUARD_COLOR = "#ff3d7e";

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// How lit a cell is: 1 inside the lantern radius, fading to dim explored,
// 0 for never-seen. Distance is Chebyshev-ish with a soft edge.
function lightLevel(state, x, y) {
  const dx = x - state.player.renderX;
  const dy = y - state.player.renderY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const radius = state.lanternRadius;
  if (dist <= radius) return 1 - 0.45 * (dist / radius);
  if (dist <= radius + 1.6) {
    const t = (dist - radius) / 1.6;
    return 0.55 * (1 - t) + 0.34 * t;
  }
  return state.explored.has(key(x, y)) ? 0.34 : 0;
}

function drawFloorAndWalls(ctx, state, cellSize) {
  const { maze, theme } = state;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const light = lightLevel(state, x, y);
      const px = x * cellSize;
      const py = y * cellSize;
      if (light <= 0) {
        ctx.fillStyle = "#050d0f";
        ctx.fillRect(px, py, cellSize + 1, cellSize + 1);
        continue;
      }
      ctx.fillStyle = (x + y) % 2 === 0 ? theme.floor : theme.floorAlt;
      ctx.fillRect(px, py, cellSize + 1, cellSize + 1);
      // Warm lantern wash over lit floor.
      ctx.fillStyle = "rgba(255, 184, 77, " + (0.16 * light).toFixed(3) + ")";
      ctx.fillRect(px, py, cellSize + 1, cellSize + 1);
      if (light < 0.99) {
        ctx.fillStyle = "rgba(3, 10, 12, " + (0.72 * (1 - light)).toFixed(3) + ")";
        ctx.fillRect(px, py, cellSize + 1, cellSize + 1);
      }
    }
  }
  // Walls drawn as chunky bars with a lit top edge, so corridors read even
  // when the whole board is shrunk into a screenshot thumbnail.
  const wall = Math.max(3, cellSize * 0.16);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const light = lightLevel(state, x, y);
      if (light <= 0) continue;
      const cell = maze.cells[y * maze.cols + x];
      const px = x * cellSize;
      const py = y * cellSize;
      ctx.fillStyle = theme.wall;
      if (cell.walls.n) ctx.fillRect(px - wall / 2, py - wall / 2, cellSize + wall, wall);
      if (cell.walls.s) ctx.fillRect(px - wall / 2, py + cellSize - wall / 2, cellSize + wall, wall);
      if (cell.walls.w) ctx.fillRect(px - wall / 2, py - wall / 2, wall, cellSize + wall);
      if (cell.walls.e) ctx.fillRect(px + cellSize - wall / 2, py - wall / 2, wall, cellSize + wall);
      ctx.fillStyle = theme.wallTop;
      const cap = Math.max(1.5, wall * 0.38);
      if (cell.walls.n) ctx.fillRect(px - wall / 2, py - wall / 2, cellSize + wall, cap);
      if (cell.walls.w) ctx.fillRect(px - wall / 2, py - wall / 2, cap, cellSize + wall);
      if (light < 0.99) {
        ctx.fillStyle = "rgba(3, 10, 12, " + (0.66 * (1 - light)).toFixed(3) + ")";
        if (cell.walls.n) ctx.fillRect(px - wall / 2, py - wall / 2, cellSize + wall, wall);
        if (cell.walls.s) ctx.fillRect(px - wall / 2, py + cellSize - wall / 2, cellSize + wall, wall);
        if (cell.walls.w) ctx.fillRect(px - wall / 2, py - wall / 2, wall, cellSize + wall);
        if (cell.walls.e) ctx.fillRect(px + cellSize - wall / 2, py - wall / 2, wall, cellSize + wall);
      }
    }
  }
}

function drawHintPath(ctx, state, cellSize) {
  if (!state.hintPath || state.hintPath.length < 2) return;
  ctx.save();
  ctx.strokeStyle = "rgba(125, 240, 255, 0.95)";
  ctx.lineWidth = Math.max(3, cellSize * 0.16);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([cellSize * 0.34, cellSize * 0.26]);
  ctx.shadowColor = "rgba(125, 240, 255, 0.9)";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  state.hintPath.forEach((point, index) => {
    const px = (point.x + 0.5) * cellSize;
    const py = (point.y + 0.5) * cellSize;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
}

function drawExit(ctx, state, cellSize, time) {
  const { exit } = state;
  const light = lightLevel(state, exit.x, exit.y);
  if (light <= 0) return;
  const cx = (exit.x + 0.5) * cellSize;
  const cy = (exit.y + 0.5) * cellSize;
  const unlocked = state.shardsCollected >= state.shardsTotal;
  const pulse = 1 + Math.sin(time / 260) * 0.08;
  const radius = cellSize * 0.36 * pulse;
  ctx.save();
  ctx.globalAlpha = Math.max(0.45, light);
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, cellSize * 0.95);
  halo.addColorStop(0, unlocked ? "rgba(45, 255, 196, 0.55)" : "rgba(45, 255, 196, 0.28)");
  halo.addColorStop(1, "rgba(45, 255, 196, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = EXIT_COLOR;
  ctx.lineWidth = Math.max(3, cellSize * 0.11);
  ctx.shadowColor = EXIT_COLOR;
  ctx.shadowBlur = unlocked ? 18 : 9;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = unlocked ? "#eafff6" : "rgba(234, 255, 246, 0.55)";
  ctx.lineWidth = Math.max(2, cellSize * 0.05);
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.62, time / 700, time / 700 + Math.PI * 1.45);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (!unlocked) {
    // Padlock glyph: body plus shackle, readable at thumbnail size.
    const w = cellSize * 0.34;
    const h = cellSize * 0.3;
    ctx.strokeStyle = "#eafff6";
    ctx.lineWidth = Math.max(2, cellSize * 0.06);
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.28, w * 0.3, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#eafff6";
    roundedRect(ctx, cx - w / 2, cy - h * 0.28, w, h, 3);
    ctx.fill();
    ctx.fillStyle = "#06382c";
    ctx.beginPath();
    ctx.arc(cx, cy + h * 0.08, Math.max(2, cellSize * 0.055), 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#eafff6";
    ctx.beginPath();
    const r = cellSize * 0.13;
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4 + time / 900;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const px = cx + Math.cos(angle) * rr;
      const py = cy + Math.sin(angle) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  // Label pill above the portal.
  const label = unlocked ? "EXIT — OPEN" : "EXIT";
  ctx.font = "800 " + Math.max(11, cellSize * 0.34) + "px system-ui, sans-serif";
  const textWidth = ctx.measureText(label).width;
  const pillW = textWidth + 14;
  const pillH = Math.max(16, cellSize * 0.48);
  const pillX = Math.min(Math.max(cx - pillW / 2, 2), state.boardSize - pillW - 2);
  // Near the top edge the pill would clip, so hang it below the portal.
  const pillY =
    cy - cellSize * 0.98 < 2 ? cy + cellSize * 0.62 : cy - cellSize * 0.98;
  ctx.fillStyle = "rgba(4, 40, 32, 0.92)";
  roundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = EXIT_COLOR;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = "#c9ffef";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 1);
  ctx.restore();
}

function drawShard(ctx, state, shard, cellSize, time) {
  if (shard.collected) return;
  const light = lightLevel(state, shard.x, shard.y);
  if (light <= 0) return;
  const cx = (shard.x + 0.5) * cellSize;
  const bob = Math.sin(time / 340 + shard.phase) * cellSize * 0.05;
  const cy = (shard.y + 0.5) * cellSize + bob;
  const r = cellSize * 0.3;
  ctx.save();
  ctx.globalAlpha = Math.max(0.5, light);
  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, cellSize * 0.8);
  halo.addColorStop(0, "rgba(255, 184, 77, 0.5)");
  halo.addColorStop(1, "rgba(255, 184, 77, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = SHARD_COLOR;
  ctx.shadowBlur = 14;
  ctx.fillStyle = SHARD_COLOR;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.68, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.68, cy);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff3d6";
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.55);
  ctx.lineTo(cx + r * 0.34, cy);
  ctx.lineTo(cx, cy + r * 0.55);
  ctx.lineTo(cx - r * 0.34, cy);
  ctx.closePath();
  ctx.fill();
  // Sparkles orbiting the shard.
  ctx.fillStyle = "#ffe9b8";
  for (let i = 0; i < 3; i++) {
    const angle = time / 420 + shard.phase + (i * Math.PI * 2) / 3;
    const sx = cx + Math.cos(angle) * cellSize * 0.42;
    const sy = cy + Math.sin(angle) * cellSize * 0.34;
    const sr = Math.max(1.6, cellSize * 0.045);
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr * 2);
    ctx.lineTo(sx + sr, sy);
    ctx.lineTo(sx, sy + sr * 2);
    ctx.lineTo(sx - sr, sy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawGuard(ctx, state, guard, cellSize, time) {
  const light = lightLevel(state, Math.round(guard.renderX), Math.round(guard.renderY));
  if (light <= 0.05) return;
  const cx = (guard.renderX + 0.5) * cellSize;
  const cy = (guard.renderY + 0.5) * cellSize;
  const r = cellSize * 0.34;
  ctx.save();
  ctx.globalAlpha = Math.max(0.55, light);
  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, cellSize * 0.75);
  halo.addColorStop(0, "rgba(255, 61, 126, 0.4)");
  halo.addColorStop(1, "rgba(255, 61, 126, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, cellSize * 0.75, 0, Math.PI * 2);
  ctx.fill();
  // Spiky wraith body.
  ctx.shadowColor = GUARD_COLOR;
  ctx.shadowBlur = 12;
  ctx.fillStyle = GUARD_COLOR;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 + Math.sin(time / 300 + guard.phase) * 0.12;
    const rr = i % 2 === 0 ? r : r * 0.72;
    const px = cx + Math.cos(angle) * rr;
    const py = cy + Math.sin(angle) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#2b0214";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
  ctx.fill();
  // Eyes track the player.
  const lookX = Math.max(-1, Math.min(1, state.player.renderX - guard.renderX));
  const lookY = Math.max(-1, Math.min(1, state.player.renderY - guard.renderY));
  ctx.fillStyle = "#ffffff";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.26 + lookX * r * 0.1, cy - r * 0.08 + lookY * r * 0.1, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ff3d7e";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.26 + lookX * r * 0.16, cy - r * 0.08 + lookY * r * 0.16, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  if (guard.mode === "chase") {
    ctx.font = "900 " + Math.max(12, cellSize * 0.42) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#8f003c";
    ctx.lineWidth = 3;
    const markY = cy - cellSize * 0.62;
    ctx.strokeText("!", cx, markY);
    ctx.fillText("!", cx, markY);
  }
  ctx.restore();
}

function drawPlayer(ctx, state, cellSize, time) {
  const { player } = state;
  // Trail of fading lantern motes behind the player.
  for (const mote of state.trail) {
    const alpha = Math.max(0, mote.life) * 0.5;
    if (alpha <= 0) continue;
    ctx.fillStyle = "rgba(255, 210, 122, " + alpha.toFixed(3) + ")";
    ctx.beginPath();
    ctx.arc((mote.x + 0.5) * cellSize, (mote.y + 0.5) * cellSize, cellSize * 0.12 * mote.life + 1, 0, Math.PI * 2);
    ctx.fill();
  }
  const cx = (player.renderX + 0.5) * cellSize;
  const cy = (player.renderY + 0.5) * cellSize;
  const flicker = 1 + Math.sin(time / 130) * 0.04 + Math.sin(time / 47) * 0.025;
  const glowRadius = cellSize * (state.lanternRadius + 0.7) * flicker;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, glowRadius);
  glow.addColorStop(0, "rgba(255, 214, 130, 0.34)");
  glow.addColorStop(0.55, "rgba(255, 184, 77, 0.14)");
  glow.addColorStop(1, "rgba(255, 184, 77, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
  ctx.fill();

  const invulnerable = state.now < state.invulnerableUntil;
  ctx.save();
  if (invulnerable && Math.floor(time / 110) % 2 === 0) ctx.globalAlpha = 0.45;
  const r = cellSize * 0.32;
  // Cloak.
  ctx.shadowColor = "rgba(255, 184, 77, 0.9)";
  ctx.shadowBlur = 16;
  ctx.fillStyle = "#f4f7ff";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffb84d";
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.95, Math.PI * 2.05);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();
  // Face.
  const faceX = cx + player.facing.x * r * 0.22;
  const faceY = cy + player.facing.y * r * 0.22;
  ctx.fillStyle = "#173a3a";
  for (const side of [-1, 1]) {
    const perpendicular = { x: -player.facing.y, y: player.facing.x };
    ctx.beginPath();
    ctx.arc(
      faceX + perpendicular.x * side * r * 0.3,
      faceY + perpendicular.y * side * r * 0.3,
      Math.max(1.8, r * 0.13),
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  // Lantern held out front.
  const lanternX = cx + player.facing.x * r * 1.25;
  const lanternY = cy + player.facing.y * r * 1.25 + Math.sin(time / 220) * 1.5;
  ctx.strokeStyle = "#8a5a1d";
  ctx.lineWidth = Math.max(2, cellSize * 0.05);
  ctx.beginPath();
  ctx.moveTo(cx + player.facing.x * r * 0.7, cy + player.facing.y * r * 0.7);
  ctx.lineTo(lanternX, lanternY - r * 0.32);
  ctx.stroke();
  ctx.shadowColor = "#ffd27a";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#ffd27a";
  roundedRect(ctx, lanternX - r * 0.3, lanternY - r * 0.34, r * 0.6, r * 0.72, 3);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff8e1";
  roundedRect(ctx, lanternX - r * 0.16, lanternY - r * 0.2, r * 0.32, r * 0.44, 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, state, cellSize) {
  for (const particle of state.particles) {
    const alpha = Math.max(0, Math.min(1, particle.life));
    ctx.fillStyle = particle.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(particle.x * cellSize, particle.y * cellSize, particle.size * cellSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Compass arrow pinned near the board edge, pointing at the current goal:
// nearest uncollected shard while the exit is locked, then the exit itself.
function drawCompass(ctx, state, cellSize) {
  if (!state.compassTarget) return;
  const size = state.boardSize;
  const fromX = (state.player.renderX + 0.5) * cellSize;
  const fromY = (state.player.renderY + 0.5) * cellSize;
  const toX = (state.compassTarget.x + 0.5) * cellSize;
  const toY = (state.compassTarget.y + 0.5) * cellSize;
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const margin = 30;
  const arrowX = Math.min(Math.max(fromX + Math.cos(angle) * cellSize * 2.1, margin), size - margin);
  const arrowY = Math.min(Math.max(fromY + Math.sin(angle) * cellSize * 2.1, margin), size - margin);
  ctx.save();
  ctx.translate(arrowX, arrowY);
  ctx.rotate(angle);
  ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
  ctx.shadowBlur = 6;
  ctx.fillStyle = state.compassTarget.kind === "exit" ? EXIT_COLOR : SHARD_COLOR;
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-9, -10);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(4, 24, 24, 0.9)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function drawBoard(ctx, state) {
  const size = state.boardSize;
  const cellSize = size / state.maze.cols;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#050d0f";
  ctx.fillRect(0, 0, size, size);
  drawFloorAndWalls(ctx, state, cellSize);
  drawHintPath(ctx, state, cellSize);
  drawExit(ctx, state, cellSize, state.now);
  for (const shard of state.shards) drawShard(ctx, state, shard, cellSize, state.now);
  for (const guard of state.guards) drawGuard(ctx, state, guard, cellSize, state.now);
  drawPlayer(ctx, state, cellSize, state.now);
  drawParticles(ctx, state, cellSize);
  drawCompass(ctx, state, cellSize);
  // Vignette to deepen the fog at the corners.
  const vignette = ctx.createRadialGradient(size / 2, size / 2, size * 0.42, size / 2, size / 2, size * 0.78);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.42)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);
}

export function drawMinimap(ctx, state) {
  const size = state.minimapSize;
  const { maze } = state;
  const cellW = size / maze.cols;
  const cellH = size / maze.rows;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#071619";
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored.has(key(x, y))) continue;
      const cell = maze.cells[y * maze.cols + x];
      ctx.fillStyle = "#2b6b66";
      ctx.fillRect(x * cellW + 0.5, y * cellH + 0.5, cellW - 1, cellH - 1);
      ctx.fillStyle = "#9adfd2";
      // Brighten the openings so corridors read as a connected map.
      if (!cell.walls.n) ctx.fillRect(x * cellW + cellW * 0.32, y * cellH, cellW * 0.36, cellH * 0.4);
      if (!cell.walls.s) ctx.fillRect(x * cellW + cellW * 0.32, y * cellH + cellH * 0.6, cellW * 0.36, cellH * 0.4);
      if (!cell.walls.w) ctx.fillRect(x * cellW, y * cellH + cellH * 0.32, cellW * 0.4, cellH * 0.36);
      if (!cell.walls.e) ctx.fillRect(x * cellW + cellW * 0.6, y * cellH + cellH * 0.32, cellW * 0.4, cellH * 0.36);
    }
  }
  // Shards only appear once their cell has been explored.
  for (const shard of state.shards) {
    if (shard.collected || !state.explored.has(key(shard.x, shard.y))) continue;
    const cx = (shard.x + 0.5) * cellW;
    const cy = (shard.y + 0.5) * cellH;
    const r = Math.max(3.5, cellW * 0.34);
    ctx.fillStyle = SHARD_COLOR;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.7, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.7, cy);
    ctx.closePath();
    ctx.fill();
  }
  // Exit: always faintly marked with a star + ring, bright once explored.
  const exitSeen = state.explored.has(key(state.exit.x, state.exit.y));
  const ex = (state.exit.x + 0.5) * cellW;
  const ey = (state.exit.y + 0.5) * cellH;
  ctx.save();
  ctx.globalAlpha = exitSeen ? 1 : 0.75;
  ctx.strokeStyle = EXIT_COLOR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ex, ey, Math.max(6, cellW * 0.55), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = EXIT_COLOR;
  ctx.beginPath();
  const starR = Math.max(4.5, cellW * 0.42);
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? starR : starR * 0.45;
    const px = ex + Math.cos(angle) * rr;
    const py = ey + Math.sin(angle) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.font = "800 10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#c9ffef";
  const labelY = ey > size - 22 ? ey - Math.max(10, cellH * 0.8) : ey + Math.max(16, cellH * 1.05);
  ctx.fillText("EXIT", Math.min(Math.max(ex, 16), size - 16), labelY);
  // Guards show only when explored nearby — no free radar.
  for (const guard of state.guards) {
    const gx = Math.round(guard.renderX);
    const gy = Math.round(guard.renderY);
    if (!state.explored.has(key(gx, gy))) continue;
    ctx.fillStyle = GUARD_COLOR;
    ctx.beginPath();
    ctx.arc((guard.renderX + 0.5) * cellW, (guard.renderY + 0.5) * cellH, Math.max(3, cellW * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  // Player: white dot with amber ring.
  const px = (state.player.renderX + 0.5) * cellW;
  const py = (state.player.renderY + 0.5) * cellH;
  ctx.strokeStyle = SHARD_COLOR;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(5.5, cellW * 0.5), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3.2, cellW * 0.3), 0, Math.PI * 2);
  ctx.fill();
}
