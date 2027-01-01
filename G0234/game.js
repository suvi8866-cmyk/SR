(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");
  const nextBtn = document.getElementById("nextBtn");
  const retryBtn = document.getElementById("retryBtn");
  const levelTagEl = document.getElementById("levelTag");
  const noiseFill = document.getElementById("noiseFill");
  const keysCountEl = document.getElementById("keysCount");
  const elapsedTimeEl = document.getElementById("elapsedTime");
  const threatStateEl = document.getElementById("threatState");

  const W = canvas.width;
  const H = canvas.height;

  const pointer = { x: W / 2, y: H / 2, active: false, down: false, tiptoe: false };

  function clearHeldInputs() {
    keysPressed.clear();
    pointer.down = false;
    pointer.tiptoe = false;
  }

  function mapPointerToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return { x: 0, y: 0 };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H
    };
  }

  const keysPressed = new Set();
  let gameState = "menu"; // menu | playing | won | lost
  let lastTime = 0;

  // Level geometry: walls, creaky floor zones, glass shards, keys, exit door
  const levelConfigs = {
    1: {
      timeLimit: null,
      monsterSpeed: 75,
      monsterChaseSpeed: 168,
      monsterStart: { x: 640, y: 120 },
      walls: [
        { x: 160, y: 90, w: 28, h: 210 },
        { x: 160, y: 370, w: 28, h: 110 },
        { x: 350, y: 0, w: 28, h: 180 },
        { x: 350, y: 260, w: 28, h: 210 },
        { x: 540, y: 120, w: 28, h: 310 },
        { x: 710, y: 0, w: 28, h: 220 },
        { x: 710, y: 310, w: 28, h: 170 }
      ],
      shiftingWalls: [],
      hazards: [
        { x: 220, y: 220, w: 95, h: 65, type: "creak", shape: "rect", active: true },
        { x: 410, y: 110, w: 90, h: 75, type: "glass", shape: "rect", active: false },
        { x: 420, y: 370, w: 95, h: 75, type: "creak", shape: "rect", active: false },
        { x: 605, y: 230, w: 80, h: 90, type: "glass", shape: "rect", active: false }
      ],
      keys: [
        { x: 270, y: 80, r: 9, shape: "circle" },
        { x: 460, y: 490, r: 9, shape: "circle" },
        { x: 640, y: 465, r: 9, shape: "circle" }
      ],
      exitDoor: { x: 848, y: 245, w: 32, h: 70, shape: "rect" }
    },
    2: {
      timeLimit: 45,
      monsterSpeed: 95,
      monsterChaseSpeed: 185,
      monsterStart: { x: 520, y: 270 },
      walls: [
        { x: 150, y: 0, w: 28, h: 200 },
        { x: 150, y: 320, w: 28, h: 220 },
        { x: 470, y: 90, w: 28, h: 140 },
        { x: 470, y: 310, w: 28, h: 140 },
        { x: 740, y: 0, w: 28, h: 190 },
        { x: 740, y: 350, w: 28, h: 190 }
      ],
      shiftingWalls: [
        { baseX: 300, baseY: 110, w: 26, h: 150, axis: "y", range: 95, speed: 1.4, phase: 0 },
        { baseX: 605, baseY: 220, w: 26, h: 160, axis: "y", range: 105, speed: 1.7, phase: Math.PI }
      ],
      hazards: [
        { x: 210, y: 120, w: 75, h: 75, type: "glass", shape: "rect", active: true },
        { x: 210, y: 350, w: 75, h: 75, type: "creak", shape: "rect", active: true },
        { x: 370, y: 230, w: 80, h: 80, type: "glass", shape: "rect", active: true },
        { x: 530, y: 100, w: 65, h: 85, type: "creak", shape: "rect", active: true },
        { x: 655, y: 360, w: 75, h: 85, type: "glass", shape: "rect", active: true }
      ],
      keys: [
        { x: 245, y: 65, r: 9, shape: "circle" },
        { x: 410, y: 475, r: 9, shape: "circle" },
        { x: 685, y: 80, r: 9, shape: "circle" }
      ],
      exitDoor: { x: 848, y: 235, w: 32, h: 70, shape: "rect" }
    }
  };

  let currentLevel = 1;
  let walls = [];
  let shiftingWalls = [];
  let hazards = [];
  let exitDoor = {};

  let player;
  let monster;
  let collectibles;
  let ripples;
  let noiseLevel;
  let stepCooldown;
  let firstInteractionDone;
  let elapsedTime;
  let timeLeft;
  let shiftTime;

  function resetGame() {
    const cfg = levelConfigs[currentLevel];
    clearHeldInputs();

    player = {
      x: 65,
      y: H / 2,
      r: 13,
      walkSpeed: 155,
      sneakSpeed: 78,
      keys: 0
    };

    monster = {
      x: cfg.monsterStart.x,
      y: cfg.monsterStart.y,
      r: 18,
      speed: cfg.monsterSpeed,
      chaseSpeed: cfg.monsterChaseSpeed,
      state: "DORMANT", // DORMANT | ALERT | HUNTING
      targetX: cfg.monsterStart.x,
      targetY: cfg.monsterStart.y,
      alertTimer: 0,
      patrolAngle: 0
    };

    walls = cfg.walls.map((w) => ({ ...w }));
    shiftingWalls = cfg.shiftingWalls.map((sw) => ({
      ...sw,
      x: sw.baseX,
      y: sw.baseY
    }));

    hazards = cfg.hazards.map((def) => ({
      ...def,
      state: "idle",
      resetValue: { ...def, state: "idle" }
    }));

    collectibles = cfg.keys.map((def) => ({
      ...def,
      taken: false,
      state: "idle",
      resetValue: { ...def, taken: false, state: "idle" }
    }));

    exitDoor = {
      ...cfg.exitDoor,
      state: "idle",
      resetValue: { ...cfg.exitDoor, state: "idle" }
    };

    ripples = [];
    noiseLevel = 0;
    stepCooldown = 0;
    firstInteractionDone = currentLevel !== 1;
    elapsedTime = 0;
    timeLeft = cfg.timeLimit;
    shiftTime = 0;
    nextBtn.classList.add("hidden");
    updateHud();
  }

  function emitSound(x, y, maxR, color) {
    spawnRipple(x, y, maxR, color);
    // Check whether the emitted sound reaches the listener even outside its sight
    const distToListener = Math.hypot(x - monster.x, y - monster.y);
    if (distToListener <= maxR + monster.r) {
      monster.state = "HUNTING";
      monster.targetX = x;
      monster.targetY = y;
      monster.alertTimer = 2.8;
    }
  }

  function spawnRipple(x, y, maxR, color) {
    ripples.push({ x, y, r: 6, maxR, alpha: 0.85, color });
  }

  function circleRectCollide(cx, cy, cr, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function moveEntityWithWalls(ent, dx, dy) {
    const allWalls = walls.concat(shiftingWalls);
    ent.x = Math.max(ent.r, Math.min(W - ent.r, ent.x + dx));
    for (const w of allWalls) {
      if (circleRectCollide(ent.x, ent.y, ent.r, w)) {
        ent.x -= dx;
        break;
      }
    }

    ent.y = Math.max(ent.r, Math.min(H - ent.r, ent.y + dy));
    for (const w of allWalls) {
      if (circleRectCollide(ent.x, ent.y, ent.r, w)) {
        ent.y -= dy;
        break;
      }
    }
  }

  function updateHud() {
    levelTagEl.textContent = `G0234 • LVL ${currentLevel}`;
    noiseFill.style.width = `${Math.min(100, Math.round(noiseLevel))}%`;
    keysCountEl.textContent = `${player.keys} / 3`;
    const displayTime = timeLeft !== null ? Math.max(0, timeLeft) : elapsedTime;
    elapsedTimeEl.textContent = `${displayTime.toFixed(1)}s`;
    threatStateEl.textContent = monster.state;
    threatStateEl.className = "value " + (
      monster.state === "HUNTING" ? "hunt" :
      monster.state === "ALERT" ? "alert" : "calm"
    );
  }

  function showOverlay(title, desc, btnText) {
    overlayTitle.textContent = title;
    overlayDesc.textContent = desc;
    startBtn.textContent = btnText;
    overlay.classList.add("visible");
  }

  function startGame() {
    resetGame();
    gameState = "playing";
    overlay.classList.remove("visible");
  }

  function update(dt) {
    if (gameState !== "playing") return;

    elapsedTime += dt;
    shiftTime += dt;

    // Update shifting stage geometry (Level 2)
    for (const sw of shiftingWalls) {
      const offset = Math.sin(shiftTime * sw.speed + sw.phase) * sw.range;
      if (sw.axis === "y") {
        sw.y = sw.baseY + offset;
      } else {
        sw.x = sw.baseX + offset;
      }
    }

    if (timeLeft !== null) {
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        gameState = "lost";
        showOverlay("TIME'S UP", `The silent room locked down (${player.keys}/3 keys).`, "TRY AGAIN");
        updateHud();
        return;
      }
    }

    let ix = 0;
    let iy = 0;
    if (keysPressed.has("KeyW") || keysPressed.has("ArrowUp")) iy -= 1;
    if (keysPressed.has("KeyS") || keysPressed.has("ArrowDown")) iy += 1;
    if (keysPressed.has("KeyA") || keysPressed.has("ArrowLeft")) ix -= 1;
    if (keysPressed.has("KeyD") || keysPressed.has("ArrowRight")) ix += 1;

    // Map pointer hold to the exact same movement action when keyboard isn't pressed
    if (ix === 0 && iy === 0 && pointer.down) {
      const pdx = pointer.x - player.x;
      const pdy = pointer.y - player.y;
      if (Math.hypot(pdx, pdy) > 6) {
        ix = pdx;
        iy = pdy;
      }
    }

    const moving = ix !== 0 || iy !== 0;
    const sneaking = keysPressed.has("ShiftLeft") || keysPressed.has("ShiftRight") || pointer.tiptoe;

    if (moving) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
      const speed = sneaking ? player.sneakSpeed : player.walkSpeed;
      const speedRatio = speed / player.walkSpeed;
      moveEntityWithWalls(player, ix * speed * dt, iy * speed * dt);

      // Check active floor hazards
      let inHazard = null;
      for (const h of hazards) {
        if (
          h.active &&
          player.x > h.x && player.x < h.x + h.w &&
          player.y > h.y && player.y < h.y + h.h
        ) {
          inHazard = h;
          break;
        }
      }

      stepCooldown -= dt;
      if (stepCooldown <= 0) {
        if (inHazard) {
          const boost = Math.round(42 * speedRatio);
          noiseLevel = Math.min(100, noiseLevel + boost);
          emitSound(player.x, player.y, Math.round(175 * speedRatio), inHazard.type === "glass" ? "#f4a261" : "#e76f51");
          stepCooldown = sneaking ? 0.36 : 0.22;
        } else {
          const boost = sneaking ? Math.round(4 * speedRatio) : Math.round(16 * speedRatio);
          noiseLevel = Math.min(100, noiseLevel + boost);
          if (!sneaking) {
            emitSound(player.x, player.y, Math.round(95 * speedRatio), "#7dd3fc");
          }
          stepCooldown = sneaking ? 0.4 : 0.26;
        }
      }
    }

    // Natural noise decay
    noiseLevel = Math.max(0, noiseLevel - 24 * dt);

    // Update interactive object states (idle | selected | completed)
    for (const h of hazards) {
      if (h.state === "completed") continue;
      const hovered = pointer.active && pointer.x >= h.x && pointer.x <= h.x + h.w && pointer.y >= h.y && pointer.y <= h.y + h.h;
      h.state = hovered ? "selected" : "idle";
    }

    for (const k of collectibles) {
      if (k.taken) {
        k.state = "completed";
        continue;
      }
      const hovered = pointer.active && Math.hypot(pointer.x - k.x, pointer.y - k.y) <= k.r + 6;
      const nearPlayer = Math.hypot(player.x - k.x, player.y - k.y) <= player.r + k.r + 18;
      k.state = (hovered || nearPlayer) ? "selected" : "idle";
    }

    if (exitDoor.state !== "completed") {
      const hovered = pointer.active && pointer.x >= exitDoor.x && pointer.x <= exitDoor.x + exitDoor.w && pointer.y >= exitDoor.y && pointer.y <= exitDoor.y + exitDoor.h;
      const nearPlayer = Math.hypot(player.x - (exitDoor.x + exitDoor.w / 2), player.y - (exitDoor.y + exitDoor.h / 2)) <= 55;
      exitDoor.state = (hovered || nearPlayer) ? "selected" : "idle";
    }

    // Collect keys (exact sprite bounds + state check to prevent double credit)
    for (const k of collectibles) {
      if (k.state !== "completed" && !k.taken && Math.hypot(player.x - k.x, player.y - k.y) <= player.r + k.r) {
        k.taken = true;
        k.state = "completed";
        if (!firstInteractionDone) {
          firstInteractionDone = true;
          hazards.forEach((h) => {
            h.active = true;
          });
        }
        player.keys += 1;
        noiseLevel = Math.min(100, noiseLevel + 12);
        emitSound(k.x, k.y, 85, "#fde047");
      }
    }

    // Check exit door (exact state check + sprite bounds)
    if (gameState === "playing" && exitDoor.state !== "completed" && player.keys === 3 && circleRectCollide(player.x, player.y, player.r, exitDoor)) {
      exitDoor.state = "completed";
      gameState = "won";
      if (currentLevel === 1) {
        nextBtn.classList.remove("hidden");
        showOverlay("ESCAPED", `Level 1 cleared in ${elapsedTime.toFixed(1)}s. Ready for shifting geometry?`, "REPLAY LVL 1");
      } else {
        showOverlay("MASTERED", `Level 2 cleared with ${timeLeft.toFixed(1)}s remaining!`, "PLAY AGAIN");
      }
      updateHud();
      return;
    }

    // Monster hearing & AI
    const distToPlayer = Math.hypot(player.x - monster.x, player.y - monster.y);
    const hearingRadius = 90 + noiseLevel * 3.6;

    if (noiseLevel >= 65 || (noiseLevel >= 22 && distToPlayer < hearingRadius)) {
      monster.state = "HUNTING";
      monster.targetX = player.x;
      monster.targetY = player.y;
      monster.alertTimer = 2.8;
    } else if (monster.alertTimer > 0) {
      monster.alertTimer -= dt;
      if (monster.alertTimer <= 0) {
        monster.state = "DORMANT";
      } else if (monster.state === "HUNTING" && noiseLevel < 20) {
        monster.state = "ALERT";
      }
    }

    if (monster.state === "HUNTING" || monster.state === "ALERT") {
      const dx = monster.targetX - monster.x;
      const dy = monster.targetY - monster.y;
      const d = Math.hypot(dx, dy);
      if (d > 4) {
        const spd = monster.state === "HUNTING" ? monster.chaseSpeed : monster.speed * 1.25;
        moveEntityWithWalls(monster, (dx / d) * spd * dt, (dy / d) * spd * dt);
      }
    } else {
      monster.patrolAngle += dt * 0.7;
      const px = Math.cos(monster.patrolAngle) * monster.speed * 0.55 * dt;
      const py = Math.sin(monster.patrolAngle * 0.8) * monster.speed * 0.55 * dt;
      moveEntityWithWalls(monster, px, py);
    }

    // Catch player
    if (Math.hypot(player.x - monster.x, player.y - monster.y) < player.r + monster.r - 2) {
      gameState = "lost";
      showOverlay("CAUGHT", `It heard your footsteps in the dark (${player.keys}/3 keys, ${elapsedTime.toFixed(1)}s).`, "TRY AGAIN");
    }

    // Update ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 140 * dt;
      rp.alpha -= 0.9 * dt;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        ripples.splice(i, 1);
      }
    }

    updateHud();
  }

  function draw() {
    // Silent Room background: muted slate floorboards
    ctx.fillStyle = "#080b12";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#111724";
    ctx.lineWidth = 1;
    for (let y = 0; y < H; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let x = 0; x < W; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // Floor hazards (distinct idle, selected, completed states)
    for (const h of hazards) {
      if (!h.active) {
        ctx.fillStyle = "rgba(71, 85, 105, 0.08)";
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeStyle = "rgba(71, 85, 105, 0.22)";
        ctx.strokeRect(h.x, h.y, h.w, h.h);
        continue;
      }
      if (h.state === "completed") {
        ctx.fillStyle = "rgba(34, 197, 94, 0.14)";
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeStyle = "rgba(34, 197, 94, 0.45)";
        ctx.strokeRect(h.x, h.y, h.w, h.h);
      } else if (h.state === "selected") {
        ctx.fillStyle = h.type === "glass" ? "rgba(244, 162, 97, 0.28)" : "rgba(180, 100, 60, 0.3)";
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.strokeRect(h.x, h.y, h.w, h.h);
        ctx.lineWidth = 1;
      } else {
        ctx.fillStyle = h.type === "glass" ? "rgba(244, 162, 97, 0.18)" : "rgba(180, 100, 60, 0.2)";
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.strokeStyle = h.type === "glass" ? "rgba(244, 162, 97, 0.55)" : "rgba(180, 100, 60, 0.55)";
        ctx.strokeRect(h.x, h.y, h.w, h.h);
      }
    }

    // Exit door (distinct idle, selected, completed states)
    ctx.fillStyle = exitDoor.state === "completed" ? "#4ade80" : player.keys >= 3 ? "#22c55e" : "#334155";
    ctx.fillRect(exitDoor.x, exitDoor.y, exitDoor.w, exitDoor.h);
    ctx.strokeStyle = exitDoor.state === "selected" ? "#38bdf8" : player.keys >= 3 ? "#86efac" : "#94a3b8";
    ctx.lineWidth = exitDoor.state === "selected" ? 3 : 2;
    ctx.strokeRect(exitDoor.x, exitDoor.y, exitDoor.w, exitDoor.h);
    ctx.lineWidth = 1;

    // Walls (low-contrast architectural framing) + shifting walls
    ctx.fillStyle = "#161d2b";
    ctx.strokeStyle = "#243044";
    for (const w of walls) {
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    }

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#38bdf8";
    for (const sw of shiftingWalls) {
      ctx.fillRect(sw.x, sw.y, sw.w, sw.h);
      ctx.strokeRect(sw.x, sw.y, sw.w, sw.h);
    }

    // Sound ripples
    for (const rp of ripples) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, rp.alpha);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Keys (distinct idle, selected, completed states)
    for (const k of collectibles) {
      if (k.state === "completed") {
        ctx.strokeStyle = "rgba(250, 204, 21, 0.28)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
        continue;
      }

      ctx.fillStyle = k.state === "selected" ? "rgba(56, 189, 248, 0.28)" : "rgba(250, 204, 21, 0.22)";
      ctx.beginPath();
      ctx.arc(k.x, k.y, k.r + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = k.state === "selected" ? "#fef08a" : "#fde047";
      ctx.beginPath();
      ctx.arc(k.x, k.y, k.r, 0, Math.PI * 2);
      ctx.fill();

      if (k.state === "selected") {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(k.x, k.y, k.r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }

    // First-interaction hint (removed after first key is collected)
    if (!firstInteractionDone && gameState === "playing") {
      const firstKey = collectibles[0];
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(firstKey.x - 105, firstKey.y - 42, 210, 24);
      ctx.strokeStyle = "#fde047";
      ctx.strokeRect(firstKey.x - 105, firstKey.y - 42, 210, 24);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hold SHIFT to tiptoe & grab key", firstKey.x, firstKey.y - 26);
    }

    // Monster + on-screen hearing feedback
    if (monster.state === "HUNTING" || monster.state === "ALERT") {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = monster.state === "HUNTING" ? "rgba(239, 68, 68, 0.45)" : "rgba(245, 158, 11, 0.4)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(monster.x, monster.y, monster.r + 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = monster.state === "HUNTING" ? "#fca5a5" : "#fcd34d";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(monster.state === "HUNTING" ? "HEARD!" : "ALERT", monster.x, monster.y - monster.r - 10);
    }

    ctx.fillStyle = monster.state === "HUNTING" ? "#ef4444" : monster.state === "ALERT" ? "#f59e0b" : "#7f1d1d";
    ctx.beginPath();
    ctx.arc(monster.x, monster.y, monster.r, 0, Math.PI * 2);
    ctx.fill();

    // Player
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
    ctx.fill();

    // Darkness vignette centered on player
    const grad = ctx.createRadialGradient(player.x, player.y, 70, player.x, player.y, 330);
    grad.addColorStop(0, "rgba(0, 0, 0, 0)");
    grad.addColorStop(1, "rgba(2, 3, 6, 0.92)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    draw();

    requestAnimationFrame(loop);
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyR" && !e.repeat) {
      startGame();
      return;
    }
    keysPressed.add(e.code);
  });

  window.addEventListener("keyup", (e) => {
    keysPressed.delete(e.code);
  });

  canvas.addEventListener("pointerdown", (e) => {
    const pt = mapPointerToCanvas(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.active = true;
    pointer.down = true;
    pointer.tiptoe = e.button === 2 || e.shiftKey;
  });

  window.addEventListener("pointerup", () => {
    pointer.down = false;
    pointer.tiptoe = false;
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointermove", (e) => {
    const pt = mapPointerToCanvas(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.active = true;
  });

  canvas.addEventListener("pointerleave", () => {
    pointer.active = false;
  });

  window.addEventListener("blur", clearHeldInputs);

  startBtn.addEventListener("click", startGame);
  nextBtn.addEventListener("click", () => {
    currentLevel = 2;
    startGame();
  });
  retryBtn.addEventListener("click", startGame);

  resetGame();
  requestAnimationFrame(loop);
})();
