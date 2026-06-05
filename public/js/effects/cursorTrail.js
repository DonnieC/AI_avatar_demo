// cursorTrail.js — Cyberpunk mouse trail effect

(function () {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let W, H;
  function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
  resize();
  window.addEventListener('resize', resize);

  const CYAN    = '#00C8D8';
  const MAGENTA = '#8B2FC9';
  const LIME    = '#88CC00';
  const COLORS  = [CYAN, CYAN, CYAN, CYAN, MAGENTA, LIME];

  let mx = -999, my = -999, prevMx = -999, prevMy = -999;
  let ringAngle = 0;
  const particles = [];

  document.addEventListener('mousemove', e => {
    prevMx = mx; prevMy = my;
    mx = e.clientX; my = e.clientY;
    spawnParticles();
  });

  function spawnParticles() {
    const dx = mx - prevMx, dy = my - prevMy;
    const speed = Math.sqrt(dx * dx + dy * dy);
    const count = Math.min(10, 2 + Math.floor(speed / 8));

    for (let i = 0; i < count; i++) {
      const t = i / count;
      // Interpolate spawn position along the movement vector
      const sx = prevMx + dx * t + (Math.random() - 0.5) * 5;
      const sy = prevMy + dy * t + (Math.random() - 0.5) * 5;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const isDiamond = Math.random() < 0.12;

      particles.push({
        x: sx, y: sy,
        vx: (Math.random() - 0.5) * 1.8,
        vy: (Math.random() - 0.5) * 1.8 - 0.4,
        size: isDiamond ? 2.5 + Math.random() * 2 : 1 + Math.random() * 2.5,
        color,
        alpha: 0.8 + Math.random() * 0.2,
        decay: isDiamond ? 0.022 : 0.04 + Math.random() * 0.03,
        isDiamond,
      });
    }
  }

  // --- Draw helpers ---

  function drawDot(p) {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.shadowBlur = 10;
    ctx.shadowColor = p.color;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDiamond(p) {
    const s = p.size * 2;
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.shadowBlur = 14;
    ctx.shadowColor = p.color;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x,     p.y - s);
    ctx.lineTo(p.x + s, p.y    );
    ctx.lineTo(p.x,     p.y + s);
    ctx.lineTo(p.x - s, p.y    );
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function drawCursorReticle(x, y) {
    if (x < 0 || y < 0) return;
    ringAngle += 0.04;

    // Three rotating arc segments
    ctx.save();
    ctx.strokeStyle = CYAN;
    ctx.shadowBlur = 16;
    ctx.shadowColor = CYAN;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const a = ringAngle + (i * Math.PI * 2) / 3;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(x, y, 13, a, a + 0.75);
      ctx.stroke();
    }
    ctx.restore();

    // Outer faint ring
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 1;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Centre dot
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = CYAN;
    ctx.shadowBlur = 10;
    ctx.shadowColor = CYAN;
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- Orb burst (called externally) ---

  window.spawnOrbBurst = function (cx, cy, radius) {
    const count = 90;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      // Spawn at the orb's circumference so particles emerge from behind the orb edge
      const sx = cx + Math.cos(angle) * radius;
      const sy = cy + Math.sin(angle) * radius;
      const speed = 2.5 + Math.random() * 6;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const isDiamond = Math.random() < 0.2;
      particles.push({
        x: sx, y: sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: isDiamond ? 3 + Math.random() * 2.5 : 1.5 + Math.random() * 3,
        color,
        alpha: 0.9 + Math.random() * 0.1,
        decay: isDiamond ? 0.018 : 0.025 + Math.random() * 0.025,
        isDiamond,
      });
    }
  };

  window.spawnOrbHeartBurst = function (cx, cy) {
    const count = 120;
    const scale = 9;
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2;
      // Parametric heart curve
      const hx = scale * 16 * Math.pow(Math.sin(t), 3);
      const hy = -scale * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      const sx = cx + hx + (Math.random() - 0.5) * 4;
      const sy = cy + hy + (Math.random() - 0.5) * 4;
      // Velocity: outward from heart center
      const dist = Math.sqrt(hx * hx + hy * hy) || 1;
      const speed = 1.5 + Math.random() * 4;
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      const isDiamond = Math.random() < 0.25;
      particles.push({
        x: sx, y: sy,
        vx: (hx / dist) * speed,
        vy: (hy / dist) * speed,
        size: isDiamond ? 3 + Math.random() * 2 : 1.5 + Math.random() * 2.5,
        color,
        alpha: 1,
        decay: isDiamond ? 0.014 : 0.02 + Math.random() * 0.02,
        isDiamond,
      });
    }
  };

  // --- Main loop ---

  function animate() {
    ctx.clearRect(0, 0, W, H);

    drawCursorReticle(mx, my);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= p.decay;
      if (p.alpha <= 0) { particles.splice(i, 1); continue; }
      if (p.isDiamond) drawDiamond(p); else drawDot(p);
    }

    requestAnimationFrame(animate);
  }

  animate();
})();
