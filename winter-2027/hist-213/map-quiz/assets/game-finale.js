(() => {
  'use strict';

  const DURATION = 5200;
  const PARTICLE_LIMIT = 450;
  const COLORS = ['#74b9ff', '#64e2d1', '#d4a0ff', '#ffbd69', '#bdf468'];
  let active = null;

  function stop() {
    const run = active;
    if (!run) return;
    active = null;
    cancelAnimationFrame(run.frame);
    window.removeEventListener('resize', run.resize);
    window.removeEventListener('pagehide', stop);
    document.removeEventListener('visibilitychange', run.visibility);
    run.motion.removeEventListener?.('change', run.motionChange);
    run.context.setTransform(1, 0, 0, 1, 0, 0);
    run.context.clearRect(0, 0, run.canvas.width, run.canvas.height);
    run.canvas.hidden = true;
    run.particles.length = 0;
    run.rockets.length = 0;
  }

  function launch({perfect = false} = {}) {
    stop();
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.getElementById('finish-fireworks');
    if (motion.matches || document.hidden || !canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const run = {
      canvas, context, motion, frame: 0, width: 0, height: 0,
      particles: [], rockets: [], next: 0,
      start: performance.now(), previous: performance.now(),
      events: perfect
        ? [0, 200, 430, 690, 920, 1160, 1410, 1640, 1900, 2180, 2450, 2750]
        : [0, 340, 800, 1280, 1860, 2450],
    };
    active = run;
    canvas.hidden = false;
    // The overlay never captures a click, even if its host styling changes.
    canvas.style.pointerEvents = 'none';

    run.resize = () => {
      const width = Math.max(1, window.innerWidth);
      const height = Math.max(1, window.innerHeight);
      if (run.width && run.height) {
        for (const particle of run.particles) {
          particle.x *= width / run.width;
          particle.y *= height / run.height;
        }
      }
      run.width = width;
      run.height = height;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.lineCap = 'round';
    };
    run.visibility = () => { if (document.hidden) stop(); };
    run.motionChange = event => { if (event.matches) stop(); };
    run.resize();
    window.addEventListener('resize', run.resize);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', run.visibility);
    motion.addEventListener?.('change', run.motionChange);

    function sendRocket(number, elapsed) {
      // Alternating left/right heights form an arc above the map.
      const positions = [.22, .72, .43, .84, .16, .60, .35, .78, .52, .25, .67, .45];
      const x = positions[number % positions.length];
      run.rockets.push({
        x, fromX: Math.max(.08, Math.min(.92, x + (number % 2 ? -.10 : .10))),
        y: .18 + (number % 4) * .085,
        start: elapsed, flight: 540 + (number % 3) * 90,
        color: COLORS[number % COLORS.length], number,
      });
    }

    function burst(rocket) {
      const count = Math.min(perfect ? 58 : 62, PARTICLE_LIMIT - run.particles.length - run.rockets.length);
      const scale = Math.max(.65, Math.min(1.35, Math.min(run.width, run.height) / 740));
      const phase = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const angle = phase + (i / count) * Math.PI * 2 + (Math.random() - .5) * .08;
        const inner = i % 4 === 0;
        const speed = (inner ? 65 + Math.random() * 50 : 115 + Math.random() * 100) * scale;
        run.particles.push({
          x: rocket.x * run.width, y: rocket.y * run.height,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          life: 1.15 + Math.random() * .55, age: 0,
          radius: (inner ? 1.6 : 1.1) * scale,
          color: inner ? COLORS[(rocket.number + 1) % COLORS.length] : rocket.color,
        });
      }
    }

    function draw(timestamp) {
      if (active !== run) return;
      const elapsed = timestamp - run.start;
      if (elapsed >= DURATION) { stop(); return; }
      const dt = Math.max(0, Math.min(.04, (timestamp - run.previous) / 1000));
      run.previous = timestamp;
      context.clearRect(0, 0, run.width, run.height);

      while (run.next < run.events.length && elapsed >= run.events[run.next]) {
        if (run.particles.length + run.rockets.length < PARTICLE_LIMIT) sendRocket(run.next, elapsed);
        run.next++;
      }
      for (let i = run.rockets.length - 1; i >= 0; i--) {
        const rocket = run.rockets[i];
        const progress = Math.min(1, (elapsed - rocket.start) / rocket.flight);
        if (progress >= 1) {
          run.rockets.splice(i, 1);
          burst(rocket);
          continue;
        }
        const eased = 1 - (1 - progress) ** 2;
        const tail = 1 - (1 - Math.max(0, progress - .07)) ** 2;
        const x = (rocket.fromX + (rocket.x - rocket.fromX) * eased) * run.width;
        const y = (.94 + (rocket.y - .94) * eased) * run.height;
        context.strokeStyle = rocket.color;
        context.globalAlpha = .65;
        context.lineWidth = 1.8;
        context.beginPath();
        context.moveTo((rocket.fromX + (rocket.x - rocket.fromX) * tail) * run.width, (.94 + (rocket.y - .94) * tail) * run.height);
        context.lineTo(x, y);
        context.stroke();
      }

      const drag = Math.exp(-1.2 * dt);
      for (let i = run.particles.length - 1; i >= 0; i--) {
        const particle = run.particles[i];
        particle.age += dt;
        if (particle.age >= particle.life) { run.particles.splice(i, 1); continue; }
        const fromX = particle.x, fromY = particle.y;
        particle.vx *= drag;
        particle.vy = particle.vy * drag + 54 * dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        const alpha = (1 - particle.age / particle.life) ** 1.35;
        context.strokeStyle = particle.color;
        context.lineWidth = particle.radius;
        context.globalAlpha = alpha * .55;
        context.beginPath();
        context.moveTo(fromX - particle.vx * .028, fromY - particle.vy * .028);
        context.lineTo(particle.x, particle.y);
        context.stroke();
        context.fillStyle = particle.color;
        context.globalAlpha = alpha * .9;
        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      run.frame = requestAnimationFrame(draw);
    }
    run.frame = requestAnimationFrame(draw);
  }

  window.GreatLakesFinale = Object.freeze({launch, stop});
})();
