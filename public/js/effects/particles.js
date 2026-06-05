// particles.js — Falling cyber particle animation
// CSS-animated geometric particles; JS only spawns and removes DOM elements.

(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const container = document.getElementById('particles-container');
  if (!container) return;

  // Neon cyberpunk color palette
  const COLORS = [
    '#00F0FF', // cyan
    '#00F0FF', // cyan (weighted)
    '#FF00FF', // magenta
    '#ADFF00', // lime
    '#00c8ff', // light cyan
    '#cc00ff', // purple-magenta
  ];

  // Particle shape variants: squares, diamonds, thin lines
  const TYPES = ['square', 'diamond', 'line-h', 'line-v', 'square', 'diamond'];

  const MAX_PARTICLES = 40;
  let count = 0;

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function spawnParticle() {
    if (count >= MAX_PARTICLES) return;

    const particle = document.createElement('div');
    particle.className = 'cyber-particle';

    const type = TYPES[Math.floor(Math.random() * TYPES.length)];
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const left = randomBetween(-1, 101);
    const fallDuration = randomBetween(4, 10);
    const delay = randomBetween(0, 1.2);
    const maxOpacity = randomBetween(0.15, 0.55);
    const drift = randomBetween(-40, 40);
    const rotStart = randomBetween(0, 360);
    const rotEnd = rotStart + randomBetween(-90, 90);

    let width, height, borderRadius, extra = '';

    if (type === 'square') {
      const s = randomBetween(3, 7);
      width = s; height = s;
      borderRadius = '0';
    } else if (type === 'diamond') {
      const s = randomBetween(4, 9);
      width = s; height = s;
      borderRadius = '0';
      extra = 'transform-origin: center;';
    } else if (type === 'line-h') {
      width = randomBetween(8, 22);
      height = randomBetween(1, 2);
      borderRadius = '0';
    } else {
      width = randomBetween(1, 2);
      height = randomBetween(8, 22);
      borderRadius = '0';
    }

    // Occasional larger "data fragment" particles
    if (Math.random() < 0.08) {
      width = randomBetween(12, 30);
      height = randomBetween(1, 3);
      borderRadius = '0';
    }

    particle.style.cssText = `
      left: ${left}%;
      width: ${width}px;
      height: ${height}px;
      background: ${color};
      border-radius: ${borderRadius};
      --max-opacity: ${maxOpacity};
      --drift: ${drift}px;
      --rot-start: ${rotStart}deg;
      --rot-end: ${rotEnd}deg;
      box-shadow: 0 0 ${randomBetween(2, 6)}px ${color};
      animation:
        particle-fall ${fallDuration}s ${delay}s linear forwards,
        particle-glitch ${randomBetween(3, 8)}s ${randomBetween(0, 3)}s step-end infinite;
      ${extra}
    `;

    count++;
    container.appendChild(particle);

    const totalMs = (fallDuration + delay) * 1000 + 200;
    setTimeout(() => {
      particle.remove();
      count--;
    }, totalMs);
  }

  function start() {
    // Initial burst
    for (let i = 0; i < 14; i++) {
      setTimeout(spawnParticle, i * 80);
    }
    // Steady stream
    setInterval(spawnParticle, 280);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
