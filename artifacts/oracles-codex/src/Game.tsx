import { useEffect, useRef, useState } from "react";

const CW = 860;
const CH = 520;
const WORLD_W = 1920;
const WORLD_H = 1344;
const TILE = 32;
const COLS = Math.ceil(WORLD_W / TILE);
const ROWS = Math.ceil(WORLD_H / TILE);

// ── Colours ──────────────────────────────────────────────────────────────────
const C = {
  floor: ["#1a1720", "#161320", "#1e1a28"],
  crack: "#0d0b12",
  wallTop: "#0d0b10",
  gold: "#c9a84c",
  cream: "#e8e0d0",
  hpRed: "#7a0000",
  hpFill: "#c00020",
  hpBorder: "#3a0010",
  armorBody: "#263040",
  armorDark: "#182030",
  visor: "#102040",
  swordGold: "#c9a84c",
  slash: "rgba(220,220,255,0.85)",
  batBody: "#2d1840",
  batWing: "#3d2050",
  goblinBody: "#1d3a10",
  goblinEye: "#ffee44",
  skelBone: "#d8d4b8",
  skelDark: "#b0ac90",
  ogreBody: "#3a2810",
  ogreSkin: "#5a3c18",
  dragonBody: "#4a0808",
  dragonScale: "#350606",
  dragonFire: "#ff8822",
  fireGlow: "#ffcc00",
  soulOrb: "#8844cc",
  soulGlow: "#cc88ff",
};

// ── Pre-generated tile map ────────────────────────────────────────────────────
function makeTileMap(): number[] {
  const map: number[] = new Array(COLS * ROWS).fill(0);
  const rng = (seed: number) => { let s = seed; return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 0xffffffff; }; };
  const r = rng(0xdeadbeef);
  for (let i = 0; i < map.length; i++) {
    const v = r();
    map[i] = v < 0.08 ? 2 : v < 0.18 ? 1 : 0;
  }
  return map;
}
const TILE_MAP = makeTileMap();

// ── Wave definitions ─────────────────────────────────────────────────────────
type EType = "bat" | "goblin" | "skeleton" | "ogre" | "dragon";
interface SpawnDef { type: EType; count: number }
const WAVES: SpawnDef[][] = [
  [{ type: "bat", count: 3 }, { type: "goblin", count: 2 }],
  [{ type: "bat", count: 4 }, { type: "goblin", count: 3 }, { type: "skeleton", count: 2 }],
  [{ type: "goblin", count: 3 }, { type: "skeleton", count: 3 }, { type: "ogre", count: 2 }],
  [{ type: "skeleton", count: 4 }, { type: "ogre", count: 2 }, { type: "dragon", count: 1 }],
  [{ type: "ogre", count: 3 }, { type: "skeleton", count: 5 }, { type: "dragon", count: 2 }],
];

// ── Enemy stats ───────────────────────────────────────────────────────────────
const ESTATS: Record<EType, { hp: number; spd: number; dmg: number; aggroR: number; souls: number; size: number }> = {
  bat:      { hp: 22,  spd: 2.4, dmg: 6,  aggroR: 320, souls: 5,   size: 12 },
  goblin:   { hp: 38,  spd: 2.0, dmg: 10, aggroR: 280, souls: 10,  size: 14 },
  skeleton: { hp: 55,  spd: 1.3, dmg: 14, aggroR: 360, souls: 20,  size: 15 },
  ogre:     { hp: 160, spd: 0.9, dmg: 25, aggroR: 220, souls: 50,  size: 22 },
  dragon:   { hp: 260, spd: 0.7, dmg: 20, aggroR: 400, souls: 100, size: 28 },
};

// ── Interfaces ────────────────────────────────────────────────────────────────
interface V { x: number; y: number }
interface Player {
  x: number; y: number; vx: number; vy: number;
  hp: number; maxHp: number;
  facing: number;          // angle in radians
  attackTimer: number;     // > 0 while attacking (counts down)
  attackCooldown: number;  // > 0 while cooling down
  iframes: number;         // invincibility frames
  souls: number;
  chargeTimer: number;
}
interface Enemy {
  id: number; type: EType;
  x: number; y: number; vx: number; vy: number;
  hp: number; maxHp: number;
  state: "wander" | "chase" | "charge" | "fire";
  stateTimer: number;
  wobble: number;
  fireTimer: number;
  chargeDir: V;
  iframes: number;
}
interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number;
  r: number; color: string;
  type: "slash" | "hit" | "fire" | "ember";
}
interface Projectile { x: number; y: number; vx: number; vy: number; life: number; }
interface SoulOrb { x: number; y: number; vy: number; life: number; alpha: number; }
interface Ember { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; }

interface GameState {
  mode: "title" | "playing" | "waveclear" | "gameover" | "victory";
  player: Player;
  enemies: Enemy[];
  particles: Particle[];
  projectiles: Projectile[];
  orbs: SoulOrb[];
  embers: Ember[];
  wave: number;
  waveTimer: number;
  camera: V;
  keys: Set<string>;
  mouseWx: number; mouseWy: number;
  time: number;
  eidSeq: number;
}

let _eid = 0;
function mkEnemy(type: EType, x: number, y: number, id: number): Enemy {
  const s = ESTATS[type];
  return {
    id, type, x, y, vx: 0, vy: 0,
    hp: s.hp, maxHp: s.hp,
    state: "wander", stateTimer: 60 + Math.random() * 120,
    wobble: Math.random() * Math.PI * 2,
    fireTimer: 0, chargeDir: { x: 0, y: 0 }, iframes: 0,
  };
}

