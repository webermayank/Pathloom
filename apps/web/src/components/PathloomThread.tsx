import { useEffect, useRef, type JSX } from 'react';

interface Point {
  x: number;
  y: number;
}

interface JunctionNode {
  nx: number;
  ny: number;
  color: string;
  pulse: number;
  ringRadius: number;
  lastTriggered: number;
}

const FULL_JUNCTIONS: ReadonlyArray<{
  readonly nx: number;
  readonly ny: number;
  readonly color: string;
}> = [
  { nx: 0.14, ny: 0.24, color: '#5FB3A1' },
  { nx: 0.31, ny: 0.62, color: '#7C9CBF' },
  { nx: 0.48, ny: 0.28, color: '#8DB38B' },
  { nx: 0.64, ny: 0.68, color: '#5FB3A1' },
  { nx: 0.78, ny: 0.3, color: '#7C9CBF' },
  { nx: 0.9, ny: 0.58, color: '#8DB38B' },
  { nx: 0.56, ny: 0.5, color: '#A8EBDD' },
];

const CALM_JUNCTIONS: ReadonlyArray<{
  readonly nx: number;
  readonly ny: number;
  readonly color: string;
}> = [
  { nx: 0.24, ny: 0.36, color: '#5FB3A1' },
  { nx: 0.52, ny: 0.52, color: '#7C9CBF' },
  { nx: 0.76, ny: 0.38, color: '#8DB38B' },
];

const MOBILE_JUNCTIONS: ReadonlyArray<{
  readonly nx: number;
  readonly ny: number;
  readonly color: string;
}> = [
  { nx: 0.16, ny: 0.24, color: '#5FB3A1' },
  { nx: 0.78, ny: 0.3, color: '#7C9CBF' },
  { nx: 0.46, ny: 0.62, color: '#8DB38B' },
  { nx: 0.82, ny: 0.74, color: '#5FB3A1' },
];

/**
 * Lightweight Canvas 2D slithering connection thread that starts automatically on load.
 * Under prefers-reduced-motion: reduce, uses a calmer, slower, smaller path with softer
 * sparkles rather than freezing completely.
 */
