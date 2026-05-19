import { useEffect, useRef, useState } from "react";

const CW = 860;
const CH = 520;
const TILE = 32;

// ── Colours ────────────────────────────────────────────────────────────────────
const C = {
  floor: ["#1a1720", "#161320", "#1e1a28", "#181420"],
  crack: "#0c0a10",
  gold: "#c9a84c",
  cream: "#e8e0d0",
  hpFill: "#c00020",
  hpBg: "#3a0010",
  armorBase: "#1a2535",
  armorMid: "#263545",
  armorHi: "#3a4d60",
  armorEdge: "#0d1520",
  gold2: "#d4b86a",
  capeRed: "#8b0020",
  capeDark: "#5c0010",
  shield: "#1a2535",
  shieldCross: "#c9a84c",
  visor: "#0a1520",
  plume: "#cc1c1c",
  plumeHi: "#ff4040",
  batBody: "#2d1840",
  batWing: "#3d2050",
  goblinBody: "#1d3a10",
  goblinEye: "#ffee44",
  skelBone: "#d8d4b8",
  skelDark: "#b0ac90",
  ogreBody: "#3a2810",
  ogreSkin: "#5a3c18",
  dragonBody: "#4a0808",
  dragonFire: "#ff8822",
  fireGlow: "#ffcc00",
  soulOrb: "#8844cc",
  soulGlow: "#cc88ff",
  ffBlue: "#44aaff",
  ffGlow: "rgba(68,170,255,0.3)",
};

// ── Tile hash for infinite world ───────────────────────────────────────────────
function tileAt(col: number, row: number): number {
  const h = Math.abs(col * 2654435761 ^ row * 1234567891);
  const v = (h >>> 0) % 100;
  return v < 8 ? 2 : v < 18 ? 1 : 0;
}

// ── Wave definitions ───────────────────────────────────────────────────────────
type EType = "bat" | "goblin" | "skeleton" | "ogre" | "dragon";
interface SpawnDef { type: EType; count: number }
const WAVES: SpawnDef[][] = [
  [{ type: "bat", count: 3 }, { type: "goblin", count: 2 }],
  [{ type: "bat", count: 4 }, { type: "goblin", count: 3 }, { type: "skeleton", count: 2 }],
  [{ type: "goblin", count: 3 }, { type: "skeleton", count: 3 }, { type: "ogre", count: 2 }],
  [{ type: "skeleton", count: 4 }, { type: "ogre", count: 2 }, { type: "dragon", count: 1 }],
  [{ type: "ogre", count: 3 }, { type: "skeleton", count: 5 }, { type: "dragon", count: 2 }],
];

const ESTATS: Record<EType, { hp: number; spd: number; dmg: number; aggroR: number; souls: number; size: number }> = {
  bat:      { hp: 22,  spd: 2.4, dmg: 6,  aggroR: 320, souls: 5,   size: 12 },
  goblin:   { hp: 38,  spd: 2.0, dmg: 10, aggroR: 280, souls: 10,  size: 14 },
  skeleton: { hp: 55,  spd: 1.3, dmg: 14, aggroR: 360, souls: 20,  size: 15 },
  ogre:     { hp: 160, spd: 0.9, dmg: 25, aggroR: 220, souls: 50,  size: 22 },
  dragon:   { hp: 260, spd: 0.7, dmg: 20, aggroR: 400, souls: 100, size: 28 },
};

// ── Skills ────────────────────────────────────────────────────────────────────
interface SkillDef { id: string; name: string; desc: string; color: string; apply: (p: Player) => void }
const ALL_SKILLS: SkillDef[] = [
  { id: "health",   name: "Iron Will",      desc: "+60 max HP\nRestore 40 HP",   color: "#c00030", apply: p => { p.maxHp += 60; p.hp = Math.min(p.hp + 40, p.maxHp); } },
  { id: "phantom",  name: "Phantom Step",   desc: "Gain 1 charge of\n8s invisibility (press E)", color: "#8844cc", apply: p => { p.phantomCharges += 1; } },
  { id: "shield",   name: "Divine Shield",  desc: "Force field absorbs\n3 hits",  color: "#4488ff", apply: p => { p.forceField += 3; } },
  { id: "sword",    name: "Longer Reach",   desc: "Sword range +50px\nand wider arc",  color: "#c9a84c", apply: p => { p.swordRange += 50; p.swordArc += 0.25; } },
  { id: "speed",    name: "Swift Boots",    desc: "Movement speed\n+50%",         color: "#44ccaa", apply: p => { p.speedMulti += 0.5; } },
  { id: "dmg",      name: "Berserker",      desc: "Deal double\ndamage",          color: "#ff4422", apply: p => { p.dmgMulti *= 2; } },
  { id: "harvest",  name: "Soul Harvest",   desc: "Each kill\nrestores 8 HP",     color: "#cc88ff", apply: p => { p.soulHarvest = true; } },
  { id: "iron",     name: "Iron Skin",      desc: "Take 30% less\ndamage",        color: "#667788", apply: p => { p.ironSkin = Math.min(p.ironSkin + 0.3, 0.7); } },
  { id: "attack",   name: "Battle Frenzy",  desc: "Attack speed\n+60%",           color: "#ff8822", apply: p => { p.attackSpeedMulti += 0.6; } },
  { id: "regen",    name: "Dark Pact",      desc: "Regenerate\n2 HP per second",  color: "#6622cc", apply: p => { p.regen += 2; } },
  { id: "restore",  name: "Sacred Elixir",  desc: "Restore HP\nto full",          color: "#22cc66", apply: p => { p.hp = p.maxHp; } },
  { id: "double",   name: "Twin Blade",     desc: "Two sword arcs\nper attack",   color: "#ffcc44", apply: p => { p.twinBlade = true; } },
];

function pickSkills(n = 3): SkillDef[] {
  const pool = [...ALL_SKILLS];
  const result: SkillDef[] = [];
  while (result.length < n && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    result.push(pool.splice(idx, 1)[0]);
  }
  return result;
}

// ── Interfaces ────────────────────────────────────────────────────────────────
interface V { x: number; y: number }
interface Player {
  x: number; y: number; vx: number; vy: number;
  hp: number; maxHp: number;
  facing: number;
  attackTimer: number; attackCooldown: number;
  iframes: number;
  souls: number;
  // Skills
  swordRange: number; swordArc: number;
  speedMulti: number; dmgMulti: number; attackSpeedMulti: number;
  ironSkin: number; soulHarvest: boolean; twinBlade: boolean;
  regen: number; regenAccum: number;
  forceField: number;
  phantomCharges: number; phantomTimer: number;
}
interface Enemy {
  id: number; type: EType;
  x: number; y: number; vx: number; vy: number;
  hp: number; maxHp: number;
  state: "wander" | "chase" | "charge" | "fire";
  stateTimer: number; wobble: number;
  fireTimer: number; chargeDir: V; iframes: number;
}
interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number;
  r: number; color: string;
}
interface Projectile { x: number; y: number; vx: number; vy: number; life: number }
interface SoulOrb { x: number; y: number; vy: number; life: number }
interface Ember { x: number; y: number; vx: number; vy: number; life: number; maxLife: number }
interface GameState {
  mode: "title" | "playing" | "skillpick" | "waveclear" | "gameover" | "victory";
  player: Player;
  enemies: Enemy[];
  particles: Particle[];
  projectiles: Projectile[];
  orbs: SoulOrb[];
  embers: Ember[];
  wave: number; waveTimer: number;
  camera: V;
  keys: Set<string>;
  mouseWx: number; mouseWy: number;
  time: number; eidSeq: number;
  skillChoices: SkillDef[];
  hoverSkill: number;
  floatTexts: { x: number; y: number; text: string; life: number; color: string }[];
}

