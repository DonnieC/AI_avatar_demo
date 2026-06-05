// sakura.js — Falling cherry blossom petal animation
// CSS-animated petals; JS only spawns and removes DOM elements.

(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const container = document.getElementById('sakura-container');
  if (!container) return;

  // Petal color palette — shades of cherry blossom pink
  const COLORS = [
    '#ffb7d5', // soft pink
    '#ff9fc2', // medium pink
    '#ffd6e8', // pale blush
    '#ffcce0', // light rose
    '#ff85b3', // deeper pink
    '#ffe0ef', // near-white blush
  ];

  // Petal shape variants via border-radius
  const SHAPES = [
    '50% 0 50% 0',   // diamond petal
    '60% 0 60% 0',   // rounder petal
    '50% 20% 50% 20%', // oval petal
    '70% 0 70% 0',   // narrow petal
  ];

  const MAX_PETALS = 38;
  let petalCount = 0;
  let spawnInterval = null;

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function spawnPetal() {
    if (petalCount >= MAX_PETALS) return;

    const petal = document.createElement('div');
    petal.className = 'sakura-petal';

    const size = randomBetween(10, 20);
    const left = randomBetween(-2, 102); // % across viewport
    const fallDuration = randomBetween(7, 15);
    const swayDuration = randomBetween(2, 5);
    const swayOffset = randomBetween(-60, 60);  // px horizontal drift
    const delay = randomBetween(0, 1.5);
    const opacity = randomBetween(0.45, 0.88);
    const rotation = randomBetween(0, 360);
    const rotationEnd = rotation + randomBetween(-180, 180);
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];

    petal.style.cssText = `
      left: ${left}%;
      width: ${size}px;
      height: ${size * randomBetween(1.2, 1.8)}px;
      background: ${color};
      border-radius: ${shape};
      opacity: ${opacity};
      transform: rotate(${rotation}deg);
      animation:
        sakura-fall ${fallDuration}s ${delay}s linear forwards,
        sakura-sway ${swayDuration}s ${delay}s ease-in-out infinite alternate;
      --sway: ${swayOffset}px;
      --rot-start: ${rotation}deg;
      --rot-end: ${rotationEnd}deg;
    `;

    petalCount++;
    container.appendChild(petal);

    // Remove after fall animation completes to avoid DOM bloat
    const totalMs = (fallDuration + delay) * 1000 + 200;
    setTimeout(() => {
      petal.remove();
      petalCount--;
    }, totalMs);
  }

  function start() {
    // Burst of petals on load so screen isn't empty initially
    for (let i = 0; i < 12; i++) {
      setTimeout(spawnPetal, i * 120);
    }
    // Steady trickle thereafter
    spawnInterval = setInterval(spawnPetal, 320);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
