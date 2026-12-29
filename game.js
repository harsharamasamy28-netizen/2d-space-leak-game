(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startMenu = document.getElementById("start-menu");
  const pauseMenu = document.getElementById("pause-menu");
  const completeMenu = document.getElementById("complete-menu");
  const gameoverMenu = document.getElementById("gameover-menu");
  const gameoverLevel = document.getElementById("gameover-level");
  const gameoverScore = document.getElementById("gameover-score");
  const gameoverRepairs = document.getElementById("gameover-repairs");
  const retryBtn = document.getElementById("retry-btn");
  const gameoverMenuBtn = document.getElementById("gameover-menu-btn");
  const completeTitle = document.getElementById("complete-title");
  const completeO2 = document.getElementById("complete-o2");
  const completeScore = document.getElementById("complete-score");
  const completeRepairs = document.getElementById("complete-repairs");
  const hud = document.getElementById("hud");
  const o2Bar = document.getElementById("o2-bar");
  const o2Text = document.getElementById("o2-text");
  const scoreText = document.getElementById("score-text");
  const repairsText = document.getElementById("repairs-text");
  const hullDot = document.getElementById("hull-dot");
  const hullStatus = document.getElementById("hull-status");
  const startBtn = document.getElementById("start-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const menuBtn = document.getElementById("menu-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const continueBtn = document.getElementById("continue-btn");
  const restartBtn = document.getElementById("restart-btn");

  // Logical coordinate system (scales smoothly to any screen)
  const WORLD_W = 1280;
  const WORLD_H = 720;

  // Spaceship interior hull bounds
  const SHIP = {
    x: 150,
    y: 120,
    w: 980,
    h: 480,
    wall: 28,
    corner: 46,
  };

  // Walkable floor area inside the walls
  const FLOOR = {
    x: SHIP.x + SHIP.wall,
    y: SHIP.y + SHIP.wall,
    w: SHIP.w - SHIP.wall * 2,
    h: SHIP.h - SHIP.wall * 2,
  };

  // Solid interior props (player collides with these)
  const OBSTACLES = [
    // Main bridge console (right-center)
    { id: "console", x: 960, y: 292, w: 96, h: 136, label: "NAV" },
    // Reactor core housing (left-center)
    { id: "reactor", x: 214, y: 280, w: 102, h: 160, label: "CORE" },
    // Storage crate (top-left)
    { id: "crate-1", x: 380, y: 174, w: 68, h: 48, label: "O2" },
    // Supply crate (bottom-right)
    { id: "crate-2", x: 820, y: 496, w: 72, h: 46, label: "KIT" },
  ];

  // Viewport windows along top and bottom walls
  const WINDOWS = [
    { x: 480, y: SHIP.y + 5, w: 140, h: 18 },
    { x: 700, y: SHIP.y + 5, w: 140, h: 18 },
    { x: 480, y: SHIP.y + SHIP.h - 23, w: 140, h: 18 },
    { x: 700, y: SHIP.y + SHIP.h - 23, w: 140, h: 18 },
  ];

  // Game state: "MENU" | "PLAYING" | "PAUSED"
  let state = "MENU";
  let lastTime = 0;
  let elapsed = 0;

  // Input state
  const keys = new Set();

  // Player state
  const player = {
    x: WORLD_W / 2,
    y: WORLD_H / 2,
    vx: 0,
    vy: 0,
    radius: 20,
    speed: 310,
    boostSpeed: 430,
    accel: 2400,
    friction: 13,
    angle: 0,
    walkPhase: 0,
    stepTimer: 0,
    boosting: false,
    hitFlash: 0,
    bumpCooldown: 0,
  };

  // Ambient dust / thruster / air leak / spark particles
  const particles = [];

  // Floating feedback popups (e.g., "-6% O2", "+125")
  const popups = [];

  function spawnPopup(x, y, text, color) {
    popups.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  // Phase 4 & 5: Level room environments, leaks, static props & moving blockers
  const LEVEL_ROOMS = {
    1: {
      name: "DECK A · BRIDGE",
      floorColor: "#141d2b",
      laneColor: "rgba(45, 68, 98, 0.28)",
      dashColor: "rgba(77, 212, 255, 0.18)",
      wallColor: "#202b3d",
      wallStroke: "#485d7a",
      pipeAccent: "rgba(77, 212, 255, 0.4)",
      decal: "NSV AETHER  ·  DECK A",
      obstacles: OBSTACLES,
      leaks: [
        { x: 640, y: FLOOR.y + 4, side: "top" },
        { x: 430, y: FLOOR.y + FLOOR.h - 4, side: "bottom" },
        { x: 920, y: FLOOR.y + 4, side: "top" },
      ],
      movers: [],
    },
    2: {
      name: "DECK B · CARGO BAY",
      floorColor: "#1c1f24",
      laneColor: "rgba(180, 128, 48, 0.12)",
      dashColor: "rgba(255, 184, 77, 0.28)",
      wallColor: "#2b2f38",
      wallStroke: "#6b6559",
      pipeAccent: "rgba(255, 184, 77, 0.5)",
      decal: "NSV AETHER  ·  CARGO BAY B",
      obstacles: [
        { id: "crate-1", x: 250, y: 200, w: 80, h: 60, label: "FUEL" },
        { id: "crate-2", x: 950, y: 460, w: 80, h: 60, label: "CELL" },
        { id: "console", x: 592, y: 318, w: 96, h: 84, label: "CTRL" },
      ],
      leaks: [
        { x: 340, y: FLOOR.y + 4, side: "top" },
        { x: 760, y: FLOOR.y + FLOOR.h - 4, side: "bottom" },
        { x: 980, y: FLOOR.y + 4, side: "top" },
        { x: 520, y: FLOOR.y + FLOOR.h - 4, side: "bottom" },
      ],
      movers: [
        // Vertical patrolling cargo blocker (left lane)
        { x: 420, y: 220, w: 54, h: 74, axis: "y", min: 195, max: 465, speed: 62, dir: 1 },
        // Horizontal patrolling cargo blocker (upper lane)
        { x: 660, y: 205, w: 84, h: 48, axis: "x", min: 520, max: 880, speed: 70, dir: 1 },
        // Vertical patrolling cargo blocker (right lane)
        { x: 830, y: 390, w: 54, h: 74, axis: "y", min: 210, max: 470, speed: 58, dir: -1 },
      ],
    },
    3: {
      name: "DECK C · REACTOR CORE",
      floorColor: "#171826",
      laneColor: "rgba(125, 92, 230, 0.14)",
      dashColor: "rgba(165, 130, 255, 0.28)",
      wallColor: "#242238",
      wallStroke: "#6d609e",
      pipeAccent: "rgba(165, 130, 255, 0.5)",
      decal: "NSV AETHER  ·  REACTOR CORE C",
      obstacles: [
        { id: "reactor", x: 589, y: 280, w: 102, h: 160, label: "CORE" },
        { id: "crate-1", x: 240, y: 185, w: 68, h: 48, label: "O2" },
        { id: "crate-2", x: 960, y: 485, w: 72, h: 46, label: "KIT" },
      ],
      leaks: [
        { x: 380, y: FLOOR.y + 4, side: "top", size: "small" },
        { x: 880, y: FLOOR.y + 4, side: "top", size: "medium" },
        { x: 380, y: FLOOR.y + FLOOR.h - 4, side: "bottom", size: "large" },
        { x: 880, y: FLOOR.y + FLOOR.h - 4, side: "bottom", size: "medium" },
      ],
      movers: [
        { x: 430, y: 230, w: 54, h: 74, axis: "y", min: 200, max: 460, speed: 78, dir: 1 },
        { x: 790, y: 390, w: 54, h: 74, axis: "y", min: 200, max: 460, speed: 78, dir: -1 },
        { x: 560, y: 195, w: 84, h: 46, axis: "x", min: 440, max: 820, speed: 82, dir: 1 },
      ],
      hazards: [],
    },
    4: {
      name: "DECK D · POWER GRID",
      floorColor: "#141a21",
      laneColor: "rgba(255, 224, 77, 0.08)",
      dashColor: "rgba(255, 224, 77, 0.28)",
      wallColor: "#222933",
      wallStroke: "#6d7d5e",
      pipeAccent: "rgba(255, 224, 77, 0.55)",
      decal: "NSV AETHER  ·  POWER GRID D",
      obstacles: [
        { id: "console", x: 592, y: 300, w: 96, h: 120, label: "GRID" },
        { id: "crate-1", x: 250, y: 455, w: 72, h: 48, label: "FUSE" },
        { id: "crate-2", x: 960, y: 210, w: 72, h: 48, label: "COIL" },
      ],
      leaks: [
        { x: 360, y: FLOOR.y + 4, side: "top", size: "small" },
        { x: 720, y: FLOOR.y + 4, side: "top", size: "large" },
        { x: 920, y: FLOOR.y + FLOOR.h - 4, side: "bottom", size: "medium" },
        { x: 480, y: FLOOR.y + FLOOR.h - 4, side: "bottom", size: "small" },
      ],
      movers: [
        { x: 440, y: 220, w: 54, h: 74, axis: "y", min: 205, max: 455, speed: 74, dir: 1 },
        { x: 820, y: 370, w: 54, h: 74, axis: "y", min: 205, max: 455, speed: 74, dir: -1 },
      ],
      hazards: [
        { x: 360, y: 310, r: 42, period: 5.0, offset: 0.0 },
        { x: 640, y: 215, r: 38, period: 4.6, offset: 1.6 },
        { x: 720, y: 455, r: 42, period: 5.2, offset: 0.8 },
        { x: 940, y: 350, r: 38, period: 4.8, offset: 2.5 },
      ],
    },
    5: {
      name: "DECK E · EMERGENCY CORE",
      floorColor: "#1b1418",
      laneColor: "rgba(255, 77, 94, 0.12)",
      dashColor: "rgba(255, 92, 92, 0.34)",
      wallColor: "#2d1d24",
      wallStroke: "#8a4b58",
      pipeAccent: "rgba(255, 92, 92, 0.6)",
      decal: "NSV AETHER  ·  FINAL DECK E",
      obstacles: [
        { id: "reactor", x: 589, y: 280, w: 102, h: 160, label: "CORE" },
        { id: "crate-1", x: 240, y: 190, w: 70, h: 48, label: "O2" },
        { id: "crate-2", x: 960, y: 480, w: 70, h: 48, label: "SEAL" },
      ],
      leaks: [
        { x: 340, y: FLOOR.y + 4, side: "top", size: "small" },
        { x: 640, y: FLOOR.y + 4, side: "top", size: "large" },
        { x: 930, y: FLOOR.y + 4, side: "top", size: "medium" },
        { x: 420, y: FLOOR.y + FLOOR.h - 4, side: "bottom", size: "medium" },
        { x: 860, y: FLOOR.y + FLOOR.h - 4, side: "bottom", size: "large" },
      ],
      movers: [
        { x: 430, y: 230, w: 54, h: 74, axis: "y", min: 205, max: 455, speed: 78, dir: 1 },
        { x: 790, y: 370, w: 54, h: 74, axis: "y", min: 205, max: 455, speed: 78, dir: -1 },
      ],
      hazards: [
        { x: 350, y: 360, r: 38, period: 5.0, offset: 0.2 },
        { x: 640, y: 210, r: 38, period: 4.8, offset: 1.5 },
        { x: 910, y: 330, r: 38, period: 5.2, offset: 2.6 },
      ],
      hasSurges: true,
    },
  };

  let level = 1;
  let score = 0;
  let repairsDone = 0;
  let oxygen = 100;
  let leaks = [];
  let activeObstacles = [];
  let movers = [];
  let hazards = [];
  let surgeState = "idle"; // "idle" | "warn" | "active"

  function getRoom(lvl) {
    if (lvl <= 1) return LEVEL_ROOMS[1];
    if (lvl === 2) return LEVEL_ROOMS[2];
    if (lvl === 3) return LEVEL_ROOMS[3];
    if (lvl === 4) return LEVEL_ROOMS[4];
    return LEVEL_ROOMS[5];
  }

  const BREACH_TYPES = {
    small: {
      scale: 0.72,
      color: "#4dd4ff",
      glowRgb: "77, 212, 255",
      repairRate: 1 / 1.2, // ~1.2s
      durationText: "1.2s",
      score: 75,
      label: "SMALL",
    },
    medium: {
      scale: 1.0,
      color: "#ffb84d",
      glowRgb: "255, 184, 77",
      repairRate: 1 / 2.2, // ~2.2s
      durationText: "2.2s",
      score: 125,
      label: "MEDIUM",
    },
    large: {
      scale: 1.32,
      color: "#ff5c5c",
      glowRgb: "255, 92, 92",
      repairRate: 1 / 3.4, // ~3.4s
      durationText: "3.4s",
      score: 200,
      label: "LARGE",
    },
  };

  function createLeaksForLevel(lvl) {
    const room = getRoom(lvl);
    return room.leaks.map((cfg) => {
      const size = cfg.size || "medium";
      const spec = BREACH_TYPES[size];
      return {
        x: cfg.x,
        y: cfg.y,
        side: cfg.side,
        size,
        spec,
        radius: 34 * spec.scale,
        interactRadius: 88 + 14 * spec.scale,
        active: true,
        progress: 0,
        repairRate: spec.repairRate,
        leakTimer: 0,
        sparkTimer: 0,
        sealedFlash: 0,
      };
    });
  }

  function createMoversForLevel(lvl) {
    const room = getRoom(lvl);
    return room.movers.map((m) => ({ ...m }));
  }

  function createHazardsForLevel(lvl) {
    const room = getRoom(lvl);
    return (room.hazards || []).map((h) => ({ ...h, phase: "safe", live: false, sparkTimer: 0 }));
  }

  // Parallax starfield
  const stars = Array.from({ length: 140 }, () => ({
    x: Math.random() * WORLD_W,
    y: Math.random() * WORLD_H,
    r: Math.random() * 1.8 + 0.4,
    speed: Math.random() * 24 + 8,
    alpha: Math.random() * 0.65 + 0.25,
  }));

  // Resize handling with devicePixelRatio
  let viewScale = 1;
  let viewOffsetX = 0;
  let viewOffsetY = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const scaleX = width / WORLD_W;
    const scaleY = height / WORLD_H;
    viewScale = Math.min(scaleX, scaleY);
    viewOffsetX = (width - WORLD_W * viewScale) / 2;
    viewOffsetY = (height - WORLD_H * viewScale) / 2;
  }

  window.addEventListener("resize", resize);
  resize();

  // UI state transitions
  function setState(next) {
    state = next;
    startMenu.classList.toggle("hidden", state !== "MENU");
    pauseMenu.classList.toggle("hidden", state !== "PAUSED");
    completeMenu.classList.toggle("hidden", state !== "COMPLETE");
    gameoverMenu.classList.toggle("hidden", state !== "GAMEOVER");
    hud.classList.toggle("hidden", state !== "PLAYING");
    if (state !== "PLAYING") {
      keys.clear();
    }
  }

  function startLevel(lvl, keepScore = false) {
    level = lvl;
    if (!keepScore) {
      score = 0;
      oxygen = 100;
    } else {
      oxygen = Math.min(100, oxygen + 15);
    }
    repairsDone = 0;
    const room = getRoom(level);
    activeObstacles = room.obstacles;
    movers = createMoversForLevel(level);
    hazards = createHazardsForLevel(level);
    leaks = createLeaksForLevel(level);

    player.x = level % 2 === 0 ? 260 : WORLD_W / 2;
    player.y = WORLD_H / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.walkPhase = 0;
    player.boosting = false;
    player.hitFlash = 0;
    player.bumpCooldown = 0;
    particles.length = 0;
    popups.length = 0;
    updateHud();
  }

  function resetPlayer() {
    startLevel(1, false);
  }

  function updateHud() {
    const pct = Math.max(0, Math.min(100, Math.round(oxygen)));
    const activeCount = leaks.filter((l) => l.active).length;
    o2Bar.style.width = `${pct}%`;
    o2Bar.classList.toggle("warn", pct <= 50 && pct > 25);
    o2Bar.classList.toggle("danger", pct <= 25);
    o2Text.textContent = `${pct}%`;
    scoreText.textContent = `${score}`;
    repairsText.textContent = `${repairsDone}/${leaks.length}`;

    if (activeCount > 0) {
      hullDot.className = "hud-dot warn";
      const suffix = level >= 5 && surgeState === "active" ? " · SURGE!" : "";
      hullStatus.textContent = `LEVEL ${level} · ${activeCount} LEAK${activeCount > 1 ? "S" : ""}${suffix}`;
    } else {
      hullDot.className = "hud-dot ok";
      hullStatus.textContent = `LEVEL ${level} · SEALED`;
    }
  }

  function showLevelComplete() {
    // Update & persist unlocked level and best score
    if (level < 5) {
      savedProgress.unlockedLevel = Math.max(savedProgress.unlockedLevel, level + 1);
    }
    if (score > savedProgress.bestScore) {
      savedProgress.bestScore = score;
    }
    saveProgress();
    refreshLevelSelect();

    if (level >= 5) {
      completeTitle.textContent = "MISSION COMPLETE";
      continueBtn.textContent = "PLAY AGAIN";
    } else {
      completeTitle.textContent = `LEVEL ${level} COMPLETE`;
      continueBtn.textContent = `CONTINUE TO LEVEL ${level + 1}`;
    }
    completeO2.textContent = `${Math.round(oxygen)}%`;
    completeScore.textContent = `${score}`;
    completeRepairs.textContent = `${repairsDone}/${leaks.length}`;
    setState("COMPLETE");
  }

  startBtn.addEventListener("click", () => {
    startLevel(1, false);
    setState("PLAYING");
  });

  resumeBtn.addEventListener("click", () => setState("PLAYING"));
  pauseBtn.addEventListener("click", () => {
    if (state === "PLAYING") setState("PAUSED");
  });
  menuBtn.addEventListener("click", () => {
    startLevel(1, false);
    setState("MENU");
  });
  restartBtn.addEventListener("click", () => {
    startLevel(1, false);
    setState("PLAYING");
  });
  function showGameOver() {
    gameoverLevel.textContent = `${level}`;
    gameoverScore.textContent = `${score}`;
    gameoverRepairs.textContent = `${repairsDone}/${leaks.length}`;
    setState("GAMEOVER");
  }

  continueBtn.addEventListener("click", () => {
    if (level >= 5) {
      startLevel(1, false);
    } else {
      startLevel(level + 1, true);
    }
    setState("PLAYING");
  });
  retryBtn.addEventListener("click", () => {
    startLevel(level, false);
    setState("PLAYING");
  });
  gameoverMenuBtn.addEventListener("click", () => {
    startLevel(1, false);
    setState("MENU");
  });

  const bestScoreBadge = document.getElementById("best-score-badge");
  const levelButtons = Array.from(document.querySelectorAll(".level-btn"));

  // Saved progress (localStorage)
  const SAVE_KEY = "spaceLeakProgress";
  let savedProgress = { unlockedLevel: 1, bestScore: 0 };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      savedProgress.unlockedLevel = Math.max(1, Math.min(5, Number(parsed.unlockedLevel) || 1));
      savedProgress.bestScore = Math.max(0, Number(parsed.bestScore) || 0);
    }
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }

  function saveProgress() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(savedProgress));
    } catch {
      // Ignore storage errors
    }
  }

  function refreshLevelSelect() {
    if (bestScoreBadge) bestScoreBadge.textContent = `BEST: ${savedProgress.bestScore}`;
    for (const btn of levelButtons) {
      const lvl = Number(btn.dataset.level);
      btn.disabled = lvl > savedProgress.unlockedLevel;
    }
  }

  for (const btn of levelButtons) {
    btn.addEventListener("click", () => {
      const lvl = Number(btn.dataset.level);
      if (lvl <= savedProgress.unlockedLevel) {
        startLevel(lvl, false);
        setState("PLAYING");
      }
    });
  }

  // Initialize preview room & leaks for the start menu background
  activeObstacles = getRoom(1).obstacles;
  movers = createMoversForLevel(1);
  leaks = createLeaksForLevel(1);
  refreshLevelSelect();

  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      e.preventDefault();
    }

    if (key === "escape" || key === "p") {
      if (state === "PLAYING") setState("PAUSED");
      else if (state === "PAUSED") setState("PLAYING");
      return;
    }

    if (key === "enter" && state === "MENU") {
      resetPlayer();
      setState("PLAYING");
      return;
    }

    keys.add(key);
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  // Prevent stuck keys if window/tab loses focus
  window.addEventListener("blur", () => {
    keys.clear();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) keys.clear();
  });

  // Collision helpers
  function resolveCircleRect(cx, cy, r, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < r * r) {
      const dist = Math.sqrt(distSq) || 0.001;
      const overlap = r - dist;
      return {
        x: cx + (dx / dist) * overlap,
        y: cy + (dy / dist) * overlap,
      };
    }
    return { x: cx, y: cy };
  }

  function spawnParticle(x, y, vx, vy, color, life) {
    particles.push({ x, y, vx, vy, color, life, maxLife: life, r: Math.random() * 2.6 + 1.4 });
  }

  // Update loop
  function update(dt) {
    elapsed += dt;

    // Drift starfield slowly
    for (const s of stars) {
      s.x -= s.speed * dt;
      if (s.x < -4) {
        s.x = WORLD_W + 4;
        s.y = Math.random() * WORLD_H;
      }
    }

    // Update floating popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const f = popups[i];
      f.life -= dt;
      if (f.life <= 0) {
        popups.splice(i, 1);
        continue;
      }
      f.y -= 34 * dt;
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    if (state !== "PLAYING") return;

    // Gather movement input (WASD + Arrow Keys)
    let ix = 0;
    let iy = 0;
    if (keys.has("w") || keys.has("arrowup")) iy -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iy += 1;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;

    const moving = ix !== 0 || iy !== 0;
    player.boosting = moving && keys.has("shift");
    const maxSpeed = player.boosting ? player.boostSpeed : player.speed;

    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;

      // Smooth acceleration toward target velocity
      const targetVx = ix * maxSpeed;
      const targetVy = iy * maxSpeed;
      const response = 1 - Math.exp(-(player.accel / maxSpeed) * dt);
      player.vx += (targetVx - player.vx) * response;
      player.vy += (targetVy - player.vy) * response;

      // Smoothly rotate astronaut toward movement direction
      const targetAngle = Math.atan2(iy, ix);
      let diff = targetAngle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.angle += diff * Math.min(1, dt * 16);

      player.walkPhase += dt * (player.boosting ? 15 : 11);
      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        player.stepTimer = player.boosting ? 0.045 : 0.085;
        spawnParticle(
          player.x - ix * 16 + (Math.random() - 0.5) * 8,
          player.y - iy * 16 + (Math.random() - 0.5) * 8,
          -ix * (player.boosting ? 75 : 28) + (Math.random() - 0.5) * 18,
          -iy * (player.boosting ? 75 : 28) + (Math.random() - 0.5) * 18,
          player.boosting ? "rgba(77, 212, 255, 0.78)" : "rgba(130, 220, 255, 0.4)",
          player.boosting ? 0.28 : 0.34
        );
      }
    } else {
      const damp = Math.exp(-player.friction * dt);
      player.vx *= damp;
      player.vy *= damp;
      if (Math.hypot(player.vx, player.vy) < 2) {
        player.vx = 0;
        player.vy = 0;
      }
    }

    // Apply movement
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Clamp to ship interior floor
    const pad = player.radius + 4;
    player.x = Math.max(FLOOR.x + pad, Math.min(FLOOR.x + FLOOR.w - pad, player.x));
    player.y = Math.max(FLOOR.y + pad, Math.min(FLOOR.y + FLOOR.h - pad, player.y));

    // Update slow-moving blockers
    for (const m of movers) {
      if (m.axis === "x") {
        m.x += m.speed * m.dir * dt;
        if (m.x <= m.min) { m.x = m.min; m.dir = 1; }
        if (m.x >= m.max) { m.x = m.max; m.dir = -1; }
      } else {
        m.y += m.speed * m.dir * dt;
        if (m.y <= m.min) { m.y = m.min; m.dir = 1; }
        if (m.y >= m.max) { m.y = m.max; m.dir = -1; }
      }
    }

    // Resolve static + moving obstacle collisions (two passes for smooth sliding)
    if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - dt);
    if (player.bumpCooldown > 0) player.bumpCooldown = Math.max(0, player.bumpCooldown - dt);

    for (let pass = 0; pass < 2; pass++) {
      for (const obs of activeObstacles) {
        const res = resolveCircleRect(player.x, player.y, player.radius + 2, obs);
        player.x = res.x;
        player.y = res.y;
      }
      for (const m of movers) {
        const prevX = player.x;
        const prevY = player.y;
        const res = resolveCircleRect(player.x, player.y, player.radius + 2, m);
        const collided = Math.hypot(res.x - prevX, res.y - prevY) > 0.01;
        player.x = res.x;
        player.y = res.y;

        if (collided && pass === 0 && player.bumpCooldown <= 0) {
          // Smooth deflection knockback + clear visual feedback
          const cx = m.x + m.w / 2;
          const cy = m.y + m.h / 2;
          const dx = player.x - cx;
          const dy = player.y - cy;
          const len = Math.hypot(dx, dy) || 1;
          player.vx += (dx / len) * 260;
          player.vy += (dy / len) * 260;
          player.hitFlash = 0.65;
          player.bumpCooldown = 0.75;
          oxygen = Math.max(0, oxygen - 5);
          spawnPopup(player.x, player.y - 28, "-5% O₂", "#ffb84d");

          for (let i = 0; i < 8; i++) {
            const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.4;
            const spd = 80 + Math.random() * 110;
            spawnParticle(
              player.x - (dx / len) * 14,
              player.y - (dy / len) * 14,
              Math.cos(ang) * spd,
              Math.sin(ang) * spd,
              "#ffb84d",
              0.28 + Math.random() * 0.14
            );
          }
        }
      }
    }

    // Update slow electrical hazards with 3-phase cycle: safe -> warning -> live
    for (const h of hazards) {
      const t = ((elapsed + h.offset) % h.period) / h.period;
      if (t < 0.45) {
        h.phase = "safe";
        h.live = false;
      } else if (t < 0.65) {
        h.phase = "warn";
        h.live = false;
      } else {
        h.phase = "live";
        h.live = true;
      }

      if (h.live) {
        h.sparkTimer -= dt;
        if (h.sparkTimer <= 0) {
          h.sparkTimer = 0.09;
          const a = Math.random() * Math.PI * 2;
          const spd = 40 + Math.random() * 80;
          spawnParticle(
            h.x + (Math.random() - 0.5) * 18,
            h.y + (Math.random() - 0.5) * 18,
            Math.cos(a) * spd,
            Math.sin(a) * spd,
            Math.random() > 0.35 ? "#ffe066" : "#7ee6ff",
            0.2 + Math.random() * 0.14
          );
        }
        const dist = Math.hypot(player.x - h.x, player.y - h.y);
        if (dist < h.r + player.radius * 0.7 && player.bumpCooldown <= 0) {
          const dx = player.x - h.x;
          const dy = player.y - h.y;
          const len = Math.hypot(dx, dy) || 1;
          player.vx += (dx / len) * 290;
          player.vy += (dy / len) * 290;
          player.hitFlash = 0.75;
          player.bumpCooldown = 0.9;
          oxygen = Math.max(0, oxygen - 6);
          spawnPopup(player.x, player.y - 28, "SHOCK! -6% O₂", "#ffe066");
        }
      }
    }

    // Update Level 5 slow pressure surges with clear warning & gentle extra O2 drain
    const room = getRoom(level);
    if (room.hasSurges) {
      const cycle = elapsed % 11.0;
      if (cycle > 6.0 && cycle <= 8.5) {
        surgeState = "warn";
      } else if (cycle > 8.5) {
        surgeState = "active";
        // Gentle extra oxygen leak during the active surge
        oxygen = Math.max(0, oxygen - 1.2 * dt);

        let nearest = null;
        let bestD = Infinity;
        for (const l of leaks) {
          if (!l.active) continue;
          const d = Math.hypot(l.x - player.x, l.y - player.y);
          if (d < bestD) { bestD = d; nearest = l; }
        }
        if (nearest) {
          const dx = nearest.x - player.x;
          const dy = nearest.y - player.y;
          const len = Math.hypot(dx, dy) || 1;
          player.vx += (dx / len) * 165 * dt;
          player.vy += (dy / len) * 165 * dt;
        }
      } else {
        surgeState = "idle";
      }
    } else {
      surgeState = "idle";
    }

    // Update all hull breaches / air leakage & repair (no time pressure)
    let anyActive = false;
    for (const leak of leaks) {
      if (leak.active) {
        anyActive = true;
        const dir = leak.side === "top" ? 1 : -1;

        // Animated air leakage stream pulling from cabin toward the breach
        leak.leakTimer -= dt;
        if (leak.leakTimer <= 0) {
          leak.leakTimer = 0.04;
          const spreadX = (Math.random() - 0.5) * 90;
          const spawnY = leak.y + dir * (42 + Math.random() * 64);
          const dx = leak.x - (leak.x + spreadX);
          const dy = leak.y - dir * 18 - spawnY;
          const len = Math.hypot(dx, dy) || 1;
          const spd = 160 + Math.random() * 90;
          spawnParticle(
            leak.x + spreadX,
            spawnY,
            (dx / len) * spd,
            (dy / len) * spd,
            "rgba(190, 238, 255, 0.72)",
            0.4 + Math.random() * 0.2
          );
        }

        // Check player proximity & E key repair
        const distToLeak = Math.hypot(player.x - leak.x, player.y - leak.y);
        const canRepair = distToLeak <= leak.interactRadius;
        if (canRepair && keys.has("e")) {
          leak.progress = Math.min(1, leak.progress + leak.repairRate * dt);
          leak.sparkTimer -= dt;
          if (leak.sparkTimer <= 0) {
            leak.sparkTimer = 0.045;
            spawnParticle(
              leak.x + (Math.random() - 0.5) * 20,
              leak.y + (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 140,
              dir * (40 + Math.random() * 110),
              Math.random() > 0.4 ? "#ffd166" : "#ff8c42",
              0.25 + Math.random() * 0.12
            );
          }
          if (leak.progress >= 1) {
            leak.active = false;
            leak.sealedFlash = 1.6;
            repairsDone += 1;
            score += leak.spec.score;
            oxygen = Math.min(100, oxygen + 8);
            spawnPopup(leak.x, leak.y + (leak.side === "top" ? 28 : -28), `+${leak.spec.score}  +8% O₂`, "#3ee59f");
          }
        } else if (leak.progress > 0 && !canRepair) {
          leak.progress = Math.max(0, leak.progress - 0.12 * dt);
        }
      } else if (leak.sealedFlash > 0) {
        leak.sealedFlash = Math.max(0, leak.sealedFlash - dt);
      }
    }

    // Gentle oxygen countdown based on active breaches (plenty of time)
    const activeLeaks = leaks.filter((l) => l.active).length;
    if (activeLeaks > 0) {
      const drainPerSec = 0.75 + activeLeaks * 0.25;
      oxygen = Math.max(0, oxygen - drainPerSec * dt);
    }

    updateHud();

    if (oxygen <= 0) {
      showGameOver();
    } else if (!anyActive && leaks.length > 0) {
      showLevelComplete();
    }
  }

  // Drawing helpers
  function drawRoundedHullPath(x, y, w, h, c) {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function drawSpaceBackground() {
    // Deep space gradient
    const bg = ctx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.45, 80, WORLD_W * 0.5, WORLD_H * 0.5, 820);
    bg.addColorStop(0, "#0b1428");
    bg.addColorStop(0.6, "#060a16");
    bg.addColorStop(1, "#03050b");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle nebula glow
    const neb = ctx.createRadialGradient(220, 140, 10, 220, 140, 320);
    neb.addColorStop(0, "rgba(56, 130, 210, 0.14)");
    neb.addColorStop(1, "rgba(56, 130, 210, 0)");
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    const neb2 = ctx.createRadialGradient(1080, 590, 20, 1080, 590, 340);
    neb2.addColorStop(0, "rgba(92, 65, 190, 0.12)");
    neb2.addColorStop(1, "rgba(92, 65, 190, 0)");
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Stars
    for (const s of stars) {
      ctx.fillStyle = `rgba(220, 238, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSpaceship() {
    const room = getRoom(level);
    // Outer shadow / hull rim
    ctx.save();
    drawRoundedHullPath(SHIP.x - 10, SHIP.y - 10, SHIP.w + 20, SHIP.h + 20, SHIP.corner + 8);
    ctx.fillStyle = "#0e1522";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#2b3b54";
    ctx.stroke();

    // Main outer hull wall
    drawRoundedHullPath(SHIP.x, SHIP.y, SHIP.w, SHIP.h, SHIP.corner);
    ctx.fillStyle = room.wallColor;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = room.wallStroke;
    ctx.stroke();

    // Floor interior
    ctx.fillStyle = room.floorColor;
    ctx.fillRect(FLOOR.x, FLOOR.y, FLOOR.w, FLOOR.h);

    // Metallic floor tile grid
    const tile = 64;
    ctx.strokeStyle = "rgba(120, 155, 195, 0.08)";
    ctx.lineWidth = 1;
    for (let x = FLOOR.x; x <= FLOOR.x + FLOOR.w; x += tile) {
      ctx.beginPath();
      ctx.moveTo(x, FLOOR.y);
      ctx.lineTo(x, FLOOR.y + FLOOR.h);
      ctx.stroke();
    }
    for (let y = FLOOR.y; y <= FLOOR.y + FLOOR.h; y += tile) {
      ctx.beginPath();
      ctx.moveTo(FLOOR.x, y);
      ctx.lineTo(FLOOR.x + FLOOR.w, y);
      ctx.stroke();
    }

    // Center walkway lane
    ctx.fillStyle = room.laneColor;
    ctx.fillRect(FLOOR.x + 120, WORLD_H / 2 - 46, FLOOR.w - 240, 92);
    ctx.strokeStyle = room.dashColor;
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(FLOOR.x + 130, WORLD_H / 2);
    ctx.lineTo(FLOOR.x + FLOOR.w - 130, WORLD_H / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Floor decal
    ctx.fillStyle = "rgba(180, 200, 225, 0.16)";
    ctx.font = "700 18px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText(room.decal, WORLD_W / 2, WORLD_H / 2 + 125);

    // Oxygen pipes along top & bottom interior walls
    ctx.fillStyle = "#2c465c";
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + 4, FLOOR.w - 40, 8);
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + FLOOR.h - 12, FLOOR.w - 40, 8);
    ctx.fillStyle = room.pipeAccent;
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + 6, FLOOR.w - 40, 2);
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + FLOOR.h - 10, FLOOR.w - 40, 2);

    // Viewports looking out to space
    for (const w of WINDOWS) {
      ctx.fillStyle = "#060b14";
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = level % 2 === 0 ? "#ffb84d" : "#4dd4ff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(w.x, w.y, w.w, w.h);

      // Subtle window glint
      ctx.fillStyle = "rgba(120, 220, 255, 0.12)";
      ctx.fillRect(w.x + 4, w.y + 3, w.w - 8, 4);
    }

    // Hazard stripe airlock door on the right wall
    const airlockY = WORLD_H / 2 - 58;
    ctx.fillStyle = "#182233";
    ctx.fillRect(SHIP.x + SHIP.w - SHIP.wall + 2, airlockY, SHIP.wall - 2, 116);
    ctx.fillStyle = "#ffb84d";
    ctx.fillRect(SHIP.x + SHIP.w - SHIP.wall, airlockY - 4, 6, 124);

    // Draw rails & slow-moving blockers (Level 2+)
    for (const m of movers) {
      ctx.strokeStyle = "rgba(255, 184, 77, 0.22)";
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      if (m.axis === "x") {
        ctx.moveTo(m.min + m.w / 2, m.y + m.h / 2);
        ctx.lineTo(m.max + m.w / 2, m.y + m.h / 2);
      } else {
        ctx.moveTo(m.x + m.w / 2, m.min + m.h / 2);
        ctx.lineTo(m.x + m.w / 2, m.max + m.h / 2);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw interior props / obstacles
    for (const obs of activeObstacles) {
      // Soft drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(obs.x + 5, obs.y + 6, obs.w, obs.h);

      if (obs.id === "reactor") {
        // Reactor core body
        ctx.fillStyle = "#263449";
        ctx.strokeStyle = "#5c7596";
        ctx.lineWidth = 2.5;
        ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
        ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

        // Pulsing cyan core ring
        const pulse = 0.65 + 0.35 * Math.sin(elapsed * 3.2);
        const cx = obs.x + obs.w / 2;
        const cy = obs.y + obs.h / 2;
        const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 42);
        glow.addColorStop(0, `rgba(77, 212, 255, ${0.8 * pulse})`);
        glow.addColorStop(1, "rgba(77, 212, 255, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, 42, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(110, 230, 255, ${0.85 * pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = "#d8f6ff";
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
      } else if (obs.id === "console") {
        // Bridge console
        ctx.fillStyle = "#223045";
        ctx.strokeStyle = "#567091";
        ctx.lineWidth = 2;
        ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
        ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

        // Screen strip
        ctx.fillStyle = "#0a1e30";
        ctx.fillRect(obs.x + 14, obs.y + 16, obs.w - 28, obs.h - 32);

        // Blinking console lights
        for (let i = 0; i < 4; i++) {
          const on = Math.sin(elapsed * 2.5 + i * 1.4) > 0;
          ctx.fillStyle = i === 0 ? (on ? "#ffb84d" : "#5e431c") : (on ? "#3ee59f" : "#1d5240");
          ctx.beginPath();
          ctx.arc(obs.x + 30, obs.y + 34 + i * 22, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = "rgba(77, 212, 255, 0.55)";
          ctx.fillRect(obs.x + 42, obs.y + 31 + i * 22, 28, 6);
        }
      } else {
        // Supply / O2 crate
        ctx.fillStyle = "#314257";
        ctx.strokeStyle = "#627b9b";
        ctx.lineWidth = 2;
        ctx.fillRect(obs.x, obs.y, obs.w, obs.h);
        ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);

        ctx.fillStyle = obs.label === "O2" ? "#4dd4ff" : "#ffb84d";
        ctx.fillRect(obs.x + 8, obs.y + 6, obs.w - 16, 4);

        ctx.fillStyle = "#dce8f7";
        ctx.font = "700 12px ui-monospace, Menlo, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(obs.label, obs.x + obs.w / 2, obs.y + obs.h / 2 + 4);
      }
    }

    // Draw slow-moving cargo blockers
    for (const m of movers) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.fillRect(m.x + 5, m.y + 6, m.w, m.h);

      // Highlight outline slightly when player is nearby for easy reading
      const dist = Math.hypot(player.x - (m.x + m.w / 2), player.y - (m.y + m.h / 2));
      ctx.fillStyle = "#3c352d";
      ctx.strokeStyle = dist < 110 ? "#ff6b6b" : "#ffb84d";
      ctx.lineWidth = dist < 110 ? 3.5 : 2.5;
      ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeRect(m.x, m.y, m.w, m.h);

      // Caution stripe bar
      ctx.fillStyle = "#ffb84d";
      ctx.fillRect(m.x + 6, m.y + 6, m.w - 12, 6);
      ctx.fillRect(m.x + 6, m.y + m.h - 12, m.w - 12, 6);

      // Center indicator dot
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 4.5);
      ctx.fillStyle = `rgba(255, 184, 77, ${pulse})`;
      ctx.beginPath();
      ctx.arc(m.x + m.w / 2, m.y + m.h / 2, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle interior wall inner border
    ctx.strokeStyle = level % 2 === 0 ? "rgba(255, 184, 77, 0.18)" : "rgba(77, 212, 255, 0.16)";
    ctx.lineWidth = 2;
    ctx.strokeRect(FLOOR.x, FLOOR.y, FLOOR.w, FLOOR.h);
    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPlayer() {
    ctx.save();
    ctx.translate(player.x, player.y);

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 12, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(player.angle);

    // Subtle walking bob on feet
    const stride = Math.hypot(player.vx, player.vy) > 10 ? Math.sin(player.walkPhase) * 4 : 0;

    // Backpack (O2 tank)
    ctx.fillStyle = "#3a4c63";
    ctx.strokeStyle = "#8aa7c7";
    ctx.lineWidth = 2;
    ctx.fillRect(-19, -11, 10, 22);
    ctx.strokeRect(-19, -11, 10, 22);

    // Tiny status LED on backpack
    ctx.fillStyle = "#3ee59f";
    ctx.fillRect(-17, -6, 3, 12);

    // Suit shoulders / arms
    ctx.fillStyle = "#d9e6f5";
    ctx.strokeStyle = "#5c7594";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(stride * 0.4, -14, 7, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(-stride * 0.4, 14, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Torso / Helmet base (flashes amber briefly when bumped by a blocker)
    ctx.fillStyle = player.hitFlash > 0 && Math.floor(elapsed * 18) % 2 === 0 ? "#ffd166" : "#eef5ff";
    ctx.strokeStyle = player.hitFlash > 0 ? "#ff6b6b" : "#567091";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet visor
    const visorGrad = ctx.createLinearGradient(4, -10, 14, 10);
    visorGrad.addColorStop(0, "#7ee6ff");
    visorGrad.addColorStop(0.55, "#1980b8");
    visorGrad.addColorStop(1, "#0b3656");
    ctx.fillStyle = visorGrad;
    ctx.beginPath();
    ctx.ellipse(7, 0, 7.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Visor highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.ellipse(9, -4, 2.2, 4, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawLeaks() {
    for (const leak of leaks) {
      ctx.save();
      const { x, y, side } = leak;
      const dir = side === "top" ? 1 : -1;

      if (leak.active) {
        const sc = leak.spec.scale;
        const pulse = 0.55 + 0.45 * Math.sin(elapsed * (leak.size === "large" ? 6.5 : 4.8));
        const glowR = 72 * sc;
        const grad = ctx.createRadialGradient(x, y + dir * 18, 6, x, y + dir * 18, glowR);
        grad.addColorStop(0, `rgba(${leak.spec.glowRgb}, ${0.3 * pulse})`);
        grad.addColorStop(1, `rgba(${leak.spec.glowRgb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y + dir * 18, glowR, 0, Math.PI * 2);
        ctx.fill();

        // Jagged hull breach opening into space (scaled by breach type)
        ctx.fillStyle = "#040812";
        ctx.strokeStyle = leak.spec.color;
        ctx.lineWidth = leak.size === "large" ? 3.2 : 2.4;
        ctx.beginPath();
        ctx.moveTo(x - 28 * sc, y - dir * 20);
        ctx.lineTo(x + 26 * sc, y - dir * 20);
        ctx.lineTo(x + 32 * sc, y - dir * 4);
        ctx.lineTo(x + 16 * sc, y + dir * 14 * sc);
        ctx.lineTo(x - 4 * sc, y + dir * 6 * sc);
        ctx.lineTo(x - 22 * sc, y + dir * 18 * sc);
        ctx.lineTo(x - 32 * sc, y - dir * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Small stars visible through the breach
        ctx.fillStyle = "rgba(220, 240, 255, 0.85)";
        ctx.fillRect(x - 10 * sc, y - dir * 12, 2, 2);
        ctx.fillRect(x + 12 * sc, y - dir * 6, 1.8, 1.8);

        // Subtle airflow streak lines
        ctx.strokeStyle = `rgba(${leak.spec.glowRgb}, 0.42)`;
        ctx.lineWidth = leak.size === "large" ? 2 : 1.5;
        for (let i = -1; i <= 1; i++) {
          const offset = (elapsed * 120 + i * 26) % 52;
          const sx = x + i * 24 * sc * (1 - offset / 70);
          const sy = y + dir * (68 - offset);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - i * 4, sy - dir * 16);
          ctx.stroke();
        }

        // Prompt & repair progress bar when player is nearby
        const dist = Math.hypot(player.x - x, player.y - y);
        if (state === "PLAYING" && dist <= leak.interactRadius) {
          // Welding arc glow animation while actively repairing
          if (keys.has("e")) {
            const arcPulse = 0.65 + 0.35 * Math.sin(elapsed * 28);
            const arcGrad = ctx.createRadialGradient(x, y, 2, x, y, 28 * arcPulse);
            arcGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
            arcGrad.addColorStop(0.4, "rgba(255, 210, 102, 0.7)");
            arcGrad.addColorStop(1, "rgba(255, 140, 66, 0)");
            ctx.fillStyle = arcGrad;
            ctx.beginPath();
            ctx.arc(x, y, 28 * arcPulse, 0, Math.PI * 2);
            ctx.fill();
          }

          const barW = 116;
          const barH = 10;
          const bx = x - barW / 2;
          const by = side === "top" ? y + 36 : y - 46;

          const pct = Math.round(leak.progress * 100);
          ctx.font = "700 12px ui-monospace, Menlo, Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = leak.spec.color;
          ctx.fillText(
            keys.has("e")
              ? `REPAIRING ${leak.spec.label} · ${pct}%`
              : `[E] ${leak.spec.label} (${leak.spec.durationText})`,
            x,
            by + (side === "top" ? -10 : 24)
          );

          ctx.fillStyle = "rgba(6, 12, 24, 0.88)";
          ctx.strokeStyle = leak.spec.color;
          ctx.lineWidth = 1.5;
          ctx.fillRect(bx, by, barW, barH);
          ctx.strokeRect(bx, by, barW, barH);

          if (leak.progress > 0) {
            ctx.fillStyle = "#3ee59f";
            ctx.fillRect(bx + 2, by + 2, (barW - 4) * leak.progress, barH - 4);
          }
        }
      } else {
        // Welded steel patch over sealed breach
        ctx.fillStyle = "#3a4f69";
        ctx.strokeStyle = "#3ee59f";
        ctx.lineWidth = 2;
        const patchY = side === "top" ? y - 22 : y - 14;
        ctx.fillRect(x - 34, patchY, 68, 36);
        ctx.strokeRect(x - 34, patchY, 68, 36);

        ctx.fillStyle = "#9ab3d0";
        ctx.fillRect(x - 28, patchY + 6, 4, 4);
        ctx.fillRect(x + 24, patchY + 6, 4, 4);
        ctx.fillRect(x - 28, patchY + 26, 4, 4);
        ctx.fillRect(x + 24, patchY + 26, 4, 4);

        if (leak.sealedFlash > 0) {
          ctx.globalAlpha = Math.min(1, leak.sealedFlash);
          ctx.font = "700 14px ui-monospace, Menlo, Consolas, monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = "#3ee59f";
          ctx.fillText("BREACH SEALED", x, side === "top" ? y + 36 : y - 30);
          ctx.globalAlpha = 1;
        }
      }

      ctx.restore();
    }
  }

  function drawHazards() {
    for (const h of hazards) {
      ctx.save();
      // Damaged cable segments crossing the floor
      ctx.strokeStyle = "#3b3f47";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(h.x - 36, h.y - 22);
      ctx.quadraticCurveTo(h.x - 8, h.y + 8, h.x - 6, h.y);
      ctx.moveTo(h.x + 36, h.y + 20);
      ctx.quadraticCurveTo(h.x + 12, h.y - 8, h.x + 8, h.y + 2);
      ctx.stroke();

      // Exposed copper tips
      ctx.fillStyle = "#e08b4f";
      ctx.beginPath();
      ctx.arc(h.x - 6, h.y, 4, 0, Math.PI * 2);
      ctx.arc(h.x + 8, h.y + 2, 4, 0, Math.PI * 2);
      ctx.fill();

      if (h.live) {
        const pulse = 0.65 + 0.35 * Math.sin(elapsed * 22);
        const grad = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.r);
        grad.addColorStop(0, `rgba(255, 230, 102, ${0.42 * pulse})`);
        grad.addColorStop(0.55, `rgba(77, 212, 255, ${0.2 * pulse})`);
        grad.addColorStop(1, "rgba(77, 212, 255, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        ctx.fill();

        // Electric arc ring
        ctx.strokeStyle = `rgba(255, 224, 102, ${0.8 * pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r * 0.78, 0, Math.PI * 2);
        ctx.stroke();

        // Jagged bolt between cable tips
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(h.x - 6, h.y);
        ctx.lineTo(h.x + (Math.random() - 0.5) * 10, h.y - 6 + Math.random() * 12);
        ctx.lineTo(h.x + 8, h.y + 2);
        ctx.stroke();
      } else if (h.phase === "warn") {
        // Blinking amber warning light before discharge
        const blink = 0.45 + 0.55 * Math.sin(elapsed * 18);
        ctx.strokeStyle = `rgba(255, 184, 77, ${0.8 * blink})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r * 0.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = `rgba(255, 184, 77, ${0.95 * blink})`;
        ctx.beginPath();
        ctx.arc(h.x, h.y - h.r * 0.95, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Safe cooling ring
        ctx.strokeStyle = "rgba(62, 229, 159, 0.28)";
        ctx.setLineDash([5, 6]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r * 0.75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  function drawBreachIndicator() {
    if (state !== "PLAYING") return;
    let nearest = null;
    let bestDist = Infinity;
    for (const l of leaks) {
      if (!l.active) continue;
      const d = Math.hypot(l.x - player.x, l.y - player.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = l;
      }
    }
    if (!nearest || bestDist < 120) return;

    const ang = Math.atan2(nearest.y - player.y, nearest.x - player.x);
    const ix = player.x + Math.cos(ang) * 42;
    const iy = player.y + Math.sin(ang) * 42;
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(ang);
    ctx.fillStyle = nearest.spec.color;
    ctx.globalAlpha = 0.65 + 0.35 * Math.sin(elapsed * 6);
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-5, -6);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawOxygenWarning() {
    if (state !== "PLAYING" || oxygen > 35) return;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7);
    if (oxygen <= 25) {
      const vig = ctx.createRadialGradient(
        WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.28,
        WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.62
      );
      vig.addColorStop(0, "rgba(255, 60, 60, 0)");
      vig.addColorStop(1, `rgba(255, 60, 60, ${0.22 + 0.16 * pulse})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    ctx.save();
    ctx.font = "700 15px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.globalAlpha = 0.65 + 0.35 * pulse;
    ctx.fillStyle = oxygen <= 25 ? "#ff6b6b" : "#ffb84d";
    ctx.fillText(
      oxygen <= 25 ? "⚠ CRITICAL OXYGEN" : "⚠ LOW OXYGEN",
      WORLD_W / 2,
      82
    );
    ctx.restore();
  }

  function drawPopups() {
    ctx.save();
    ctx.font = "700 13px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center";
    for (const f of popups) {
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawEmergencyOverlay() {
    if (level < 5 || state !== "PLAYING") return;
    // Pulsing corner emergency beacons
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5);
    const corners = [
      [FLOOR.x + 28, FLOOR.y + 28],
      [FLOOR.x + FLOOR.w - 28, FLOOR.y + 28],
      [FLOOR.x + 28, FLOOR.y + FLOOR.h - 28],
      [FLOOR.x + FLOOR.w - 28, FLOOR.y + FLOOR.h - 28],
    ];
    for (const [cx, cy] of corners) {
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 56);
      g.addColorStop(0, `rgba(255, 65, 80, ${0.45 * pulse})`);
      g.addColorStop(1, "rgba(255, 65, 80, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 56, 0, Math.PI * 2);
      ctx.fill();
    }

    if (surgeState === "warn" || surgeState === "active") {
      const cycle = elapsed % 11.0;
      const secsLeft = Math.max(1, Math.ceil(8.5 - cycle));
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 12);

      // Subtle screen border glow during warning and active pressure surge
      const surgeVig = ctx.createRadialGradient(
        WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.3,
        WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.64
      );
      surgeVig.addColorStop(0, "rgba(0, 0, 0, 0)");
      if (surgeState === "active") {
        surgeVig.addColorStop(1, `rgba(255, 70, 85, ${0.14 + 0.14 * pulse})`);
      } else {
        surgeVig.addColorStop(1, `rgba(255, 184, 77, ${0.08 + 0.08 * pulse})`);
      }
      ctx.fillStyle = surgeVig;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);

      // Fast cabin airflow streaks during active pressure surge
      if (surgeState === "active") {
        ctx.save();
        ctx.strokeStyle = "rgba(180, 232, 255, 0.28)";
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          const sy = FLOOR.y + 40 + ((i * 68 + elapsed * 45) % (FLOOR.h - 80));
          const sx = FLOOR.x + ((elapsed * 420 + i * 190) % FLOOR.w);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - 28, sy);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.font = "700 15px ui-monospace, Menlo, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(elapsed * 12);
      ctx.fillStyle = surgeState === "active" ? "#ff5c5c" : "#ffb84d";
      ctx.fillText(
        surgeState === "active"
          ? "⚠ PRESSURE SURGE · RAPID O₂ LOSS"
          : `⚠ PRESSURE SURGE IN ${secsLeft}s`,
        WORLD_W / 2,
        106
      );
      ctx.restore();
    }
  }

  function render() {
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    ctx.clearRect(0, 0, cw, ch);

    ctx.save();
    ctx.fillStyle = "#03050b";
    ctx.fillRect(0, 0, cw, ch);

    ctx.translate(viewOffsetX, viewOffsetY);
    ctx.scale(viewScale, viewScale);

    drawSpaceBackground();
    drawSpaceship();
    drawHazards();
    drawLeaks();
    drawParticles();
    drawPlayer();
    drawPopups();
    drawBreachIndicator();
    drawOxygenWarning();
    drawEmergencyOverlay();

    ctx.restore();
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