function mkPlayer(): Player {
  return {
    x: 0, y: 0, vx: 0, vy: 0, hp: 100, maxHp: 100,
    facing: 0, attackTimer: 0, attackCooldown: 0, iframes: 0, souls: 0,
    swordRange: 0, swordArc: 0, speedMulti: 1, dmgMulti: 1, attackSpeedMulti: 1,
    ironSkin: 0, soulHarvest: false, twinBlade: false,
    regen: 0, regenAccum: 0, forceField: 0,
    phantomCharges: 0, phantomTimer: 0,
  };
}

function spawnEnemyNearPlayer(type: EType, px: number, py: number, id: number): Enemy {
  const angle = Math.random() * Math.PI * 2;
  const d = 380 + Math.random() * 280;
  const x = px + Math.cos(angle) * d;
  const y = py + Math.sin(angle) * d;
  const s = ESTATS[type];
  return { id, type, x, y, vx: 0, vy: 0, hp: s.hp, maxHp: s.hp,
    state: "wander", stateTimer: 60 + Math.random() * 90,
    wobble: Math.random() * Math.PI * 2, fireTimer: 90, chargeDir: { x: 0, y: 0 }, iframes: 0 };
}

function spawnWave(s: GameState, waveIdx: number) {
  const defs = WAVES[Math.min(waveIdx, WAVES.length - 1)];
  for (const def of defs) {
    for (let i = 0; i < def.count; i++) {
      s.enemies.push(spawnEnemyNearPlayer(def.type, s.player.x, s.player.y, ++s.eidSeq));
    }
  }
}

function mkState(): GameState {
  return {
    mode: "title", player: mkPlayer(),
    enemies: [], particles: [], projectiles: [], orbs: [], embers: [],
    wave: 1, waveTimer: 0,
    camera: { x: -CW / 2, y: -CH / 2 },
    keys: new Set(), mouseWx: 0, mouseWy: 0,
    time: 0, eidSeq: 0, skillChoices: [], hoverSkill: -1, floatTexts: [],
  };
}

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

