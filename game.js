(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startMenu = document.getElementById("start-menu");
  const pauseMenu = document.getElementById("pause-menu");
  const hud = document.getElementById("hud");
  const startBtn = document.getElementById("start-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const menuBtn = document.getElementById("menu-btn");
  const pauseBtn = document.getElementById("pause-btn");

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
    speed: 285,
    accel: 1800,
    friction: 11,
    angle: 0,
    walkPhase: 0,
    stepTimer: 0,
  };

  // Ambient dust / thruster particles
  const particles = [];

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
    hud.classList.toggle("hidden", state !== "PLAYING");
    if (state !== "PLAYING") {
      keys.clear();
    }
  }

  function resetPlayer() {
    player.x = WORLD_W / 2;
    player.y = WORLD_H / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.walkPhase = 0;
    particles.length = 0;
  }

  startBtn.addEventListener("click", () => {
    resetPlayer();
    setState("PLAYING");
  });

  resumeBtn.addEventListener("click", () => setState("PLAYING"));
  pauseBtn.addEventListener("click", () => {
    if (state === "PLAYING") setState("PAUSED");
  });
  menuBtn.addEventListener("click", () => {
    resetPlayer();
    setState("MENU");
  });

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

    // Gather movement input
    let ix = 0;
    let iy = 0;
    if (keys.has("w") || keys.has("arrowup")) iy -= 1;
    if (keys.has("s") || keys.has("arrowdown")) iy += 1;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;

    const moving = ix !== 0 || iy !== 0;
    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;

      player.vx += ix * player.accel * dt;
      player.vy += iy * player.accel * dt;

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > player.speed) {
        player.vx = (player.vx / speed) * player.speed;
        player.vy = (player.vy / speed) * player.speed;
      }

      const targetAngle = Math.atan2(iy, ix);
      let diff = targetAngle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.angle += diff * Math.min(1, dt * 14);

      player.walkPhase += dt * 11;
      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        player.stepTimer = 0.08;
        spawnParticle(
          player.x - ix * 14 + (Math.random() - 0.5) * 8,
          player.y - iy * 14 + (Math.random() - 0.5) * 8,
          -ix * (25 + Math.random() * 20),
          -iy * (25 + Math.random() * 20),
          "rgba(130, 220, 255, 0.45)",
          0.35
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

    // Resolve obstacle collisions
    for (const obs of OBSTACLES) {
      const res = resolveCircleRect(player.x, player.y, player.radius + 2, obs);
      player.x = res.x;
      player.y = res.y;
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
    ctx.fillStyle = "#202b3d";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#485d7a";
    ctx.stroke();

    // Floor interior
    ctx.fillStyle = "#141d2b";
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
    ctx.fillStyle = "rgba(45, 68, 98, 0.28)";
    ctx.fillRect(FLOOR.x + 120, WORLD_H / 2 - 46, FLOOR.w - 240, 92);
    ctx.strokeStyle = "rgba(77, 212, 255, 0.18)";
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(FLOOR.x + 130, WORLD_H / 2);
    ctx.lineTo(FLOOR.x + FLOOR.w - 130, WORLD_H / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Floor decal
    ctx.fillStyle = "rgba(130, 170, 215, 0.16)";
    ctx.font = "700 18px ui-monospace, Menlo, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText("NSV AETHER  ·  DECK A", WORLD_W / 2, WORLD_H / 2 + 125);

    // Oxygen pipes along top & bottom interior walls
    ctx.fillStyle = "#2c465c";
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + 4, FLOOR.w - 40, 8);
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + FLOOR.h - 12, FLOOR.w - 40, 8);
    ctx.fillStyle = "rgba(77, 212, 255, 0.4)";
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + 6, FLOOR.w - 40, 2);
    ctx.fillRect(FLOOR.x + 20, FLOOR.y + FLOOR.h - 10, FLOOR.w - 40, 2);

    // Viewports looking out to space
    for (const w of WINDOWS) {
      ctx.fillStyle = "#060b14";
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = "#4dd4ff";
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

    // Draw interior props / obstacles
    for (const obs of OBSTACLES) {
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

    // Subtle interior wall inner border
    ctx.strokeStyle = "rgba(77, 212, 255, 0.16)";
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

    // Torso / Helmet base
    ctx.fillStyle = "#eef5ff";
    ctx.strokeStyle = "#567091";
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
    drawParticles();
    drawPlayer();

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