export function PathloomThread(): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isReduced = motionQuery.matches;

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    let isMobile = width < 640;

    const pickJunctions = (): JunctionNode[] => {
      const source = isReduced ? CALM_JUNCTIONS : isMobile ? MOBILE_JUNCTIONS : FULL_JUNCTIONS;
      return source.map((j) => ({
        ...j,
        pulse: 0,
        ringRadius: 4,
        lastTriggered: -10,
      }));
    };

    let junctions: JunctionNode[] = pickJunctions();

    const resize = (): void => {
      const nextWidth = container.clientWidth || window.innerWidth;
      const nextHeight = container.clientHeight || window.innerHeight;
      const nextMobile = nextWidth < 640;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      width = nextWidth;
      height = nextHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (nextMobile !== isMobile) {
        isMobile = nextMobile;
        junctions = pickJunctions();
      }
    };

    resize();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    const onMotionChange = (event: MediaQueryListEvent): void => {
      isReduced = event.matches;
      junctions = pickJunctions();
    };
    motionQuery.addEventListener('change', onMotionChange);

    const trail: Point[] = [];
    let headX = width * 0.12;
    let headY = height * 0.36;
    let angle = 0.12;
    let targetIdx = 0;
    let elapsed = 0;
    let lastFrame = performance.now();
    let rafId: number | null = null;
    let inView = true;

    for (let i = 24; i >= 0; i -= 1) {
      trail.push({ x: headX - i * 3.5, y: headY });
    }

    const step = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;
      elapsed += dt;

      const maxTrailPoints = isReduced ? 56 : isMobile ? 72 : 132;
      const targetNode = junctions[targetIdx % junctions.length];
      if (targetNode) {
        const tx = targetNode.nx * width;
        const ty = targetNode.ny * height;
        const dx = tx - headX;
        const dy = ty - headY;
        const dist = Math.hypot(dx, dy);

        const swayAmp = isReduced ? 0.08 : 0.24;
        const swayFreq = isReduced ? 1.1 : 2.1;
        const desiredAngle = Math.atan2(dy, dx) + Math.sin(elapsed * swayFreq) * swayAmp;
        let angleDiff = desiredAngle - angle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        angle += angleDiff * Math.min(1, dt * (isReduced ? 2.1 : 3.2));

        const baseSpeed = isReduced ? 58 : isMobile ? 105 : 148;
        const speed = baseSpeed + Math.sin(elapsed * 1.1) * (isReduced ? 8 : 24);
        headX += Math.cos(angle) * speed * dt;
        headY += Math.sin(angle) * speed * dt;

        headX = Math.max(-20, Math.min(width + 20, headX));
        headY = Math.max(24, Math.min(height - 24, headY));

        if (dist < 40) {
          targetIdx =
            (targetIdx + 1 + (!isReduced && Math.random() > 0.65 ? 1 : 0)) % junctions.length;
        }
      }

      trail.push({ x: headX, y: headY });
      while (trail.length > maxTrailPoints) {
        trail.shift();
      }

      const cooldown = isReduced ? 5.5 : 2.2;
      for (const node of junctions) {
        const jx = node.nx * width;
        const jy = node.ny * height;
        const d = Math.hypot(headX - jx, headY - jy);
        if (d < 34 && elapsed - node.lastTriggered > cooldown) {
          node.pulse = isReduced ? 0.55 : 1;
          node.ringRadius = 4;
          node.lastTriggered = elapsed;
        }
        if (node.pulse > 0.005) {
          node.pulse = Math.max(0, node.pulse - dt * (isReduced ? 0.55 : 0.72));
          node.ringRadius += dt * (isReduced ? 20 : 36);
        }
      }

      ctx.clearRect(0, 0, width, height);

      for (const node of junctions) {
        const jx = node.nx * width;
        const jy = node.ny * height;

        if (node.pulse > 0.01) {
          if (!isReduced) {
            ctx.beginPath();
            ctx.arc(jx, jy, node.ringRadius, 0, Math.PI * 2);
            ctx.strokeStyle = node.color;
            ctx.globalAlpha = node.pulse * 0.55;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }

          const glow = ctx.createRadialGradient(jx, jy, 0, jx, jy, isReduced ? 14 : 22);
          glow.addColorStop(0, `rgba(176, 240, 226, ${node.pulse * 0.55})`);
          glow.addColorStop(1, 'rgba(95, 179, 161, 0)');
          ctx.beginPath();
          ctx.arc(jx, jy, isReduced ? 14 : 22, 0, Math.PI * 2);
          ctx.fillStyle = glow;
          ctx.globalAlpha = 1;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(jx, jy, 2.2 + node.pulse * (isReduced ? 1.4 : 2.4), 0, Math.PI * 2);
        ctx.fillStyle = node.pulse > 0.2 ? '#D9FBF3' : node.color;
        ctx.globalAlpha = 0.2 + node.pulse * 0.75;
        ctx.fill();
      }

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const maxAlpha = isReduced ? 0.52 : 0.78;
      for (let i = 1; i < trail.length; i += 1) {
        const prev = trail[i - 1];
        const curr = trail[i];
        if (!prev || !curr) continue;
        const t = i / trail.length;
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.strokeStyle = t > 0.72 ? '#8FE3D0' : '#5FB3A1';
        ctx.globalAlpha = t * t * maxAlpha;
        ctx.lineWidth = 0.5 + t * (isReduced ? 1.8 : 2.4);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      const headRadius = isReduced ? 14 : 20;
      const headGlow = ctx.createRadialGradient(headX, headY, 0, headX, headY, headRadius);
      headGlow.addColorStop(0, `rgba(216, 251, 243, ${isReduced ? 0.72 : 0.92})`);
      headGlow.addColorStop(0.35, `rgba(110, 206, 186, ${isReduced ? 0.28 : 0.42})`);
      headGlow.addColorStop(1, 'rgba(95, 179, 161, 0)');
      ctx.beginPath();
      ctx.arc(headX, headY, headRadius, 0, Math.PI * 2);
      ctx.fillStyle = headGlow;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(headX, headY, isReduced ? 2.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#EAFDF8';
      ctx.fill();

      rafId = window.requestAnimationFrame(step);
    };

    const start = (): void => {
      if (rafId !== null || document.hidden || !inView) return;
      lastFrame = performance.now();
      rafId = window.requestAnimationFrame(step);
    };

    const stop = (): void => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onVisibility = (): void => {
      if (document.hidden) stop();
      else start();
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        inView = entry ? entry.isIntersecting : true;
        if (inView) start();
        else stop();
      },
      { threshold: 0.01 },
    );

    intersectionObserver.observe(container);
    document.addEventListener('visibilitychange', onVisibility);
    start();

    return () => {
      stop();
      motionQuery.removeEventListener('change', onMotionChange);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}

/**
 * Subtle single-stroke SVG connector between lower sections.
 */
export function ThreadConnector({ flip = false }: { readonly flip?: boolean }): JSX.Element {
  const pathD = flip
    ? 'M -40 16 C 300 68, 620 -6, 960 44 C 1180 74, 1340 18, 1480 40'
    : 'M -40 42 C 280 -6, 620 72, 960 20 C 1190 -8, 1340 50, 1480 24';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative mx-auto h-14 w-full overflow-hidden bg-transparent"
    >
      <svg viewBox="0 0 1440 64" fill="none" preserveAspectRatio="none" className="h-full w-full">
        <path d={pathD} stroke="#192023" strokeWidth="1" />
        <path
          d={pathD}
          pathLength={1000}
          stroke={flip ? '#8DB38B' : '#5FB3A1'}
          strokeWidth="1.5"
          strokeLinecap="round"
          className="pl-thread-connector"
        />
      </svg>
    </div>
  );
}