// ── Knight sprite (detailed plate armour) ─────────────────────────────────────
function drawKnight(ctx: CanvasRenderingContext2D, x: number, y: number, facing: number,
  attackTimer: number, iframes: number, t: number, p: Player) {

  const invisible = p.phantomTimer > 0;
  if (invisible && Math.floor(t / 3) % 3 === 0) return;

  ctx.save();
  ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  if (invisible) ctx.globalAlpha = 0.35;

  // Ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath(); ctx.ellipse(0, 14, 11, 4, 0, 0, Math.PI * 2); ctx.fill();

  // Cape (behind body)
  const capeSway = Math.sin(t * 0.15) * 3;
  ctx.fillStyle = C.capeDark;
  ctx.beginPath();
  ctx.moveTo(-7, -8);
  ctx.lineTo(-10 + capeSway, 14);
  ctx.lineTo(10 + capeSway, 14);
  ctx.lineTo(7, -8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.capeRed;
  ctx.beginPath();
  ctx.moveTo(-6, -7);
  ctx.lineTo(-9 + capeSway, 12);
  ctx.lineTo(9 + capeSway, 12);
  ctx.lineTo(6, -7);
  ctx.closePath(); ctx.fill();

  // Greaves (lower legs)
  ctx.fillStyle = C.armorBase;
  ctx.fillRect(-6, 8, 5, 9);
  ctx.fillRect(1, 8, 5, 9);
  ctx.fillStyle = C.armorMid;
  ctx.fillRect(-5, 8, 3, 7);
  ctx.fillRect(2, 8, 3, 7);

  // Sabatons (feet)
  ctx.fillStyle = C.armorBase;
  ctx.beginPath(); ctx.ellipse(-3, 17, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(3, 17, 5, 3, 0, 0, Math.PI * 2); ctx.fill();

  // Tassets (hip armor)
  ctx.fillStyle = C.armorBase;
  ctx.fillRect(-8, 5, 5, 5);
  ctx.fillRect(3, 5, 5, 5);

  // Chest plate
  ctx.fillStyle = C.armorBase;
  ctx.fillRect(-8, -10, 16, 18);
  // Chest highlight ridge
  ctx.fillStyle = C.armorMid;
  ctx.fillRect(-4, -10, 8, 18);
  ctx.fillStyle = C.armorHi;
  ctx.fillRect(-1, -9, 2, 16);
  // Gold trim on chest
  ctx.fillStyle = C.gold;
  ctx.fillRect(-8, -3, 16, 1);
  ctx.fillRect(-8, 4, 16, 1);
  // Heraldic cross motif
  ctx.fillStyle = C.gold2;
  ctx.fillRect(-1, -9, 2, 10);
  ctx.fillRect(-4, -5, 8, 2);

  // Pauldrons (shoulders)
  ctx.fillStyle = C.armorBase;
  ctx.beginPath(); ctx.ellipse(-11, -8, 6, 5, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(11, -8, 6, 5, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.armorMid;
  ctx.beginPath(); ctx.ellipse(-11, -9, 4, 3, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(11, -9, 4, 3, 0.3, 0, Math.PI * 2); ctx.fill();
  // Gold trim on pauldrons
  ctx.fillStyle = C.gold;
  ctx.fillRect(-16, -7, 5, 1);
  ctx.fillRect(11, -7, 5, 1);

  // Shield (left arm)
  const shieldWobble = Math.sin(t * 0.1) * 1.5;
  ctx.save();
  ctx.translate(-16, shieldWobble);
  // Kite shield shape
  ctx.fillStyle = C.armorBase;
  ctx.beginPath();
  ctx.moveTo(0, -12); ctx.lineTo(7, -8); ctx.lineTo(7, 6);
  ctx.lineTo(0, 14); ctx.lineTo(-7, 6); ctx.lineTo(-7, -8);
  ctx.closePath(); ctx.fill();
  // Shield face
  ctx.fillStyle = C.armorMid;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(5, -7); ctx.lineTo(5, 5);
  ctx.lineTo(0, 12); ctx.lineTo(-5, 5); ctx.lineTo(-5, -7);
  ctx.closePath(); ctx.fill();
  // Shield cross
  ctx.fillStyle = C.shieldCross;
  ctx.fillRect(-1, -8, 2, 18);
  ctx.fillRect(-5, -2, 10, 2);
  ctx.restore();

  // Sword arm (right side)
  const totalRange = 55 + p.swordRange;
  const swingAng = facing - Math.PI / 2 + (attackTimer > 0 ? ((1 - attackTimer / 22) - 0.5) * 2.2 : 0);
  ctx.save();
  ctx.rotate(swingAng);
  // Arm
  ctx.fillStyle = C.armorMid;
  ctx.fillRect(-2, -8, 4, 14);
  ctx.fillStyle = C.armorBase;
  ctx.fillRect(-2, 4, 4, 8);
  // Gauntlet
  ctx.beginPath(); ctx.arc(0, 13, 4, 0, Math.PI * 2); ctx.fill();
  // Sword handle/grip
  ctx.fillStyle = "#4a3020";
  ctx.fillRect(-2, -30, 4, 18);
  // Crossguard
  ctx.fillStyle = C.gold;
  ctx.fillRect(-8, -30, 16, 3);
  ctx.fillRect(-8, -32, 4, 7);
  ctx.fillRect(4, -32, 4, 7);
  // Pommel
  ctx.beginPath(); ctx.arc(0, -10, 4, 0, Math.PI * 2); ctx.fill();
  // Blade
  ctx.fillStyle = "#c0c8d0";
  ctx.beginPath();
  ctx.moveTo(-2, -30);
  ctx.lineTo(2, -30);
  ctx.lineTo(0.5, -(30 + totalRange * 0.8));
  ctx.lineTo(-0.5, -(30 + totalRange * 0.8));
  ctx.closePath(); ctx.fill();
  // Blade highlight
  ctx.fillStyle = "#e8f0f8";
  ctx.fillRect(-0.5, -30, 1, totalRange * 0.75);
  // Blade edge glow during attack
  if (attackTimer > 3) {
    ctx.fillStyle = `rgba(200,220,255,${0.6 * (attackTimer / 22)})`;
    ctx.fillRect(-1, -30, 2, totalRange * 0.75);
  }
  ctx.restore();

  // Slash arc
  if (attackTimer > 8) {
    const arcFrac = attackTimer / 22;
    const arcR = 50 + p.swordRange * 0.8;
    ctx.save();
    ctx.rotate(facing - Math.PI / 2);
    ctx.strokeStyle = `rgba(200,220,255,${arcFrac * 0.9})`;
    ctx.lineWidth = 5 + arcFrac * 3;
    ctx.shadowColor = "#aaddff";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(0, 0, arcR, -(0.85 + p.swordArc), 0.85 + p.swordArc);
    ctx.stroke();
    if (p.twinBlade) {
      ctx.strokeStyle = `rgba(255,200,100,${arcFrac * 0.7})`;
      ctx.beginPath();
      ctx.arc(0, 0, arcR * 0.65, -(0.7 + p.swordArc), 0.7 + p.swordArc);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Force field
  if (p.forceField > 0) {
    ctx.save();
    const ffPulse = 0.7 + 0.3 * Math.sin(t * 0.12);
    ctx.strokeStyle = C.ffBlue;
    ctx.lineWidth = 2 + ffPulse;
    ctx.shadowColor = C.ffBlue;
    ctx.shadowBlur = 16 * ffPulse;
    ctx.globalAlpha = 0.7 * ffPulse;
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Helmet
  ctx.fillStyle = C.armorBase;
  ctx.fillRect(-7, -26, 14, 18);
  // Helmet dome
  ctx.beginPath(); ctx.arc(0, -26, 7, Math.PI, 0); ctx.fill();
  // Neck guard
  ctx.fillStyle = C.armorEdge;
  ctx.fillRect(-7, -10, 14, 4);
  // Visor slit
  ctx.fillStyle = C.visor;
  ctx.fillRect(-6, -20, 12, 5);
  // Visor detail
  ctx.fillStyle = "rgba(80,180,255,0.2)";
  ctx.fillRect(-5, -19, 10, 3);
  // Gold trim on helmet
  ctx.fillStyle = C.gold;
  ctx.fillRect(-7, -22, 14, 1);
  ctx.fillRect(-7, -13, 14, 1);
  // Cheek guards
  ctx.fillStyle = C.armorMid;
  ctx.fillRect(-8, -22, 2, 10);
  ctx.fillRect(6, -22, 2, 10);
  // Plume
  ctx.save();
  ctx.translate(0, -27);
  const plumeSway = Math.sin(t * 0.18) * 4;
  for (let i = 0; i < 5; i++) {
    const py2 = -i * 3;
    const px2 = Math.sin(t * 0.15 + i * 0.5) * (2 + i * 0.8) + (i > 2 ? plumeSway : 0);
    ctx.fillStyle = i < 2 ? C.plumeHi : C.plume;
    ctx.beginPath(); ctx.ellipse(px2, py2, 2.5, 4, 0.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

// ── Enemy sprites ─────────────────────────────────────────────────────────────
function drawBat(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const flap = Math.sin(t * 0.3) * 9;
  ctx.fillStyle = C.batWing;
  ctx.beginPath(); ctx.ellipse(-14, flap * 0.5, 12, 5, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(14, flap * 0.5, 12, 5, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.batBody;
  ctx.beginPath(); ctx.ellipse(0, 0, 7, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ff2222";
  ctx.fillRect(-4, -2, 2, 2); ctx.fillRect(2, -2, 2, 2);
  ctx.restore();
}

function drawGoblin(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const bob = Math.sin(t * 0.25) * 2;
  ctx.translate(0, bob);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath(); ctx.ellipse(0, 12, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.goblinBody;
  ctx.fillRect(-5, 4, 4, 8); ctx.fillRect(1, 4, 4, 8);
  ctx.fillRect(-7, -8, 14, 14);
  ctx.beginPath(); ctx.arc(0, -14, 8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-8, -18); ctx.lineTo(-14, -24); ctx.lineTo(-6, -14); ctx.fill();
  ctx.beginPath(); ctx.moveTo(8, -18); ctx.lineTo(14, -24); ctx.lineTo(6, -14); ctx.fill();
  ctx.fillStyle = C.goblinEye;
  ctx.beginPath(); ctx.arc(-3, -16, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -16, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#000";
  ctx.beginPath(); ctx.arc(-3, -16, 1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3, -16, 1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#888"; ctx.fillRect(7, -6, 2, 10);
  ctx.restore();
}

function drawSkeleton(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const walk = Math.sin(t * 0.2) * 3;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath(); ctx.ellipse(0, 13, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.skelBone;
  ctx.fillRect(-5, 6, 3, 10 + walk); ctx.fillRect(2, 6, 3, 10 - walk);
  ctx.fillRect(-2, -10, 4, 18);
  for (let i = 0; i < 3; i++) ctx.fillRect(-7, -8 + i * 4, 14, 2);
  ctx.fillRect(-10, -8, 3, 12 + walk); ctx.fillRect(7, -8, 3, 12 - walk);
  ctx.beginPath(); ctx.arc(0, -18, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.skelDark;
  ctx.fillRect(-5, -18, 3, 4); ctx.fillRect(2, -18, 3, 4);
  ctx.fillStyle = C.skelBone;
  ctx.fillRect(-5, -12, 10, 3);
  ctx.fillStyle = C.crack;
  for (let i = 0; i < 4; i++) ctx.fillRect(-4 + i * 3, -12, 1, 3);
  ctx.fillStyle = "#999"; ctx.fillRect(10, -18, 2, 22);
  ctx.fillStyle = C.gold; ctx.fillRect(7, -10, 8, 2);
  ctx.restore();
}

function drawOgre(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const lurch = Math.sin(t * 0.15) * 3;
  ctx.translate(0, lurch);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath(); ctx.ellipse(0, 18, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.ogreBody;
  ctx.fillRect(-10, 10, 8, 14); ctx.fillRect(2, 10, 8, 14);
  ctx.fillStyle = C.ogreSkin;
  ctx.fillRect(-15, -14, 30, 26);
  ctx.fillRect(-22, -14, 8, 20); ctx.fillRect(14, -14, 8, 20);
  ctx.fillStyle = C.ogreBody;
  ctx.beginPath(); ctx.arc(-18, 6, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(18, 6, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.ogreSkin;
  ctx.beginPath(); ctx.arc(0, -22, 14, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.ogreBody;
  ctx.beginPath(); ctx.moveTo(-8, -32); ctx.lineTo(-12, -44); ctx.lineTo(-4, -32); ctx.fill();
  ctx.beginPath(); ctx.moveTo(8, -32); ctx.lineTo(12, -44); ctx.lineTo(4, -32); ctx.fill();
  ctx.fillStyle = "#ff4400";
  ctx.beginPath(); ctx.arc(-5, -24, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5, -24, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.ogreBody; ctx.fillRect(-8, -14, 16, 4);
  ctx.fillStyle = "#f0e080"; ctx.fillRect(-7, -14, 3, 3); ctx.fillRect(4, -14, 3, 3);
  ctx.restore();
}

function drawDragon(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, iframes: number) {
  ctx.save(); ctx.translate(x, y);
  if (iframes > 0 && Math.floor(t / 4) % 2 === 0) { ctx.restore(); return; }
  const flap = Math.sin(t * 0.18) * 10;
  ctx.fillStyle = C.dragonBody;
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(-50, -40 + flap); ctx.lineTo(-40, 0); ctx.lineTo(-20, -5); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(50, -40 + flap); ctx.lineTo(40, 0); ctx.lineTo(20, -5); ctx.fill();
  ctx.strokeStyle = C.dragonBody; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(0, 16); ctx.quadraticCurveTo(30 + Math.sin(t * 0.1) * 10, 40, 20, 60); ctx.stroke();
  ctx.fillStyle = C.dragonBody;
  ctx.beginPath(); ctx.ellipse(0, 6, 20, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#6a1010";
  ctx.beginPath(); ctx.ellipse(0, 10, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.dragonBody;
  ctx.fillRect(-8, -22, 16, 16);
  ctx.beginPath(); ctx.ellipse(0, -28, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -34, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffcc00";
  ctx.beginPath(); ctx.arc(-5, -30, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5, -30, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#000"; ctx.fillRect(-6, -31, 2, 4); ctx.fillRect(4, -31, 2, 4);
  ctx.fillStyle = "#a0200a";
  ctx.beginPath(); ctx.moveTo(-6, -36); ctx.lineTo(-10, -50); ctx.lineTo(-2, -37); ctx.fill();
  ctx.beginPath(); ctx.moveTo(6, -36); ctx.lineTo(10, -50); ctx.lineTo(2, -37); ctx.fill();
  ctx.fillStyle = C.dragonFire; ctx.fillRect(-3, -34, 2, 3); ctx.fillRect(1, -34, 2, 3);
  ctx.restore();
}

// ── Background (infinite tiling) ──────────────────────────────────────────────
function drawBackground(ctx: CanvasRenderingContext2D, camX: number, camY: number) {
  const ox = ((camX % TILE) + TILE) % TILE;
  const oy = ((camY % TILE) + TILE) % TILE;
  const cols = Math.ceil(CW / TILE) + 2;
  const rows = Math.ceil(CH / TILE) + 2;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const px = col * TILE - ox;
      const py = row * TILE - oy;
      const wx = Math.floor((camX + px) / TILE);
      const wy = Math.floor((camY + py) / TILE);
      const tile = tileAt(wx, wy);
      ctx.fillStyle = C.floor[tile % C.floor.length];
      ctx.fillRect(px, py, TILE, TILE);
      if (tile === 1) {
        ctx.strokeStyle = C.crack; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + 4, py + 4); ctx.lineTo(px + 14, py + 18); ctx.lineTo(px + 20, py + 12); ctx.stroke();
      }
      if (tile === 2) {
        ctx.strokeStyle = C.crack; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(px + 8, py + 6); ctx.lineTo(px + 22, py + 22); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px + 20, py + 8); ctx.lineTo(px + 10, py + 24); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(0,0,0,0.15)"; ctx.lineWidth = 0.5;
      ctx.strokeRect(px, py, TILE, TILE);
    }
  }
}

// ── HUD ────────────────────────────────────────────────────────────────────────
function drawHUD(ctx: CanvasRenderingContext2D, p: Player, wave: number) {
  const bx = 16, by = 16, bw = 200, bh = 20;
  ctx.fillStyle = "#0a0508"; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
  ctx.fillStyle = C.hpBg; ctx.fillRect(bx, by, bw, bh);
  const hpGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
  hpGrad.addColorStop(0, "#e02040"); hpGrad.addColorStop(1, "#8b0020");
  ctx.fillStyle = hpGrad;
  ctx.fillRect(bx + 1, by + 1, (bw - 2) * Math.max(0, p.hp / p.maxHp), bh - 2);
  ctx.fillStyle = "#ffe8e8"; ctx.font = "bold 10px 'Cinzel Decorative', serif";
  ctx.textAlign = "left"; ctx.fillText(`${Math.max(0, p.hp)} / ${p.maxHp}`, bx + 5, by + 14);
  ctx.fillStyle = C.gold; ctx.font = "8px 'Cinzel Decorative', serif";
  ctx.fillText("VITALITY", bx + bw + 6, by + 14);

  // Active skills indicators
  let iconX = bx;
  if (p.forceField > 0) {
    ctx.fillStyle = C.ffBlue; ctx.font = "9px 'Cinzel Decorative', serif";
    ctx.textAlign = "left"; ctx.fillText(`⬡×${p.forceField}`, iconX, by + 36); iconX += 48;
  }
  if (p.phantomTimer > 0) {
    ctx.fillStyle = "#cc88ff"; ctx.font = "9px 'Cinzel Decorative', serif";
    ctx.textAlign = "left"; ctx.fillText(`👻 ${Math.ceil(p.phantomTimer / 60)}s`, iconX, by + 36); iconX += 48;
  }
  if (p.phantomCharges > 0 && p.phantomTimer <= 0) {
    ctx.fillStyle = "#9966cc"; ctx.font = "8px 'Cinzel Decorative', serif";
    ctx.textAlign = "left"; ctx.fillText(`[E] PHANTOM ×${p.phantomCharges}`, iconX, by + 36);
  }

  ctx.fillStyle = C.soulGlow; ctx.font = "bold 13px 'Cinzel Decorative', serif";
  ctx.textAlign = "right"; ctx.shadowColor = C.soulGlow; ctx.shadowBlur = 10;
  ctx.fillText(`⬡ ${p.souls}`, CW - 16, 30); ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(180,140,255,0.5)"; ctx.font = "8px 'Cinzel Decorative', serif";
  ctx.fillText("SOULS", CW - 16, 44);

  ctx.textAlign = "center"; ctx.fillStyle = C.gold;
  ctx.shadowColor = C.gold; ctx.shadowBlur = 8;
  ctx.font = "10px 'Cinzel Decorative', serif";
  ctx.fillText(`WAVE  ${wave} / ${WAVES.length}`, CW / 2, 26); ctx.shadowBlur = 0;
}

// ── Skill card picker ──────────────────────────────────────────────────────────
function drawSkillPicker(ctx: CanvasRenderingContext2D, choices: SkillDef[], hover: number, t: number) {
  ctx.fillStyle = "rgba(5,3,12,0.88)";
  ctx.fillRect(0, 0, CW, CH);
  ctx.textAlign = "center";
  ctx.fillStyle = C.gold; ctx.shadowColor = C.gold; ctx.shadowBlur = 20;
  ctx.font = "bold 26px 'Cinzel Decorative', serif";
  ctx.fillText("CHOOSE  YOUR  BOON", CW / 2, 70); ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(200,180,150,0.45)"; ctx.font = "11px 'IM Fell English', serif";
  ctx.fillText("Press  1 · 2 · 3  or  click  a  card", CW / 2, 100);

  const cardW = 210, cardH = 260;
  const totalW = choices.length * cardW + (choices.length - 1) * 24;
  const startX = (CW - totalW) / 2;

  choices.forEach((skill, i) => {
    const cx = startX + i * (cardW + 24);
    const cy = (CH - cardH) / 2 + 20;
    const isHover = hover === i;
    const pulse = isHover ? (1 + 0.05 * Math.sin(t * 0.15)) : 1;
    const offY = isHover ? -6 : 0;

    ctx.save();
    ctx.translate(cx + cardW / 2, cy + cardH / 2 + offY);
    ctx.scale(pulse, pulse);
    ctx.translate(-(cardW / 2), -(cardH / 2));

    // Card shadow
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(4, 6, cardW, cardH);

    // Card bg
    ctx.fillStyle = "#0e0b18";
    ctx.fillRect(0, 0, cardW, cardH);
    // Card border
    ctx.strokeStyle = isHover ? skill.color : "rgba(201,168,76,0.3)";
    ctx.lineWidth = isHover ? 2.5 : 1;
    if (isHover) { ctx.shadowColor = skill.color; ctx.shadowBlur = 16; }
    ctx.strokeRect(0, 0, cardW, cardH);
    ctx.shadowBlur = 0;

    // Inner glow
    if (isHover) {
      const g = ctx.createLinearGradient(0, 0, 0, cardH);
      g.addColorStop(0, `${skill.color}22`);
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cardW, cardH);
    }

    // Color band at top
    ctx.fillStyle = skill.color + "55";
    ctx.fillRect(0, 0, cardW, 50);
    ctx.fillStyle = skill.color;
    ctx.fillRect(0, 48, cardW, 2);

    // Skill icon area (large letter)
    ctx.font = "bold 32px 'Cinzel Decorative', serif";
    ctx.fillStyle = skill.color;
    ctx.shadowColor = skill.color; ctx.shadowBlur = 12;
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), cardW / 2, 34);
    ctx.shadowBlur = 0;

    // Name
    ctx.font = "bold 13px 'Cinzel Decorative', serif";
    ctx.fillStyle = isHover ? "#fff" : C.cream;
    ctx.fillText(skill.name, cardW / 2, 82);

    // Divider
    ctx.strokeStyle = isHover ? skill.color + "99" : "rgba(201,168,76,0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(20, 96); ctx.lineTo(cardW - 20, 96); ctx.stroke();

    // Description
    ctx.font = "11px 'IM Fell English', serif";
    ctx.fillStyle = "rgba(220,210,195,0.8)";
    const lines = skill.desc.split("\n");
    lines.forEach((line, li) => ctx.fillText(line, cardW / 2, 120 + li * 20));

    // Prompt
    if (isHover) {
      ctx.fillStyle = skill.color;
      ctx.font = "9px 'Cinzel Decorative', serif";
      ctx.fillText("CLAIM  THIS  BOON", cardW / 2, cardH - 20);
    }

    ctx.restore();
  });
}

// ── Torch + vignette ──────────────────────────────────────────────────────────
function drawTorchlight(ctx: CanvasRenderingContext2D, px: number, py: number, camX: number, camY: number, t: number, invisible: boolean) {
  const sx = px - camX; const sy = py - camY;
  if (!isFinite(sx) || !isFinite(sy)) return;
  const pulse = Math.sin(t * 0.06) * 18 + Math.sin(t * 0.11) * 10;
  const outerR = invisible ? 180 : 340 + pulse * 0.5;
  const grad = ctx.createRadialGradient(sx, sy, (invisible ? 40 : 110) + pulse * 0.2, sx, sy, outerR);
  grad.addColorStop(0, invisible ? "rgba(80,40,120,0.0)" : "rgba(255,200,100,0.0)");
  grad.addColorStop(0.4, invisible ? "rgba(60,20,100,0.15)" : "rgba(255,180,80,0.08)");
  grad.addColorStop(0.7, "rgba(20,10,30,0.55)");
  grad.addColorStop(1, "rgba(5,3,10,0.95)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CW, CH);
}

function drawVignette(ctx: CanvasRenderingContext2D) {
  const grad = ctx.createRadialGradient(CW / 2, CH / 2, CH * 0.2, CW / 2, CH / 2, CW * 0.82);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.72)");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, CW, CH);
}

// ── Title screen ──────────────────────────────────────────────────────────────
function drawTitle(ctx: CanvasRenderingContext2D, s: GameState) {
  const t = s.time;
  ctx.fillStyle = "#0a0810"; ctx.fillRect(0, 0, CW, CH);
  for (const e of s.embers) {
    const alpha = (e.life / e.maxLife) * 0.8;
    ctx.fillStyle = `rgba(255,${140 + Math.floor(Math.random() * 60)},20,${alpha})`;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.life / e.maxLife * 2.5, 0, Math.PI * 2); ctx.fill();
  }
  drawVignette(ctx);
  ctx.textAlign = "center";
  ctx.shadowColor = C.gold; ctx.shadowBlur = 30;
  ctx.fillStyle = C.gold;
  ctx.font = `bold ${Math.floor(52 + Math.sin(t * 0.03) * 2)}px 'Cinzel Decorative', serif`;
  ctx.fillText("ASHEN KNIGHT", CW / 2, CH / 2 - 60); ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(200,180,150,0.6)"; ctx.font = "13px 'IM Fell English', serif";
  ctx.fillText("A dungeon crawl beyond the veil", CW / 2, CH / 2 - 28);
  ctx.strokeStyle = "rgba(201,168,76,0.35)"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(CW / 2 - 180, CH / 2 - 10); ctx.lineTo(CW / 2 + 180, CH / 2 - 10); ctx.stroke();
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.07);
  ctx.fillStyle = `rgba(232,224,208,${pulse})`; ctx.font = "15px 'Cinzel Decorative', serif";
  ctx.fillText("PRESS  ENTER  TO  BEGIN", CW / 2, CH / 2 + 30);
  ctx.fillStyle = "rgba(184,174,156,0.4)"; ctx.font = "10px 'IM Fell English', serif";
  ctx.fillText("WASD · Arrows to move   ·   Click to strike   ·   E for Phantom Step", CW / 2, CH / 2 + 62);
  ctx.fillText("Click the game window first to capture keyboard input", CW / 2, CH / 2 + 80);
}

function drawOverlay(ctx: CanvasRenderingContext2D, s: GameState) {
  if (s.mode === "waveclear") {
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillRect(0, 0, CW, CH);
    ctx.textAlign = "center"; ctx.fillStyle = C.gold;
    ctx.shadowColor = C.gold; ctx.shadowBlur = 20;
    ctx.font = "bold 36px 'Cinzel Decorative', serif";
    ctx.fillText(`WAVE  ${s.wave - 1}  CLEARED`, CW / 2, CH / 2 - 20); ctx.shadowBlur = 0;
    ctx.fillStyle = C.cream; ctx.font = "13px 'IM Fell English', serif";
    ctx.fillText(s.wave <= WAVES.length ? "The darkness deepens..." : "Prepare for the final assault", CW / 2, CH / 2 + 18);
    const pulse = 0.4 + 0.4 * Math.sin(s.time * 0.1);
    ctx.fillStyle = `rgba(201,168,76,${pulse})`; ctx.font = "11px 'Cinzel Decorative', serif";
    ctx.fillText("Next wave incoming...", CW / 2, CH / 2 + 50);
  }
  if (s.mode === "gameover") {
    ctx.fillStyle = "rgba(0,0,0,0.78)"; ctx.fillRect(0, 0, CW, CH);
    ctx.textAlign = "center"; ctx.fillStyle = "#cc1122";
    ctx.shadowColor = "#ff0022"; ctx.shadowBlur = 25;
    ctx.font = "bold 44px 'Cinzel Decorative', serif";
    ctx.fillText("YOU HAVE FALLEN", CW / 2, CH / 2 - 40); ctx.shadowBlur = 0;
    ctx.fillStyle = C.cream; ctx.font = "15px 'IM Fell English', serif";
    ctx.fillText(`Souls Collected: ${s.player.souls}`, CW / 2, CH / 2 + 10);
    ctx.fillText(`Reached Wave ${s.wave}`, CW / 2, CH / 2 + 34);
    const pulse = 0.5 + 0.5 * Math.sin(s.time * 0.1);
    ctx.fillStyle = `rgba(232,224,208,${pulse})`; ctx.font = "12px 'Cinzel Decorative', serif";
    ctx.fillText("PRESS  ENTER  TO  RISE  AGAIN", CW / 2, CH / 2 + 78);
  }
  if (s.mode === "victory") {
    ctx.fillStyle = "rgba(0,0,0,0.72)"; ctx.fillRect(0, 0, CW, CH);
    ctx.textAlign = "center"; ctx.fillStyle = C.gold;
    ctx.shadowColor = C.gold; ctx.shadowBlur = 28;
    ctx.font = "bold 36px 'Cinzel Decorative', serif";
    ctx.fillText("THE DARKNESS IS VANQUISHED", CW / 2, CH / 2 - 50); ctx.shadowBlur = 0;
    ctx.fillStyle = C.cream; ctx.font = "15px 'IM Fell English', serif";
    ctx.fillText("The knight's legend shall endure.", CW / 2, CH / 2 - 10);
    ctx.fillText(`Souls: ${s.player.souls}   ·   All ${WAVES.length} Waves Survived`, CW / 2, CH / 2 + 20);
    const pulse = 0.5 + 0.5 * Math.sin(s.time * 0.08);
    ctx.fillStyle = `rgba(201,168,76,${pulse})`; ctx.font = "11px 'Cinzel Decorative', serif";
    ctx.fillText("PRESS  ENTER  TO  PLAY  AGAIN", CW / 2, CH / 2 + 68);
  }
}

// ── Main game component ────────────────────────────────────────────────────────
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

    function startGame(s: GameState) {
      const prev = s.player;
      Object.assign(s, mkState());
      s.player = mkPlayer();
      s.mode = "playing";
      s.wave = 1;
      spawnWave(s, 0);
    }

    function spawnEmbers(s: GameState) {
      while (s.embers.length < 50) {
        s.embers.push({ x: Math.random() * CW, y: CH + 10, vx: (Math.random() - 0.5) * 0.6, vy: -(0.4 + Math.random() * 1.2), life: 120 + Math.random() * 200, maxLife: 120 + Math.random() * 200 });
      }
    }

    // ── Input ──────────────────────────────────────────────────────────────
    const onKeyDown = (e: KeyboardEvent) => {
      s.keys.add(e.code);
      if (e.code === "Enter") {
        if (s.mode === "title") startGame(s);
        else if (s.mode === "gameover" || s.mode === "victory") startGame(s);
      }
      if (e.code === "KeyE" && s.mode === "playing") {
        if (s.player.phantomCharges > 0 && s.player.phantomTimer <= 0) {
          s.player.phantomCharges--;
          s.player.phantomTimer = 60 * 8;
        }
      }
      if (s.mode === "skillpick") {
        if (e.code === "Digit1") applySkill(0);
        if (e.code === "Digit2") applySkill(1);
        if (e.code === "Digit3") applySkill(2);
      }
      if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => s.keys.delete(e.code);

    const onMouseMove = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const mx = (e.clientX - r.left) * (CW / r.width);
      const my = (e.clientY - r.top) * (CH / r.height);
      s.mouseWx = s.camera.x + mx;
      s.mouseWy = s.camera.y + my;
      if (s.mode === "skillpick") {
        const choices = s.skillChoices;
        const cardW = 210; const cardH = 260;
        const totalW = choices.length * cardW + (choices.length - 1) * 24;
        const startX = (CW - totalW) / 2;
        const cy = (CH - cardH) / 2 + 20;
        s.hoverSkill = -1;
        choices.forEach((_, i) => {
          const cx = startX + i * (cardW + 24);
          if (mx >= cx && mx <= cx + cardW && my >= cy && my <= cy + cardH) s.hoverSkill = i;
        });
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const r = canvas.getBoundingClientRect();
      const mx = (e.clientX - r.left) * (CW / r.width);
      const my = (e.clientY - r.top) * (CH / r.height);
      s.mouseWx = s.camera.x + mx;
      s.mouseWy = s.camera.y + my;

      if (s.mode === "skillpick") {
        if (s.hoverSkill >= 0) applySkill(s.hoverSkill);
        return;
      }
      if (s.mode === "playing" && s.player.attackCooldown <= 0 && s.player.attackTimer <= 0) {
        const dx = s.mouseWx - s.player.x;
        const dy = s.mouseWy - s.player.y;
        s.player.facing = Math.atan2(dy, dx) + Math.PI / 2;
        s.player.attackTimer = 22;
        s.player.attackCooldown = Math.round(28 / s.player.attackSpeedMulti);
      }
    };

    function applySkill(idx: number) {
      if (idx < 0 || idx >= s.skillChoices.length) return;
      s.skillChoices[idx].apply(s.player);
      s.skillChoices = [];
      s.mode = "waveclear";
      s.waveTimer = 120;
    }

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("keyup", onKeyUp);

    // ── Update ─────────────────────────────────────────────────────────────
    function update(s: GameState) {
      // Guard against stale HMR state
      if (!s.floatTexts) s.floatTexts = [];
      if (!s.skillChoices) s.skillChoices = [];
      s.time++;
      if (s.mode === "title") {
        spawnEmbers(s);
        for (const e of s.embers) { e.x += e.vx; e.y += e.vy; e.life--; }
        s.embers = s.embers.filter(e => e.life > 0 && e.y > -10);
        return;
      }
      if (s.mode === "waveclear") {
        s.waveTimer--;
        if (s.waveTimer <= 0) { s.mode = "playing"; spawnWave(s, s.wave - 1); }
        return;
      }
      if (s.mode === "skillpick") return;
      if (s.mode !== "playing") return;

      const p = s.player;

      // Regen
      if (p.regen > 0) {
        p.regenAccum += p.regen / 60;
        while (p.regenAccum >= 1) { p.hp = Math.min(p.hp + 1, p.maxHp); p.regenAccum -= 1; }
      }
      if (p.phantomTimer > 0) p.phantomTimer--;

      // Movement (open world, no clamping)
      let mx = 0, my = 0;
      if (s.keys.has("KeyW") || s.keys.has("ArrowUp")) my -= 1;
      if (s.keys.has("KeyS") || s.keys.has("ArrowDown")) my += 1;
      if (s.keys.has("KeyA") || s.keys.has("ArrowLeft")) mx -= 1;
      if (s.keys.has("KeyD") || s.keys.has("ArrowRight")) mx += 1;
      if (mx !== 0 && my !== 0) { mx *= 0.707; my *= 0.707; }
      const spd = 3.0 * p.speedMulti;
      p.vx = lerp(p.vx, mx * spd, 0.22);
      p.vy = lerp(p.vy, my * spd, 0.22);
      p.x += p.vx; p.y += p.vy;  // No boundary clamping — open world

      if (p.attackTimer > 0) p.attackTimer--;
      if (p.attackCooldown > 0) p.attackCooldown--;
      if (p.iframes > 0) p.iframes--;

      // Sword hit
      if (p.attackTimer > 5 && p.attackTimer <= 18) {
        const hitRange = 65 + p.swordRange;
        const hitArc = 0.75 + p.swordArc;
        for (const e of s.enemies) {
          if (e.iframes > 0) continue;
          const dx = e.x - p.x; const dy = e.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d < hitRange) {
            const angleToE = Math.atan2(dy, dx) + Math.PI / 2;
            let angleDiff = ((angleToE - p.facing) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
            if (angleDiff > Math.PI) angleDiff = Math.PI * 2 - angleDiff;
            if (angleDiff < hitArc) {
              const dmg = Math.round((18 + Math.floor(Math.random() * 10)) * p.dmgMulti);
              e.hp -= dmg;
              e.iframes = 12;
              const klen = Math.max(0.01, d);
              e.vx += (dx / klen) * 6; e.vy += (dy / klen) * 6;
              s.floatTexts.push({ x: e.x, y: e.y - 20, text: `-${dmg}`, life: 40, color: "#ff8822" });
              for (let i = 0; i < 6; i++) {
                const a = Math.random() * Math.PI * 2;
                s.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * (1 + Math.random() * 3), vy: Math.sin(a) * (1 + Math.random() * 3), life: 16 + Math.floor(Math.random() * 10), maxLife: 26, r: 2 + Math.random() * 2, color: Math.random() < 0.5 ? "#ff6622" : "#ffcc44" });
              }
            }
          }
          // Twin blade second arc
          if (p.twinBlade && d < hitRange * 0.65) {
            if (!e.iframes) {
              const dmg2 = Math.round((10 + Math.floor(Math.random() * 6)) * p.dmgMulti);
              e.hp -= dmg2; e.iframes = 8;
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
        e.stateTimer--; e.wobble += 0.05;
        e.vx *= 0.85; e.vy *= 0.85;

        const invisible = p.phantomTimer > 0;
        const effectiveAggroR = invisible ? stats.aggroR * 0.2 : stats.aggroR;

        if (e.type === "bat") {
          if (d < effectiveAggroR) {
            e.vx += (dx / d) * stats.spd * 0.3 + Math.cos(e.wobble) * 0.35;
            e.vy += (dy / d) * stats.spd * 0.3 + Math.sin(e.wobble * 1.3) * 0.35;
          } else { e.vx += Math.cos(e.wobble * 0.5) * 0.3; e.vy += Math.sin(e.wobble * 0.7) * 0.3; }
        } else if (e.type === "goblin") {
          if (d < effectiveAggroR) {
            const zigzag = Math.sin(e.wobble * 2) * 2;
            const px2 = -dy / d; const py2 = dx / d;
            e.vx += (dx / d) * stats.spd * 0.25 + px2 * zigzag * 0.15;
            e.vy += (dy / d) * stats.spd * 0.25 + py2 * zigzag * 0.15;
          } else { e.vx += (Math.random() - 0.5) * 0.4; e.vy += (Math.random() - 0.5) * 0.4; }
        } else if (e.type === "skeleton") {
          if (d < effectiveAggroR) { e.vx += (dx / d) * stats.spd * 0.18; e.vy += (dy / d) * stats.spd * 0.18; }
        } else if (e.type === "ogre") {
          if (e.state === "wander") {
            if (d < effectiveAggroR) { e.state = "charge"; e.chargeDir = { x: dx / d, y: dy / d }; e.stateTimer = 65; }
            else { e.vx += (Math.random() - 0.5) * 0.3; e.vy += (Math.random() - 0.5) * 0.3; }
          } else { e.vx += e.chargeDir.x * 0.9; e.vy += e.chargeDir.y * 0.9; if (e.stateTimer <= 0) { e.state = "wander"; e.stateTimer = 90; } }
        } else if (e.type === "dragon") {
          if (d < effectiveAggroR) {
            e.vx += (dx / d) * stats.spd * 0.12; e.vy += (dy / d) * stats.spd * 0.12;
            e.fireTimer--;
            if (e.fireTimer <= 0 && !invisible) {
              e.fireTimer = 120;
              for (let i = 0; i < 5; i++) {
                const spread = (Math.random() - 0.5) * 0.4;
                const angle = Math.atan2(dy, dx) + spread;
                s.projectiles.push({ x: e.x, y: e.y, vx: Math.cos(angle) * 4.5, vy: Math.sin(angle) * 4.5, life: 60 });
              }
            }
          }
        }
        const spd2 = Math.hypot(e.vx, e.vy);
        if (spd2 > stats.spd * 2.5) { e.vx = (e.vx / spd2) * stats.spd * 2.5; e.vy = (e.vy / spd2) * stats.spd * 2.5; }
        e.x += e.vx; e.y += e.vy;  // No boundary — open world

        // Contact damage
        if (d < 28 && p.iframes <= 0 && p.phantomTimer <= 0) {
          let rawDmg = stats.dmg;
          if (p.forceField > 0) { p.forceField--; rawDmg = 0; s.floatTexts.push({ x: p.x, y: p.y - 30, text: "SHIELD!", life: 40, color: C.ffBlue }); }
          const actualDmg = Math.round(rawDmg * (1 - p.ironSkin));
          p.hp -= actualDmg;
          p.iframes = 70;
          const repel = { x: -(dx / (d || 1)) * 5, y: -(dy / (d || 1)) * 5 };
          p.vx += repel.x; p.vy += repel.y;
          e.vx += (dx / (d || 1)) * 3; e.vy += (dy / (d || 1)) * 3;
          if (actualDmg > 0) s.floatTexts.push({ x: p.x, y: p.y - 30, text: `-${actualDmg}`, life: 40, color: "#ff2244" });
        }
      }

      // Remove dead enemies
      const dead = s.enemies.filter(e => e.hp <= 0);
      for (const e of dead) {
        p.souls += ESTATS[e.type].souls;
        if (p.soulHarvest) { p.hp = Math.min(p.hp + 8, p.maxHp); s.floatTexts.push({ x: p.x, y: p.y - 30, text: "+8 HP", life: 40, color: "#44cc88" }); }
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          s.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * (1 + Math.random() * 2.5), vy: Math.sin(a) * (1 + Math.random() * 2.5), life: 30 + Math.floor(Math.random() * 20), maxLife: 50, r: 3 + Math.random() * 3, color: Math.random() < 0.5 ? C.soulOrb : C.soulGlow });
        }
        s.orbs.push({ x: e.x, y: e.y, vy: -1.5, life: 90 });
      }
      s.enemies = s.enemies.filter(e => e.hp > 0);

      // Projectiles
      for (const proj of s.projectiles) {
        proj.x += proj.vx; proj.y += proj.vy; proj.life--;
        s.particles.push({ x: proj.x, y: proj.y, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, life: 10, maxLife: 10, r: 4 + Math.random() * 3, color: Math.random() < 0.5 ? C.dragonFire : C.fireGlow });
        if (p.iframes <= 0 && p.phantomTimer <= 0 && Math.hypot(proj.x - p.x, proj.y - p.y) < 20) {
          let rawDmg = 15;
          if (p.forceField > 0) { p.forceField--; rawDmg = 0; }
          const actualDmg = Math.round(rawDmg * (1 - p.ironSkin));
          p.hp -= actualDmg; p.iframes = 50; proj.life = 0;
          if (actualDmg > 0) s.floatTexts.push({ x: p.x, y: p.y - 30, text: `-${actualDmg}`, life: 40, color: "#ff6622" });
        }
      }
      s.projectiles = s.projectiles.filter(p2 => p2.life > 0);

      for (const part of s.particles) { part.x += part.vx; part.y += part.vy; part.vx *= 0.92; part.vy *= 0.92; part.life--; }
      s.particles = s.particles.filter(p2 => p2.life > 0);
      for (const orb of s.orbs) { orb.y += orb.vy; orb.vy -= 0.04; orb.life--; }
      s.orbs = s.orbs.filter(o => o.life > 0);
      for (const ft of s.floatTexts) { ft.y -= 0.8; ft.life--; }
      s.floatTexts = s.floatTexts.filter(ft => ft.life > 0);

      // Camera
      const targetCamX = p.x - CW / 2; const targetCamY = p.y - CH / 2;
      s.camera.x = lerp(s.camera.x, targetCamX, 0.1);
      s.camera.y = lerp(s.camera.y, targetCamY, 0.1);

      if (p.hp <= 0) { p.hp = 0; s.mode = "gameover"; return; }

      if (s.enemies.length === 0) {
        if (s.wave >= WAVES.length) { s.mode = "victory"; return; }
        s.wave++;
        s.mode = "skillpick";
        s.skillChoices = pickSkills(3);
        s.hoverSkill = -1;
      }
    }

    // ── Render ─────────────────────────────────────────────────────────────
    function render(s: GameState) {
      ctx.clearRect(0, 0, CW, CH);
      if (s.mode === "title") { drawTitle(ctx, s); return; }

      const cam = s.camera;
      drawBackground(ctx, cam.x, cam.y);

      for (const orb of s.orbs) {
        const sx = orb.x - cam.x; const sy = orb.y - cam.y;
        ctx.save(); ctx.globalAlpha = orb.life / 90;
        ctx.fillStyle = C.soulGlow; ctx.shadowColor = C.soulGlow; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      for (const part of s.particles) {
        const sx = part.x - cam.x; const sy = part.y - cam.y;
        if (sx < -20 || sx > CW + 20 || sy < -20 || sy > CH + 20) continue;
        ctx.save(); ctx.globalAlpha = part.life / part.maxLife;
        ctx.fillStyle = part.color; ctx.shadowColor = part.color; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.arc(sx, sy, part.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      for (const proj of s.projectiles) {
        const sx = proj.x - cam.x; const sy = proj.y - cam.y;
        ctx.save(); ctx.fillStyle = C.dragonFire; ctx.shadowColor = C.dragonFire; ctx.shadowBlur = 15;
        ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }

      // Enemies
      for (const e of s.enemies) {
        const sx = e.x - cam.x; const sy = e.y - cam.y;
        if (sx < -80 || sx > CW + 80 || sy < -80 || sy > CH + 80) continue;
        switch (e.type) {
          case "bat":      drawBat(ctx, sx, sy, s.time + e.id * 7, e.iframes); break;
          case "goblin":   drawGoblin(ctx, sx, sy, s.time + e.id * 5, e.iframes); break;
          case "skeleton": drawSkeleton(ctx, sx, sy, s.time + e.id * 3, e.iframes); break;
          case "ogre":     drawOgre(ctx, sx, sy, s.time + e.id * 4, e.iframes); break;
          case "dragon":   drawDragon(ctx, sx, sy, s.time + e.id * 2, e.iframes); break;
        }
        // Enemy HP bar
        if (e.hp < e.maxHp) {
          const bx = sx - 20; const by = sy - ESTATS[e.type].size - 16;
          ctx.fillStyle = "#1a0008"; ctx.fillRect(bx, by, 40, 5);
          ctx.fillStyle = "#cc0020"; ctx.fillRect(bx, by, 40 * (e.hp / e.maxHp), 5);
        }
      }

      // Player
      const psX = s.player.x - cam.x; const psY = s.player.y - cam.y;
      drawKnight(ctx, psX, psY, s.player.facing, s.player.attackTimer, s.player.iframes, s.time, s.player);

      // Float texts
      for (const ft of s.floatTexts) {
        const fx = ft.x - cam.x; const fy = ft.y - cam.y;
        ctx.save(); ctx.globalAlpha = ft.life / 40;
        ctx.fillStyle = ft.color; ctx.shadowColor = ft.color; ctx.shadowBlur = 8;
        ctx.font = "bold 12px 'Cinzel Decorative', serif"; ctx.textAlign = "center";
        ctx.fillText(ft.text, fx, fy); ctx.restore();
      }

      drawTorchlight(ctx, s.player.x, s.player.y, cam.x, cam.y, s.time, s.player.phantomTimer > 0);
      drawVignette(ctx);
      drawHUD(ctx, s.player, s.wave);

      if (s.mode === "skillpick") drawSkillPicker(ctx, s.skillChoices, s.hoverSkill, s.time);
      else if (s.mode !== "playing") drawOverlay(ctx, s);
    }

    let last = 0;
    function loop(ts: number) {
      if (ts - last >= 16) { last = ts; update(s); render(s); }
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
      <canvas ref={canvasRef} width={CW} height={CH} tabIndex={0} className="game-canvas"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
    </div>
  );
}
