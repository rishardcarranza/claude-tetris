'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - azul pálido
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const POWERUPS = ['bomb', 'ray', 'tint', 'gravity', 'freeze'];
const POWERUP_ICONS = { bomb: '💣', ray: '⚡', tint: '🎨', gravity: '⬇', freeze: '❄' };
const POWERUP_COLOR = '#e0e0e0';
const POWERUP_EVERY = 10;
const FREEZE_MS = 5000;

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');

const themeToggle = document.getElementById('theme-toggle');
const themeText = document.getElementById('theme-text');
const themeColors = { grid: '#22222e', highlight: 'rgba(255,255,255,0.12)' };

function applyTheme(theme) {
  const light = theme === 'light';
  if (light) document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  themeToggle.checked = light;
  themeText.textContent = light ? 'Claro' : 'Oscuro';
  const styles = getComputedStyle(document.documentElement);
  themeColors.grid = styles.getPropertyValue('--grid').trim();
  themeColors.highlight = styles.getPropertyValue('--highlight').trim();
  if (typeof current !== 'undefined' && current) {
    draw();
    drawNext();
  }
}

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let powerupPending, linesAtLastPowerup, freezeUntil;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  if (powerupPending) {
    powerupPending = false;
    linesAtLastPowerup = lines;
    const kind = POWERUPS[Math.floor(Math.random() * POWERUPS.length)];
    return { type: 'powerup', kind, shape: [[8]], x: Math.floor(COLS / 2), y: 0 };
  }
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    if (Math.floor(lines / POWERUP_EVERY) > Math.floor(linesAtLastPowerup / POWERUP_EVERY)) {
      powerupPending = true;
    }
    updateHUD();
  }
}

function applyGravity() {
  for (let c = 0; c < COLS; c++) {
    const col = [];
    for (let r = 0; r < ROWS; r++) if (board[r][c]) col.push(board[r][c]);
    for (let r = 0; r < ROWS; r++) board[r][c] = 0;
    for (let i = 0; i < col.length; i++) board[ROWS - col.length + i][c] = col[i];
  }
}