function spawnWave(state: GameState, waveIdx: number) {
  const defs = WAVES[Math.min(waveIdx, WAVES.length - 1)];
  const px = state.player.x; const py = state.player.y;
  for (const def of defs) {
    for (let i = 0; i < def.count; i++) {
      let ex: number, ey: number;
      const minD = 350;
      do {
        ex = 80 + Math.random() * (WORLD_W - 160);
        ey = 80 + Math.random() * (WORLD_H - 160);
      } while (Math.hypot(ex - px, ey - py) < minD);
      state.enemies.push(mkEnemy(def.type, ex, ey, ++state.eidSeq));
    }
  }
}

function mkPlayer(): Player {
  return {
    x: WORLD_W / 2, y: WORLD_H / 2,
    vx: 0, vy: 0, hp: 100, maxHp: 100,
    facing: 0, attackTimer: 0, attackCooldown: 0, iframes: 0,
    souls: 0, chargeTimer: 0,
  };
}

function mkState(): GameState {
  return {
    mode: "title",
    player: mkPlayer(),
    enemies: [], particles: [], projectiles: [], orbs: [], embers: [],
    wave: 1, waveTimer: 0,
    camera: { x: WORLD_W / 2 - CW / 2, y: WORLD_H / 2 - CH / 2 },
    keys: new Set(),
    mouseWx: WORLD_W / 2, mouseWy: WORLD_H / 2,
    time: 0, eidSeq: 0,
  };
}

// ── Utility ───────────────────────────────────────────────────────────────────
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }
function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }
function dist(a: V, b: V) { return Math.hypot(a.x - b.x, a.y - b.y); }
function rng() { return Math.random(); }

