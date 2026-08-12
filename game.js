(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const mode = document.body.dataset.mode === "watch" ? "watch" : "play";
  const isWatchMode = mode === "watch";
  const isOperatorMode = isWatchMode && new URLSearchParams(window.location.search).get("operator") === "1";
  const W = 960;
  const H = 540;
  const PLAYER_Y = H - 92;
  const STORAGE_KEY = "signal-drift-best";
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  const ui = {
    overlay: document.getElementById("gameOverlay"),
    overlayKicker: document.getElementById("overlayKicker"),
    overlayTitle: document.getElementById("overlayTitle"),
    overlayCopy: document.getElementById("overlayCopy"),
    startButton: document.getElementById("startButton"),
    pauseButton: document.getElementById("pauseButton"),
    shareWatchButton: document.getElementById("shareWatchButton"),
    score: document.getElementById("scoreValue"),
    best: document.getElementById("bestValue"),
    run: document.getElementById("runValue"),
    status: document.getElementById("statusText"),
    statusDot: document.getElementById("statusDot"),
    liveMessage: document.getElementById("liveMessage"),
    modeName: document.getElementById("modeName"),
    watchNoteText: document.getElementById("watchNoteText"),
  };

  const input = { left: false, right: false, pointerX: null };
  const operatorRelease = { left: null, right: null };
  let random = seededRandom(isWatchMode ? 19870314 : Math.floor(Date.now() / 60000));
  let lastFrame = performance.now();
  let animationFrame;

  const state = {
    status: isWatchMode ? "playing" : "idle",
    score: 0,
    best: Number.parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10) || 0,
    run: 1,
    time: 0,
    streak: 0,
    spawnTimer: 0.15,
    restartTimer: 0,
    player: { x: W / 2, vx: 0, tilt: 0 },
    gates: [],
    shards: [],
    particles: [],
    stars: [],
    flash: 0,
    previousGateX: W / 2,
  };

  for (let i = 0; i < 90; i += 1) {
    state.stars.push({
      x: random() * W,
      y: random() * H,
      size: random() * 1.8 + 0.3,
      speed: random() * 0.45 + 0.1,
      alpha: random() * 0.45 + 0.12,
    });
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6d2b79f5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function formatScore(value) {
    return String(Math.max(0, Math.floor(value))).padStart(4, "0");
  }

  function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function resetRun(nextRun = state.run, seed = null) {
    if (seed !== null) random = seededRandom(seed);
    state.status = "playing";
    state.score = 0;
    state.time = 0;
    state.streak = 0;
    state.spawnTimer = 0.15;
    state.restartTimer = 0;
    state.run = nextRun;
    state.player = { x: W / 2, vx: 0, tilt: 0 };
    state.gates.length = 0;
    state.shards.length = 0;
    state.particles.length = 0;
    state.flash = 0;
    state.previousGateX = W / 2;
    ui.overlay?.classList.add("hidden");
    ui.statusDot?.classList.remove("alert");
    setStatus(isWatchMode ? `Live run ${String(state.run).padStart(2, "0")} · ${isOperatorMode ? "Codex connected" : "pilot online"}` : "Signal locked · find the first gap");
    updateTelemetry();
  }

  function beginManualRun() {
    if (state.status === "idle" || state.status === "over") {
      resetRun(state.status === "over" ? state.run + 1 : 1);
    }
    if (state.status === "paused") resumeRun();
  }

  function endRun() {
    if (state.status !== "playing") return;
    state.status = "over";
    state.restartTimer = isWatchMode ? 2.2 : 0;
    state.best = Math.max(state.best, Math.floor(state.score));
    localStorage.setItem(STORAGE_KEY, String(state.best));
    burst(state.player.x, PLAYER_Y, "#ff836f", 30, 1.4);
    ui.statusDot?.classList.add("alert");
    setStatus(isWatchMode ? `Signal lost · recalibrating run ${state.run + 1}` : "Signal lost · try another line");
    updateTelemetry();
    if (!isWatchMode && ui.overlay) {
      ui.overlay.classList.remove("hidden");
      if (ui.overlayKicker) ui.overlayKicker.textContent = "Signal interrupted";
      if (ui.overlayTitle) ui.overlayTitle.textContent = `${formatScore(state.score)} points`;
      if (ui.overlayCopy) ui.overlayCopy.textContent = "The pulse caught your hull. Start a new run and make smaller corrections.";
      if (ui.startButton) ui.startButton.innerHTML = "Run it back <span aria-hidden=\"true\">→</span>";
    }
    announce(`Run ended at ${Math.floor(state.score)} points.`);
  }

  function togglePause() {
    if (state.status === "playing") pauseRun();
    else if (state.status === "paused") resumeRun();
  }

  function pauseRun() {
    state.status = "paused";
    setStatus(isWatchMode ? "Live feed paused" : "Run paused");
    if (ui.pauseButton) ui.pauseButton.innerHTML = "Resume <span aria-hidden=\"true\">▶</span>";
  }

  function resumeRun() {
    state.status = "playing";
    setStatus(isWatchMode ? `Live run ${String(state.run).padStart(2, "0")} · pilot online` : "Signal locked · find the next gap");
    if (ui.pauseButton) ui.pauseButton.innerHTML = isWatchMode ? "Pause feed <span aria-hidden=\"true\">Ⅱ</span>" : "Pause <span aria-hidden=\"true\">Ⅱ</span>";
  }

  function setStatus(message) {
    if (ui.status) ui.status.textContent = message;
  }

  function announce(message) {
    if (!ui.liveMessage) return;
    ui.liveMessage.textContent = "";
    window.setTimeout(() => { ui.liveMessage.textContent = message; }, 30);
  }

  function updateTelemetry() {
    if (ui.score) ui.score.textContent = formatScore(state.score);
    if (ui.best) ui.best.textContent = formatScore(state.best);
    if (ui.run) ui.run.textContent = String(state.run).padStart(2, "0");
  }

  function spawnGate() {
    const difficulty = Math.min(1, state.time / 55);
    const gapWidth = 232 - difficulty * 90 - Math.min(30, state.time * 0.35);
    const swing = 250 + difficulty * 110;
    const gapX = clamp(state.previousGateX + (random() - 0.5) * swing, 145, W - 145);
    const gate = {
      y: -28,
      gapX,
      gapWidth: Math.max(112, gapWidth),
      height: 19 + difficulty * 4,
      speed: 168 + state.time * 2.9,
      hue: random() > 0.5 ? "aqua" : "violet",
      passed: false,
    };
    state.gates.push(gate);
    state.previousGateX = gapX;

    const shardCount = random() > 0.6 ? 2 : 1;
    for (let i = 0; i < shardCount; i += 1) {
      state.shards.push({
        x: clamp(gapX + (random() - 0.5) * gapWidth * 0.68, 58, W - 58),
        y: -115 - i * 38,
        size: 7,
        speed: gate.speed * (0.97 + random() * 0.08),
        spin: random() * Math.PI,
        collected: false,
      });
    }
  }

  function findAutopilotTarget() {
    const upcoming = state.gates.filter((gate) => gate.y < PLAYER_Y + 120 && gate.y > -120);
    if (!upcoming.length) return W / 2 + Math.sin(state.time * 0.85) * 90;
    const next = upcoming.reduce((closest, gate) => gate.y > closest.y ? gate : closest, upcoming[0]);
    const wobble = reduceMotion ? 0 : Math.sin(state.time * 1.7 + state.run * 0.9) * Math.min(13, 4 + state.time * 0.1);
    return next.gapX + wobble;
  }

  function update(dt) {
    for (const star of state.stars) {
      star.y += star.speed * dt * (state.status === "playing" ? 1 + state.time * 0.018 : 0.25);
      if (star.y > H + 4) { star.y = -4; star.x = random() * W; }
    }

    updateParticles(dt);
    state.flash = Math.max(0, state.flash - dt * 2.8);

    if (state.status === "over") {
    if (isWatchMode) {
      state.restartTimer -= dt;
      if (state.restartTimer <= 0) resetRun(state.run + 1, 19870314 + state.run * 97);
      }
      return;
    }
    if (state.status !== "playing") return;

    state.time += dt;
    state.score += dt * (11 + state.time * 0.16);
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnGate();
      state.spawnTimer = Math.max(0.72, 1.26 - state.time * 0.006);
    }

    const player = state.player;
    if (isWatchMode && !isOperatorMode) {
      const target = findAutopilotTarget();
      const delta = target - player.x;
      player.vx += delta * dt * 7.2;
      player.vx *= Math.pow(0.0005, dt);
    } else {
      const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      if (direction !== 0) player.vx += direction * 1420 * dt;
      if (input.pointerX !== null) {
        const pointerDelta = input.pointerX - player.x;
        player.vx += pointerDelta * dt * 9;
      }
      player.vx *= Math.pow(0.00008, dt);
    }
    player.vx = clamp(player.vx, -520, 520);
    player.x = clamp(player.x + player.vx * dt, 38, W - 38);
    player.tilt += (clamp(player.vx / 420, -0.22, 0.22) - player.tilt) * dt * 8;
    if (isOperatorMode) {
      const operatorTarget = findAutopilotTarget();
      canvas.dataset.pilotState = `${Math.round(player.x)},${Math.round(operatorTarget)}`;
    }

    for (const gate of state.gates) {
      gate.y += gate.speed * dt;
      const crossing = gate.y + gate.height >= PLAYER_Y - 17 && gate.y <= PLAYER_Y + 17;
      if (crossing && !gate.passed) {
        gate.passed = true;
        const clear = Math.abs(player.x - gate.gapX) <= gate.gapWidth / 2 - 16;
        if (!clear) { endRun(); break; }
        state.streak += 1;
        state.score += 24 + state.streak * 2;
        burst(player.x, PLAYER_Y, "#7df4d5", 8, 0.7);
      }
    }

    for (const shard of state.shards) {
      shard.y += shard.speed * dt;
      shard.spin += dt * 3.2;
      if (!shard.collected && Math.hypot(player.x - shard.x, PLAYER_Y - shard.y) < 27) {
        shard.collected = true;
        state.score += 55;
        burst(shard.x, shard.y, "#f7d779", 16, 0.8);
        state.flash = 0.35;
        announce("Signal shard collected");
      }
    }

    state.gates = state.gates.filter((gate) => gate.y < H + 60);
    state.shards = state.shards.filter((shard) => shard.y < H + 40 && !shard.collected);
    updateTelemetry();
  }

  function burst(x, y, color, count, power) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const speed = (random() * 100 + 70) * power;
      state.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.45 + random() * 0.45, maxLife: 0.9, size: random() * 2.7 + 1, color });
    }
  }

  function updateParticles(dt) {
    for (const particle of state.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.97;
      particle.vy *= 0.97;
    }
    state.particles = state.particles.filter((particle) => particle.life > 0);
  }

  function draw() {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, "#091923");
    gradient.addColorStop(0.55, "#06131b");
    gradient.addColorStop(1, "#041017");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    drawGrid();
    drawStars();
    drawGates();
    drawShards();
    drawParticles();
    drawPlayer();
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(247, 215, 121, ${state.flash * 0.18})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = "rgba(125, 244, 213, 0.045)";
    ctx.lineWidth = 1;
    const offset = (state.time * 24) % 42;
    for (let x = 0; x <= W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = -42 + offset; y <= H; y += 42) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.strokeStyle = "rgba(125, 244, 213, 0.12)";
    ctx.beginPath(); ctx.moveTo(0, PLAYER_Y + 27); ctx.lineTo(W, PLAYER_Y + 27); ctx.stroke();
    ctx.restore();
  }

  function drawStars() {
    ctx.save();
    for (const star of state.stars) {
      ctx.globalAlpha = star.alpha;
      ctx.fillStyle = star.size > 1.6 ? "#7df4d5" : "#d9fffa";
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.restore();
  }

  function drawGates() {
    for (const gate of state.gates) {
      const leftWidth = gate.gapX - gate.gapWidth / 2;
      const rightX = gate.gapX + gate.gapWidth / 2;
      const color = gate.hue === "aqua" ? "#7df4d5" : "#a98cff";
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.8;
      ctx.fillRect(0, gate.y, leftWidth, gate.height);
      ctx.fillRect(rightX, gate.y, W - rightX, gate.height);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(0, gate.y + gate.height + 5, leftWidth, 2);
      ctx.fillRect(rightX, gate.y + gate.height + 5, W - rightX, 2);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 8]);
      ctx.beginPath(); ctx.moveTo(gate.gapX - gate.gapWidth / 2, gate.y - 12); ctx.lineTo(gate.gapX - gate.gapWidth / 2, gate.y + gate.height + 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gate.gapX + gate.gapWidth / 2, gate.y - 12); ctx.lineTo(gate.gapX + gate.gapWidth / 2, gate.y + gate.height + 12); ctx.stroke();
      ctx.restore();
    }
  }

  function drawShards() {
    for (const shard of state.shards) {
      ctx.save();
      ctx.translate(shard.x, shard.y);
      ctx.rotate(shard.spin);
      ctx.shadowColor = "#f7d779";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#f7d779";
      ctx.beginPath();
      ctx.moveTo(0, -shard.size * 1.5);
      ctx.lineTo(shard.size, 0);
      ctx.lineTo(0, shard.size * 1.5);
      ctx.lineTo(-shard.size, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    ctx.save();
    for (const particle of state.particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.restore();
  }

  function drawPlayer() {
    const { x, tilt } = state.player;
    ctx.save();
    ctx.translate(x, PLAYER_Y);
    ctx.rotate(tilt);
    ctx.shadowColor = "#7df4d5";
    ctx.shadowBlur = 22;
    const shipGradient = ctx.createLinearGradient(0, -23, 0, 25);
    shipGradient.addColorStop(0, "#d6fff5");
    shipGradient.addColorStop(0.5, "#7df4d5");
    shipGradient.addColorStop(1, "#24adad");
    ctx.fillStyle = shipGradient;
    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.lineTo(14, 10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 24);
    ctx.lineTo(-7, 7);
    ctx.lineTo(-14, 10);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#071018";
    ctx.beginPath();
    ctx.moveTo(0, -12); ctx.lineTo(5, 3); ctx.lineTo(0, 8); ctx.lineTo(-5, 3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f7d779";
    ctx.fillRect(-2, 13, 4, 8);
    ctx.restore();
  }

  function frame(now) {
    const dt = Math.min(0.04, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    update(dt);
    draw();
    animationFrame = requestAnimationFrame(frame);
  }

  function mapPointer(event) {
    const rect = canvas.getBoundingClientRect();
    input.pointerX = clamp(((event.clientX - rect.left) / rect.width) * W, 38, W - 38);
  }

  function copyWatchLink() {
    const url = new URL("watch.html", window.location.href).href;
    const finish = () => {
      const original = ui.shareWatchButton?.innerHTML;
      if (ui.shareWatchButton) ui.shareWatchButton.innerHTML = "Live link copied <span aria-hidden=\"true\">✓</span>";
      announce("Live pilot link copied");
      window.setTimeout(() => { if (ui.shareWatchButton && original) ui.shareWatchButton.innerHTML = original; }, 1800);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(finish).catch(finish);
    else finish();
  }

  function setupUi() {
    if (ui.modeName && isWatchMode) ui.modeName.textContent = isOperatorMode ? "Codex operator" : "Codex pilot";
    if (ui.pauseButton) ui.pauseButton.innerHTML = isWatchMode ? "Pause feed <span aria-hidden=\"true\">Ⅱ</span>" : "Pause <span aria-hidden=\"true\">Ⅱ</span>";
    if (isWatchMode) {
      ui.overlay?.classList.add("hidden");
      setStatus(isOperatorMode ? "Connecting Codex operator…" : "Connecting to pilot…");
      window.setTimeout(() => setStatus(isOperatorMode ? "Live run 01 · Codex connected" : "Live run 01 · pilot online"), 500);
      if (isOperatorMode && ui.watchNoteText) ui.watchNoteText.textContent = "Codex is steering this cockpit live. When this task stops, the operator feed will stop too.";
    }
    ui.startButton?.addEventListener("click", beginManualRun);
    ui.pauseButton?.addEventListener("click", togglePause);
    ui.shareWatchButton?.addEventListener("click", copyWatchLink);
    document.querySelectorAll("[data-control]").forEach((button) => {
      const direction = button.dataset.control;
      const press = (event) => { event.preventDefault(); input[direction] = true; if (!isWatchMode && state.status === "idle") beginManualRun(); };
      const release = (event) => { event.preventDefault(); input[direction] = false; };
      button.addEventListener("pointerdown", press);
      button.addEventListener("pointerup", release);
      button.addEventListener("pointercancel", release);
      button.addEventListener("pointerleave", release);
    });
    canvas.addEventListener("pointermove", (event) => { if (!isWatchMode) mapPointer(event); });
    canvas.addEventListener("pointerdown", (event) => { if (!isWatchMode) { mapPointer(event); beginManualRun(); } });
    canvas.addEventListener("pointerup", () => { input.pointerX = null; });
  }

  document.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "a", "A"].includes(event.key)) {
      input.left = true;
      if (isOperatorMode) {
        window.clearTimeout(operatorRelease.left);
        operatorRelease.left = window.setTimeout(() => { input.left = false; }, 145);
      }
      event.preventDefault();
    }
    if (["ArrowRight", "d", "D"].includes(event.key)) {
      input.right = true;
      if (isOperatorMode) {
        window.clearTimeout(operatorRelease.right);
        operatorRelease.right = window.setTimeout(() => { input.right = false; }, 145);
      }
      event.preventDefault();
    }
    if ([" ", "Enter"].includes(event.key) && !isWatchMode) { event.preventDefault(); beginManualRun(); }
    if (["Escape", "p", "P"].includes(event.key)) { event.preventDefault(); togglePause(); }
  });
  document.addEventListener("keyup", (event) => {
    if (isOperatorMode) return;
    if (["ArrowLeft", "a", "A"].includes(event.key)) input.left = false;
    if (["ArrowRight", "d", "D"].includes(event.key)) input.right = false;
  });

  resizeCanvas();
  setupUi();
  updateTelemetry();
  if (isWatchMode) resetRun(1, 19870314);
  draw();
  animationFrame = requestAnimationFrame(frame);
  window.addEventListener("resize", resizeCanvas, { passive: true });
  window.addEventListener("beforeunload", () => cancelAnimationFrame(animationFrame));
})();