function applyPowerup(kind, x, y) {
  if (kind === 'bomb') {
    for (let r = y - 1; r <= y + 1; r++)
      for (let c = x - 1; c <= x + 1; c++)
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS) board[r][c] = 0;
    applyGravity();
    clearLines();
  } else if (kind === 'ray') {
    if (y >= 0 && y < ROWS) for (let c = 0; c < COLS; c++) board[y][c] = 0;
    if (x >= 0 && x < COLS) for (let r = 0; r < ROWS; r++) board[r][x] = 0;
    applyGravity();
    clearLines();
  } else if (kind === 'tint') {
    const present = new Set();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (board[r][c]) present.add(board[r][c]);
    if (present.size) {
      const arr = [...present];
      const target = arr[Math.floor(Math.random() * arr.length)];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (board[r][c] === target) board[r][c] = 0;
      applyGravity();
      clearLines();
    }
  } else if (kind === 'gravity') {
    applyGravity();
    clearLines();
  } else if (kind === 'freeze') {
    freezeUntil = performance.now() + FREEZE_MS;
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  if (current.type === 'powerup') {
    applyPowerup(current.kind, current.x, current.y);
    spawn();
    return;
  }
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
    return;
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const skin = activeSkinObj;
  const palette = skin.colors || COLORS;
  const color = colorIndex === 8 ? POWERUP_COLOR : palette[colorIndex];
  context.globalAlpha = alpha ?? 1;
  const px = x * size + 1;
  const py = y * size + 1;
  const ps = size - 2;

  if (skin.drawMode === 'glow') {
    context.shadowBlur = 12;
    context.shadowColor = color;
    context.fillStyle = color;
    context.fillRect(px, py, ps, ps);
    context.shadowBlur = 0;
    context.shadowColor = 'transparent';
    context.fillStyle = 'rgba(255,255,255,0.25)';
    context.fillRect(px, py, ps, 4);
  } else if (skin.drawMode === 'rounded') {
    context.fillStyle = color;
    // simular bordes redondeados con rectángulo central + barras laterales
    const r = Math.max(2, Math.floor(size * 0.18));
    context.fillRect(px + r, py, ps - 2 * r, ps);
    context.fillRect(px, py + r, ps, ps - 2 * r);
    context.fillRect(px + 1, py + 1, r + 1, r + 1);
    context.fillRect(px + ps - r - 2, py + 1, r + 1, r + 1);
    context.fillRect(px + 1, py + ps - r - 2, r + 1, r + 1);
    context.fillRect(px + ps - r - 2, py + ps - r - 2, r + 1, r + 1);
    context.fillStyle = 'rgba(255,255,255,0.35)';
    context.fillRect(px + r, py, ps - 2 * r, 3);
  } else if (skin.drawMode === 'pixel') {
    context.fillStyle = color;
    context.fillRect(px, py, ps, ps);
    // grilla 3x3 de píxeles para textura
    const cell = ps / 3;
    const dark = 'rgba(0,0,0,0.25)';
    const light = 'rgba(255,255,255,0.25)';
    const pattern = [
      [light, 0, dark],
      [0, light, 0],
      [dark, 0, light],
    ];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const t = pattern[r][c];
        if (!t) continue;
        context.fillStyle = t;
        context.fillRect(px + c * cell, py + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
  } else {
    // flat (retro) — comportamiento original
    context.fillStyle = color;
    context.fillRect(px, py, ps, ps);
    context.fillStyle = themeColors.highlight;
    context.fillRect(px, py, ps, 4);
  }

  context.globalAlpha = 1;
}

function drawPowerupIcon(context, x, y, size, kind) {
  context.font = `${Math.floor(size * 0.75)}px serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(POWERUP_ICONS[kind], (x + 0.5) * size, (y + 0.5) * size);
}

function drawGrid() {
  ctx.strokeStyle = themeColors.grid;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost (no se dibuja para power-ups)
  if (current.type !== 'powerup') {
    const gy = ghostY();
    for (let r = 0; r < current.shape.length; r++)
      for (let c = 0; c < current.shape[r].length; c++)
        if (current.shape[r][c])
          drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
  }

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);

  if (current.type === 'powerup') {
    drawPowerupIcon(ctx, current.x, current.y, BLOCK, current.kind);
  }
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
  if (next.type === 'powerup') {
    drawPowerupIcon(nextCtx, offX, offY, NB, next.kind);
  }
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  if (gameOver) return;
  const dt = ts - lastTime;
  lastTime = ts;
  if (ts >= freezeUntil) {
    dropAccum += dt;
    if (dropAccum >= dropInterval) {
      dropAccum = 0;
      if (!collide(current.shape, current.x, current.y + 1)) {
        current.y++;
      } else {
        lockPiece();
      }
    }
  } else {
    dropAccum = 0;
  }
  draw();
  if (!gameOver) animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  powerupPending = false;
  linesAtLastPowerup = 0;
  freezeUntil = 0;
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

themeToggle.addEventListener('change', () => {
  const theme = themeToggle.checked ? 'light' : 'dark';
  try { localStorage.setItem('theme', theme); } catch (e) {}
  applyTheme(theme);
  themeToggle.blur(); // evita que Space/flechas afecten al switch
});

let savedTheme = 'dark';
try { savedTheme = localStorage.getItem('theme') === 'light' ? 'light' : 'dark'; } catch (e) {}
applyTheme(savedTheme);

// ---- Skins / Temas visuales ----
const SKINS = {
  retro: {
    colors: [null, '#4dd0e1', '#ffd54f', '#ba68c8', '#81c784', '#e57373', '#90caf9', '#ffb74d'],
    bgCanvas: '',
    drawMode: 'flat',
  },
  neon: {
    colors: [null, '#00ffff', '#ffff00', '#ff00ff', '#39ff14', '#ff3860', '#2979ff', '#ff9100'],
    bgCanvas: '#000000',
    drawMode: 'glow',
  },
  pastel: {
    colors: [null, '#b3e5fc', '#fff9c4', '#e1bee7', '#c8e6c9', '#ffcdd2', '#bbdefb', '#ffe0b2'],
    bgCanvas: '#fff7fb',
    drawMode: 'rounded',
  },
  pixel: {
    colors: [null, '#2ec4b6', '#ffbf00', '#8338ec', '#52b788', '#d00000', '#3a86ff', '#fb8500'],
    bgCanvas: '#1b1b2a',
    drawMode: 'pixel',
  },
};

let activeSkin = 'retro';
let activeSkinObj = SKINS.retro;
const skinSelect = document.getElementById('skin-select');

function applySkin(skinName) {
  if (!SKINS[skinName]) skinName = 'retro';
  activeSkin = skinName;
  activeSkinObj = SKINS[skinName];
  try { localStorage.setItem('skin', skinName); } catch (e) {}
  const bg = SKINS[skinName].bgCanvas;
  if (bg) {
    canvas.style.background = bg;
    nextCanvas.style.background = bg;
  } else {
    canvas.style.background = '';
    nextCanvas.style.background = '';
  }
  if (skinSelect) skinSelect.value = skinName;
  if (typeof current !== 'undefined' && current) {
    draw();
    drawNext();
  }
}

if (skinSelect) {
  skinSelect.addEventListener('change', () => {
    applySkin(skinSelect.value);
    skinSelect.blur();
  });
}

let savedSkin = 'retro';
try { savedSkin = localStorage.getItem('skin') || 'retro'; } catch (e) {}
applySkin(savedSkin);

init();