// ── Sprite drawing ────────────────────────────────────────────────────────────
function drawKnight(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number, attackTimer: number, iframes: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.ellipse(0, 10, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  // Body
  ctx.fillStyle = C.armorBody;
  ctx.fillRect(-8, -10, 16, 20);
  // Legs
  ctx.fillStyle = C.armorDark;
  ctx.fillRect(-7, 8, 6, 8);
  ctx.fillRect(1, 8, 6, 8);
  // Pauldrons
  ctx.fillStyle = C.armorBody;
  ctx.fillRect(-11, -10, 5, 7);
  ctx.fillRect(6, -10, 5, 7);
  // Gold trim
  ctx.fillStyle = C.swordGold;
  ctx.fillRect(-8, -3, 16, 2);
  ctx.fillRect(-8, 3, 16, 2);
  // Helmet
  ctx.fillStyle = C.armorBody;
  ctx.fillRect(-7, -22, 14, 14);
  ctx.fillStyle = C.armorDark;
  ctx.fillRect(-7, -22, 14, 4); // top
  ctx.fillStyle = C.visor;
  ctx.fillRect(-5, -16, 10, 5); // visor
  // Gold visor stripe
  ctx.fillStyle = C.swordGold;
  ctx.fillRect(-5, -12, 10, 1);
  // Sword
  const swingProgress = attackTimer > 0 ? (1 - attackTimer / 20) : 0;
  const swingAngle = facing - Math.PI / 2 + (attackTimer > 0 ? (swingProgress - 0.5) * 2.0 : 0);
  ctx.save();
  ctx.rotate(swingAngle);
  ctx.fillStyle = "#888";
  ctx.fillRect(-1, -45, 2, 18);
  ctx.fillStyle = C.swordGold;
  ctx.fillRect(-4, -28, 8, 3);
  ctx.fillRect(-1, -27, 2, 2);
  if (attackTimer > 0) {
    ctx.fillStyle = `rgba(200,200,255,${0.5 * (attackTimer / 20)})`;
    ctx.fillRect(-1, -45, 2, 18);
  }
  ctx.restore();
  // Slash arc
  if (attackTimer > 10) {
    const arcFrac = (attackTimer - 10) / 10;
    ctx.save();
    ctx.rotate(facing - Math.PI / 2);
    ctx.strokeStyle = `rgba(220,230,255,${0.8 * arcFrac})`;
    ctx.lineWidth = 4;
    ctx.shadowColor = "#aaddff";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 0, 55, -0.9, 0.9);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawBat(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const flap = Math.sin(t * 0.3) * 8;
  // Wings
  ctx.fillStyle = C.batWing;
  ctx.beginPath(); ctx.ellipse(-14, flap * 0.5, 12, 5, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(14, flap * 0.5, 12, 5, 0.4, 0, Math.PI * 2); ctx.fill();
  // Body
  ctx.fillStyle = C.batBody;
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Eyes
  ctx.fillStyle = "#ff2222";
  ctx.fillRect(-4, -2, 2, 2);
  ctx.fillRect(2, -2, 2, 2);
  ctx.restore();
}

function drawGoblin(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const bob = Math.sin(t * 0.25) * 2;
  ctx.translate(0, bob);
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath(); ctx.ellipse(0, 12, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  // Legs
  ctx.fillStyle = C.goblinBody;
  ctx.fillRect(-5, 4, 4, 8);
  ctx.fillRect(1, 4, 4, 8);
  // Body
  ctx.fillStyle = C.goblinBody;
  ctx.fillRect(-7, -8, 14, 14);
  // Head
  ctx.beginPath(); ctx.arc(0, -14, 8, 0, Math.PI * 2); ctx.fill();
  // Ears
  ctx.beginPath(); ctx.moveTo(-8, -18); ctx.lineTo(-14, -24); ctx.lineTo(-6, -14); ctx.fill();
  ctx.beginPath(); ctx.moveTo(8, -18); ctx.lineTo(14, -24); ctx.lineTo(6, -14); ctx.fill();
  // Eyes
  ctx.fillStyle = C.goblinEye;
  ctx.beginPath(); ctx.arc(-3, -16, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -16, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.arc(-3, -16, 1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -16, 1, 0, Math.PI * 2); ctx.fill();
  // Knife
  ctx.fillStyle = "#888";
  ctx.fillRect(7, -6, 2, 10);
  ctx.restore();
}

function drawSkeleton(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const walk = Math.sin(t * 0.2) * 3;
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath(); ctx.ellipse(0, 13, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  // Legs
  ctx.fillStyle = C.skelBone;
  ctx.fillRect(-5, 6, 3, 10 + walk);
  ctx.fillRect(2, 6, 3, 10 - walk);
  // Spine
  ctx.fillRect(-2, -10, 4, 18);
  // Ribs
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(-7, -8 + i * 4, 14, 2);
  }
  // Arms
  ctx.fillRect(-10, -8, 3, 12 + walk);
  ctx.fillRect(7, -8, 3, 12 - walk);
  // Skull
  ctx.fillStyle = C.skelBone;
  ctx.beginPath(); ctx.arc(0, -18, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.skelDark;
  ctx.fillRect(-5, -18, 3, 4);
  ctx.fillRect(2, -18, 3, 4);
  // Jaw
  ctx.fillStyle = C.skelBone;
  ctx.fillRect(-5, -12, 10, 3);
  ctx.fillStyle = C.crack;
  for (let i = 0; i < 4; i++) ctx.fillRect(-4 + i * 3, -12, 1, 3);
  // Sword
  ctx.fillStyle = "#999";
  ctx.fillRect(10, -18, 2, 22);
  ctx.fillStyle = C.swordGold;
  ctx.fillRect(7, -10, 8, 2);
  ctx.restore();
}

function drawOgre(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const lurch = Math.sin(t * 0.15) * 3;
  ctx.translate(0, lurch);
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath(); ctx.ellipse(0, 18, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Legs
  ctx.fillStyle = C.ogreBody;
  ctx.fillRect(-10, 10, 8, 14);
  ctx.fillRect(2, 10, 8, 14);
  // Body
  ctx.fillStyle = C.ogreSkin;
  ctx.fillRect(-15, -14, 30, 26);
  // Arms
  ctx.fillRect(-22, -14, 8, 20);
  ctx.fillRect(14, -14, 8, 20);
  // Fists
  ctx.fillStyle = C.ogreBody;
  ctx.beginPath(); ctx.arc(-18, 6, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(18, 6, 6, 0, Math.PI * 2); ctx.fill();
  // Head
  ctx.fillStyle = C.ogreSkin;
  ctx.beginPath(); ctx.arc(0, -22, 14, 0, Math.PI * 2); ctx.fill();
  // Horns
  ctx.fillStyle = C.ogreBody;
  ctx.beginPath(); ctx.moveTo(-8, -32); ctx.lineTo(-12, -44); ctx.lineTo(-4, -32); ctx.fill();
  ctx.beginPath(); ctx.moveTo(8, -32); ctx.lineTo(12, -44); ctx.lineTo(4, -32); ctx.fill();
  // Eyes
  ctx.fillStyle = "#ff4400";
  ctx.beginPath(); ctx.arc(-5, -24, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5, -24, 3, 0, Math.PI * 2); ctx.fill();
  // Mouth
  ctx.fillStyle = C.ogreBody;
  ctx.fillRect(-8, -14, 16, 4);
  ctx.fillStyle = "#f0e080";
  ctx.fillRect(-7, -14, 3, 3);
  ctx.fillRect(4, -14, 3, 3);
  ctx.restore();
}

function drawDragon(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const flap = Math.sin(t * 0.18) * 10;
  // Wings
  ctx.fillStyle = C.dragonBody;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(-50, -40 + flap);
  ctx.lineTo(-40, 0);
  ctx.lineTo(-20, -5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(50, -40 + flap);
  ctx.lineTo(40, 0);
  ctx.lineTo(20, -5);
  ctx.fill();
  // Wing membranes darker shade
  ctx.fillStyle = C.dragonScale;
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(-30, -30 + flap); ctx.lineTo(-20, 0); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(30, -30 + flap); ctx.lineTo(20, 0); ctx.fill();
  // Tail
  ctx.strokeStyle = C.dragonBody;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.quadraticCurveTo(30 + Math.sin(t * 0.1) * 10, 40, 20, 60);
  ctx.stroke();
  // Body
  ctx.fillStyle = C.dragonBody;
  ctx.beginPath(); ctx.ellipse(0, 6, 20, 16, 0, 0, Math.PI * 2); ctx.fill();
  // Belly
  ctx.fillStyle = "#6a1010";
  ctx.beginPath(); ctx.ellipse(0, 10, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  // Neck + head
  ctx.fillStyle = C.dragonBody;
  ctx.fillRect(-8, -22, 16, 16);
  ctx.beginPath(); ctx.ellipse(0, -28, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  // Snout
  ctx.beginPath(); ctx.ellipse(0, -34, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Eyes
  ctx.fillStyle = "#ffcc00";
  ctx.beginPath(); ctx.arc(-5, -30, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5, -30, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#000";
  ctx.fillRect(-6, -31, 2, 4);
  ctx.fillRect(4, -31, 2, 4);
  // Horns
  ctx.fillStyle = "#a0200a";
  ctx.beginPath(); ctx.moveTo(-6, -36); ctx.lineTo(-10, -50); ctx.lineTo(-2, -37); ctx.fill();
  ctx.beginPath(); ctx.moveTo(6, -36); ctx.lineTo(10, -50); ctx.lineTo(2, -37); ctx.fill();
  // Teeth/fire hint
  ctx.fillStyle = C.dragonFire;
  ctx.fillRect(-3, -34, 2, 3);
  ctx.fillRect(1, -34, 2, 3);
  ctx.restore();
}

// ── Background tile renderer ─────────────────────────────────────────────────
function drawBackground(ctx: CanvasRenderingContext2D, camX: number, camY: number) {
  const startCol = Math.max(0, Math.floor(camX / TILE));
  const endCol = Math.min(COLS - 1, Math.ceil((camX + CW) / TILE));
  const startRow = Math.max(0, Math.floor(camY / TILE));
  const endRow = Math.min(ROWS - 1, Math.ceil((camY + CH) / TILE));

  for (let row = startRow; row <= endRow; row++) {
    for (let col = startCol; col <= endCol; col++) {
      const tx = col * TILE - camX;
      const ty = row * TILE - camY;
      const tile = TILE_MAP[row * COLS + col] ?? 0;
      ctx.fillStyle = C.floor[tile % C.floor.length];
      ctx.fillRect(tx, ty, TILE, TILE);
      if (tile === 1) {
        ctx.strokeStyle = C.crack;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tx + 4, ty + 4);
        ctx.lineTo(tx + 14, ty + 18);
        ctx.lineTo(tx + 20, ty + 12);
        ctx.stroke();
      }
      if (tile === 2) {
        ctx.strokeStyle = C.crack;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(tx + 8, ty + 6);
        ctx.lineTo(tx + 22, ty + 22);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tx + 20, ty + 8);
        ctx.lineTo(tx + 10, ty + 24);
        ctx.stroke();
      }
      // Subtle grid lines
      ctx.strokeStyle = "rgba(0,0,0,0.18)";
      ctx.lineWidth = 0.5;
      ctx.strokeRect(tx, ty, TILE, TILE);
    }
  }
}

// ── HUD ──────────────────────────────────────────────────────────────────────
function drawHUD(ctx: CanvasRenderingContext2D, player: Player, wave: number, totalWaves: number) {
  // HP bar
  const bx = 16, by = 16, bw = 200, bh = 22;
  ctx.fillStyle = "#0a0508";
  ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
  ctx.fillStyle = C.hpBorder;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = C.hpRed;
  ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
  const hpPct = Math.max(0, player.hp / player.maxHp);
  const hpGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
  hpGrad.addColorStop(0, "#e02040");
  hpGrad.addColorStop(1, "#8b0020");
  ctx.fillStyle = hpGrad;
  ctx.fillRect(bx + 1, by + 1, (bw - 2) * hpPct, bh - 2);
  // HP border inner glow
  ctx.strokeStyle = "#550015";
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, by, bw, bh);
  // HP text
  ctx.fillStyle = "#ffe8e8";
  ctx.font = "bold 11px 'Cinzel Decorative', serif";
  ctx.textAlign = "left";
  ctx.fillText(`${Math.max(0, player.hp)} / ${player.maxHp}`, bx + 6, by + 15);
  // Label
  ctx.fillStyle = C.gold;
  ctx.font = "9px 'Cinzel Decorative', serif";
  ctx.fillText("VITALITY", bx + bw + 8, by + 15);

  // Souls counter
  ctx.fillStyle = C.soulGlow;
  ctx.font = "bold 14px 'Cinzel Decorative', serif";
  ctx.textAlign = "right";
  ctx.shadowColor = C.soulGlow;
  ctx.shadowBlur = 10;
  ctx.fillText(`⬡ ${player.souls}`, CW - 16, 32);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(180,140,255,0.5)";
  ctx.font = "9px 'Cinzel Decorative', serif";
  ctx.fillText("SOULS", CW - 16, 46);

  // Wave counter
  ctx.textAlign = "center";
  ctx.fillStyle = C.gold;
  ctx.shadowColor = C.gold;
  ctx.shadowBlur = 8;
  ctx.font = "11px 'Cinzel Decorative', serif";
  ctx.fillText(`WAVE  ${wave} / ${totalWaves}`, CW / 2, 28);
  ctx.shadowBlur = 0;
}

// ── Enemy HP bars ─────────────────────────────────────────────────────────────
function drawEnemyHpBar(ctx: CanvasRenderingContext2D, e: Enemy, camX: number, camY: number) {
  const sx = e.x - camX;
  const sy = e.y - camY;
  const size = ESTATS[e.type].size;
  const bx = sx - 20; const by = sy - size - 14;
  const bw = 40; const bh = 5;
  if (e.hp >= e.maxHp) return;
  ctx.fillStyle = "#1a0008";
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = "#cc0020";
  ctx.fillRect(bx, by, bw * (e.hp / e.maxHp), bh);
  ctx.strokeStyle = "#440010";
  ctx.lineWidth = 0.5;
  ctx.strokeRect(bx, by, bw, bh);
}

// ── Torchlight + Vignette ─────────────────────────────────────────────────────
function drawTorchlight(ctx: CanvasRenderingContext2D, px: number, py: number, camX: number, camY: number, t: number) {
  const sx = px - camX; const sy = py - camY;
  const pulse = Math.sin(t * 0.06) * 18 + Math.sin(t * 0.11) * 10;
  const innerR = 110 + pulse;
  const outerR = 340 + pulse * 0.5;
  const grad = ctx.createRadialGradient(sx, sy, innerR * 0.2, sx, sy, outerR);
  grad.addColorStop(0, "rgba(255,200,100,0.0)");
  grad.addColorStop(0.4, "rgba(255,180,80,0.08)");
  grad.addColorStop(0.7, "rgba(20,10,30,0.55)");
  grad.addColorStop(1, "rgba(5,3,10,0.93)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CW, CH);
}

function drawVignette(ctx: CanvasRenderingContext2D) {
  const grad = ctx.createRadialGradient(CW / 2, CH / 2, CH * 0.2, CW / 2, CH / 2, CW * 0.8);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.72)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CW, CH);
}

// ── Title screen ──────────────────────────────────────────────────────────────
function drawTitle(ctx: CanvasRenderingContext2D, state: GameState) {
  const t = state.time;
  ctx.fillStyle = "#0a0810";
  ctx.fillRect(0, 0, CW, CH);
  // Embers
  for (const e of state.embers) {
    const sx = e.x; const sy = e.y;
    const alpha = (e.life / e.maxLife) * 0.8;
    ctx.fillStyle = `rgba(255,${140 + Math.floor(Math.random() * 60)},20,${alpha})`;
    ctx.beginPath(); ctx.arc(sx, sy, e.life / e.maxLife * 2.5, 0, Math.PI * 2); ctx.fill();
  }
  // Vignette
  drawVignette(ctx);
  // Title
  ctx.textAlign = "center";
  ctx.shadowColor = C.gold;
  ctx.shadowBlur = 30;
  ctx.fillStyle = C.gold;
  ctx.font = `bold ${Math.floor(52 + Math.sin(t * 0.03) * 2)}px 'Cinzel Decorative', serif`;
  ctx.fillText("ASHEN KNIGHT", CW / 2, CH / 2 - 60);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(200,180,150,0.6)";
  ctx.font = "14px 'IM Fell English', serif";
  ctx.fillText("A dungeon crawl beyond the veil", CW / 2, CH / 2 - 28);
  // Divider
  ctx.strokeStyle = "rgba(201,168,76,0.4)";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(CW / 2 - 180, CH / 2 - 10); ctx.lineTo(CW / 2 + 180, CH / 2 - 10); ctx.stroke();
  // Press Enter
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.07);
  ctx.fillStyle = `rgba(232,224,208,${pulse})`;
  ctx.font = "16px 'Cinzel Decorative', serif";
  ctx.fillText("PRESS  ENTER  TO  BEGIN", CW / 2, CH / 2 + 30);
  // Controls hint
  ctx.fillStyle = "rgba(184,174,156,0.45)";
  ctx.font = "11px 'IM Fell English', serif";
  ctx.fillText("WASD / Arrows to move   ·   Click to strike", CW / 2, CH / 2 + 62);
  ctx.fillText("Click the game first to capture keyboard input", CW / 2, CH / 2 + 82);
}

// ── Wave clear / Game over ────────────────────────────────────────────────────
function drawOverlay(ctx: CanvasRenderingContext2D, state: GameState) {
  if (state.mode === "waveclear") {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, CW, CH);
    ctx.textAlign = "center";
    ctx.fillStyle = C.gold;
    ctx.shadowColor = C.gold; ctx.shadowBlur = 20;
    ctx.font = "bold 38px 'Cinzel Decorative', serif";
    ctx.fillText(`WAVE  ${state.wave - 1}  CLEARED`, CW / 2, CH / 2 - 20);
    ctx.shadowBlur = 0;
    ctx.fillStyle = C.cream;
    ctx.font = "14px 'IM Fell English', serif";
    ctx.fillText(state.wave <= WAVES.length ? "The darkness deepens..." : "Prepare for the final assault", CW / 2, CH / 2 + 20);
    const pulse = 0.4 + 0.4 * Math.sin(state.time * 0.1);
    ctx.fillStyle = `rgba(201,168,76,${pulse})`;
    ctx.font = "12px 'Cinzel Decorative', serif";
    ctx.fillText("Next wave incoming...", CW / 2, CH / 2 + 55);
  }
  if (state.mode === "gameover") {
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(0, 0, CW, CH);
    ctx.textAlign = "center";
    ctx.fillStyle = "#cc1122";
    ctx.shadowColor = "#ff0022"; ctx.shadowBlur = 25;
    ctx.font = "bold 46px 'Cinzel Decorative', serif";
    ctx.fillText("YOU HAVE FALLEN", CW / 2, CH / 2 - 40);
    ctx.shadowBlur = 0;
    ctx.fillStyle = C.cream;
    ctx.font = "16px 'IM Fell English', serif";
    ctx.fillText(`Souls Collected: ${state.player.souls}`, CW / 2, CH / 2 + 10);
    ctx.fillText(`Reached Wave ${state.wave}`, CW / 2, CH / 2 + 36);
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 0.1);
    ctx.fillStyle = `rgba(232,224,208,${pulse})`;
    ctx.font = "13px 'Cinzel Decorative', serif";
    ctx.fillText("PRESS  ENTER  TO  RISE  AGAIN", CW / 2, CH / 2 + 80);
  }
  if (state.mode === "victory") {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, CW, CH);
    ctx.textAlign = "center";
    ctx.fillStyle = C.gold;
    ctx.shadowColor = C.gold; ctx.shadowBlur = 30;
    ctx.font = "bold 38px 'Cinzel Decorative', serif";
    ctx.fillText("THE DARKNESS IS VANQUISHED", CW / 2, CH / 2 - 50);
    ctx.shadowBlur = 0;
    ctx.fillStyle = C.cream;
    ctx.font = "16px 'IM Fell English', serif";
    ctx.fillText("The knight's legend shall endure.", CW / 2, CH / 2 - 10);
    ctx.fillText(`Souls: ${state.player.souls}   All ${WAVES.length} Waves Survived`, CW / 2, CH / 2 + 20);
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 0.08);
    ctx.fillStyle = `rgba(201,168,76,${pulse})`;
    ctx.font = "12px 'Cinzel Decorative', serif";
    ctx.fillText("PRESS  ENTER  TO  PLAY  AGAIN", CW / 2, CH / 2 + 70);
  }
}

// ── Main Game component ───────────────────────────────────────────────────────
export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState>(mkState());
  const rafRef = useRef<number>(0);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const s = stateRef.current;

    // ── Input handlers ──────────────────────────────────────────────────────
    const onKeyDown = (e: KeyboardEvent) => {
      s.keys.add(e.code);
      if (e.code === "Enter") {
        if (s.mode === "title") startGame(s);
        else if (s.mode === "gameover" || s.mode === "victory") {
          Object.assign(s, mkState());
          startGame(s);
        }
      }
      if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => { s.keys.delete(e.code); };
    const onMouseMove = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left; const my = e.clientY - r.top;
      s.mouseWx = s.camera.x + mx;
      s.mouseWy = s.camera.y + my;
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left; const my = e.clientY - r.top;
      s.mouseWx = s.camera.x + mx;
      s.mouseWy = s.camera.y + my;
      if (s.mode === "playing" && s.player.attackCooldown <= 0 && s.player.attackTimer <= 0) {
        const dx = s.mouseWx - s.player.x;
        const dy = s.mouseWy - s.player.y;
        s.player.facing = Math.atan2(dy, dx) + Math.PI / 2;
        s.player.attackTimer = 20;
        s.player.attackCooldown = 28;
      }
    };
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("keyup", onKeyUp);

    // ── Ember spawner for title ─────────────────────────────────────────────
    function spawnEmbers(s: GameState) {
      while (s.embers.length < 50) {
        s.embers.push({
          x: Math.random() * CW, y: CH + 10,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -(0.4 + Math.random() * 1.2),
          life: 100 + Math.random() * 200,
          maxLife: 100 + Math.random() * 200,
        });
      }
    }

    function startGame(s: GameState) {
      s.mode = "playing";
      s.wave = 1;
      s.player = mkPlayer();
      s.enemies = []; s.particles = []; s.projectiles = []; s.orbs = [];
      s.camera = { x: s.player.x - CW / 2, y: s.player.y - CH / 2 };
      spawnWave(s, 0);
    }

    // ── Game update ────────────────────────────────────────────────────────
    function update(s: GameState) {
      s.time++;

      if (s.mode === "title") {
        spawnEmbers(s);
        for (const e of s.embers) { e.x += e.vx; e.y += e.vy; e.life--; }
        s.embers = s.embers.filter(e => e.life > 0 && e.y > -10);
        return;
      }
      if (s.mode === "waveclear") {
        s.waveTimer--;
        if (s.waveTimer <= 0) {
          s.mode = "playing";
          spawnWave(s, s.wave - 1);
        }
        return;
      }
      if (s.mode !== "playing") return;

      const p = s.player;

      // Player movement
      let mx = 0, my = 0;
      if (s.keys.has("KeyW") || s.keys.has("ArrowUp")) my -= 1;
      if (s.keys.has("KeyS") || s.keys.has("ArrowDown")) my += 1;
      if (s.keys.has("KeyA") || s.keys.has("ArrowLeft")) mx -= 1;
      if (s.keys.has("KeyD") || s.keys.has("ArrowRight")) mx += 1;
      if (mx !== 0 && my !== 0) { mx *= 0.707; my *= 0.707; }
      const spd = 3.0;
      p.vx = lerp(p.vx, mx * spd, 0.25);
      p.vy = lerp(p.vy, my * spd, 0.25);
      p.x = clamp(p.x + p.vx, 20, WORLD_W - 20);
      p.y = clamp(p.y + p.vy, 20, WORLD_H - 20);

      // Timers
      if (p.attackTimer > 0) p.attackTimer--;
      if (p.attackCooldown > 0) p.attackCooldown--;
      if (p.iframes > 0) p.iframes--;

      // Sword hitbox check
      if (p.attackTimer > 5 && p.attackTimer <= 18) {
        for (const e of s.enemies) {
          if (e.iframes > 0) continue;
          const dx = e.x - p.x; const dy = e.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < 65) {
            const angleToE = Math.atan2(dy, dx) + Math.PI / 2;
            let angleDiff = ((angleToE - p.facing) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
            if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;
            if (angleDiff < 0.75) {
              const dmg = 18 + Math.floor(Math.random() * 10);
              e.hp -= dmg;
              e.iframes = 12;
              // Knockback
              const klen = Math.max(0.01, d);
              e.vx += (dx / klen) * 6;
              e.vy += (dy / klen) * 6;
              // Hit particles
              for (let i = 0; i < 6; i++) {
                const a = Math.random() * Math.PI * 2;
                s.particles.push({
                  x: e.x, y: e.y,
                  vx: Math.cos(a) * (1 + Math.random() * 3),
                  vy: Math.sin(a) * (1 + Math.random() * 3),
                  life: 15 + Math.floor(Math.random() * 10), maxLife: 25,
                  r: 2 + Math.random() * 2,
                  color: Math.random() < 0.5 ? "#ff6622" : "#ffcc44",
                  type: "hit",
                });
              }
            }
          }
        }
      }

      // Enemy update
      for (const e of s.enemies) {
        if (e.iframes > 0) e.iframes--;
        const dx = p.x - e.x; const dy = p.y - e.y;
        const d = Math.hypot(dx, dy);
        const stats = ESTATS[e.type];
        e.stateTimer--;
        e.wobble += 0.05;
        // Friction
        e.vx *= 0.85; e.vy *= 0.85;

        if (e.type === "bat") {
          const wobX = Math.cos(e.wobble) * 1.8;
          const wobY = Math.sin(e.wobble * 1.3) * 1.8;
          if (d < stats.aggroR) {
            e.vx += (dx / d) * stats.spd * 0.3 + wobX * 0.2;
            e.vy += (dy / d) * stats.spd * 0.3 + wobY * 0.2;
          } else {
            e.vx += Math.cos(e.wobble * 0.5) * 0.3;
            e.vy += Math.sin(e.wobble * 0.7) * 0.3;
          }
        } else if (e.type === "goblin") {
          if (d < stats.aggroR) {
            const zigzag = Math.sin(e.wobble * 2) * 2;
            const perp = { x: -dy / d, y: dx / d };
            e.vx += (dx / d) * stats.spd * 0.25 + perp.x * zigzag * 0.15;
            e.vy += (dy / d) * stats.spd * 0.25 + perp.y * zigzag * 0.15;
          } else {
            e.vx += (Math.random() - 0.5) * 0.4;
            e.vy += (Math.random() - 0.5) * 0.4;
          }
        } else if (e.type === "skeleton") {
          // March directly
          if (d < stats.aggroR) {
            e.vx += (dx / d) * stats.spd * 0.18;
            e.vy += (dy / d) * stats.spd * 0.18;
          }
        } else if (e.type === "ogre") {
          if (e.state === "wander") {
            if (d < stats.aggroR) { e.state = "charge"; e.chargeDir = { x: dx / d, y: dy / d }; e.stateTimer = 60; }
            else { e.vx += (Math.random() - 0.5) * 0.3; e.vy += (Math.random() - 0.5) * 0.3; }
          } else if (e.state === "charge") {
            e.vx += e.chargeDir.x * 0.9;
            e.vy += e.chargeDir.y * 0.9;
            if (e.stateTimer <= 0) { e.state = "wander"; e.stateTimer = 90; }
          }
        } else if (e.type === "dragon") {
          if (d < stats.aggroR) {
            e.vx += (dx / d) * stats.spd * 0.12;
            e.vy += (dy / d) * stats.spd * 0.12;
            // Fire breath
            e.fireTimer--;
            if (e.fireTimer <= 0) {
              e.fireTimer = 120;
              for (let i = 0; i < 5; i++) {
                const spread = (Math.random() - 0.5) * 0.4;
                const angle = Math.atan2(dy, dx) + spread;
                s.projectiles.push({
                  x: e.x, y: e.y,
                  vx: Math.cos(angle) * 4.5,
                  vy: Math.sin(angle) * 4.5,
                  life: 55,
                });
              }
            }
          }
        }

        // Clamp speed
        const spd2 = Math.hypot(e.vx, e.vy);
        const maxSpd = stats.type === "bat" ? 3 : stats.spd * 2;
        if (spd2 > stats.spd * 2.5) { e.vx = (e.vx / spd2) * stats.spd * 2.5; e.vy = (e.vy / spd2) * stats.spd * 2.5; }
        e.x = clamp(e.x + e.vx, 20, WORLD_W - 20);
        e.y = clamp(e.y + e.vy, 20, WORLD_H - 20);

        // Damage player on contact
        if (d < 28 && p.iframes <= 0) {
          p.hp -= stats.dmg;
          p.iframes = 70;
          const repel = { x: -(dx / d) * 5, y: -(dy / d) * 5 };
          p.vx += repel.x; p.vy += repel.y;
          e.vx += (dx / d) * 3; e.vy += (dy / d) * 3;
        }
      }

      // Kill dead enemies
      const dead = s.enemies.filter(e => e.hp <= 0);
      for (const e of dead) {
        p.souls += ESTATS[e.type].souls;
        // Death particles
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          s.particles.push({
            x: e.x, y: e.y,
            vx: Math.cos(a) * (1 + Math.random() * 2.5),
            vy: Math.sin(a) * (1 + Math.random() * 2.5),
            life: 30 + Math.floor(Math.random() * 20), maxLife: 50,
            r: 3 + Math.random() * 3,
            color: Math.random() < 0.5 ? C.soulOrb : C.soulGlow,
            type: "hit",
          });
        }
        s.orbs.push({ x: e.x, y: e.y, vy: -1.5, life: 90, alpha: 1 });
      }
      s.enemies = s.enemies.filter(e => e.hp > 0);

      // Fire projectiles
      for (const proj of s.projectiles) {
        proj.x += proj.vx; proj.y += proj.vy; proj.life--;
        // Fire particles
        s.particles.push({
          x: proj.x, y: proj.y,
          vx: (Math.random() - 0.5) * 1.5,
          vy: (Math.random() - 0.5) * 1.5,
          life: 10, maxLife: 10, r: 4 + Math.random() * 3,
          color: Math.random() < 0.5 ? C.dragonFire : C.fireGlow,
          type: "fire",
        });
        if (p.iframes <= 0 && Math.hypot(proj.x - p.x, proj.y - p.y) < 20) {
          p.hp -= 15;
          p.iframes = 50;
          proj.life = 0;
        }
      }
      s.projectiles = s.projectiles.filter(p => p.life > 0 && p.x >= 0 && p.x <= WORLD_W && p.y >= 0 && p.y <= WORLD_H);

      // Particles
      for (const part of s.particles) {
        part.x += part.vx; part.y += part.vy;
        part.vx *= 0.92; part.vy *= 0.92;
        part.life--;
      }
      s.particles = s.particles.filter(p => p.life > 0);

      // Soul orbs
      for (const orb of s.orbs) {
        orb.y += orb.vy; orb.vy -= 0.04; orb.life--;
        orb.alpha = orb.life / 90;
      }
      s.orbs = s.orbs.filter(o => o.life > 0);

      // Camera follows player
      const targetCamX = p.x - CW / 2;
      const targetCamY = p.y - CH / 2;
      s.camera.x = lerp(s.camera.x, clamp(targetCamX, 0, WORLD_W - CW), 0.1);
      s.camera.y = lerp(s.camera.y, clamp(targetCamY, 0, WORLD_H - CH), 0.1);

      // Player death
      if (p.hp <= 0 && s.mode === "playing") {
        p.hp = 0;
        s.mode = "gameover";
      }

      // Wave cleared
      if (s.enemies.length === 0 && s.mode === "playing") {
        if (s.wave >= WAVES.length) {
          s.mode = "victory";
        } else {
          s.wave++;
          s.mode = "waveclear";
          s.waveTimer = 180;
        }
      }
    }

    // ── Render ─────────────────────────────────────────────────────────────
    function render(s: GameState) {
      ctx.clearRect(0, 0, CW, CH);

      if (s.mode === "title") {
        drawTitle(ctx, s);
        return;
      }

      const cam = s.camera;
      drawBackground(ctx, cam.x, cam.y);

      // Soul orbs
      for (const orb of s.orbs) {
        const sx = orb.x - cam.x; const sy = orb.y - cam.y;
        ctx.save();
        ctx.globalAlpha = orb.alpha;
        ctx.fillStyle = C.soulGlow;
        ctx.shadowColor = C.soulGlow; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Particles
      for (const part of s.particles) {
        const sx = part.x - cam.x; const sy = part.y - cam.y;
        if (sx < -20 || sx > CW + 20 || sy < -20 || sy > CH + 20) continue;
        const alpha = part.life / part.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = part.color;
        ctx.shadowColor = part.color; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.arc(sx, sy, part.r, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Fire projectiles
      for (const proj of s.projectiles) {
        const sx = proj.x - cam.x; const sy = proj.y - cam.y;
        ctx.save();
        ctx.fillStyle = C.dragonFire;
        ctx.shadowColor = C.dragonFire; ctx.shadowBlur = 15;
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Enemies
      for (const e of s.enemies) {
        const sx = e.x - cam.x; const sy = e.y - cam.y;
        if (sx < -60 || sx > CW + 60 || sy < -60 || sy > CH + 60) continue;
        switch (e.type) {
          case "bat":      drawBat(ctx, sx, sy, s.time + e.id * 7, e.iframes); break;
          case "goblin":   drawGoblin(ctx, sx, sy, s.time + e.id * 5, e.iframes); break;
          case "skeleton": drawSkeleton(ctx, sx, sy, s.time + e.id * 3, e.iframes); break;
          case "ogre":     drawOgre(ctx, sx, sy, s.time + e.id * 4, e.iframes); break;
          case "dragon":   drawDragon(ctx, sx, sy, s.time + e.id * 2, e.iframes); break;
        }
        drawEnemyHpBar(ctx, e, cam.x, cam.y);
      }

      // Player
      const psX = s.player.x - cam.x;
      const psY = s.player.y - cam.y;
      drawKnight(ctx, psX, psY, s.player.facing, s.player.attackTimer, s.player.iframes, s.time);

      // Torchlight
      drawTorchlight(ctx, s.player.x, s.player.y, cam.x, cam.y, s.time);
      drawVignette(ctx);

      // HUD
      drawHUD(ctx, s.player, s.wave, WAVES.length);

      // Overlays
      if (s.mode !== "playing") drawOverlay(ctx, s);
    }

    // ── Loop ───────────────────────────────────────────────────────────────
    let last = 0;
    function loop(ts: number) {
      if (ts - last >= 16) {
        last = ts;
        update(stateRef.current);
        render(stateRef.current);
      }
      rafRef.current = requestAnimationFrame(loop);
    }
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mousedown", onMouseDown);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  return (
    <div className="game-shell" onClick={() => { canvasRef.current?.focus(); setFocused(true); }}>
      {!focused && (
        <div className="game-focus-overlay">
          <span>Click to enter the dungeon</span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        width={CW}
        height={CH}
        tabIndex={0}
        className="game-canvas"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
    </div>
  );
}
