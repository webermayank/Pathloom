import { useRef, useState, type JSX, type MouseEvent } from 'react';

/**
 * Transparent SVG recreation of the Pathloom "P" woven graph mark.
 * Original navy strokes are recolored to #E8F1F2 for dark backgrounds.
 */
export function PathloomSvgMark({
  className = 'h-[112px] w-[112px]',
}: {
  readonly className?: string;
}): JSX.Element {
  return (
    <svg viewBox="0 0 120 128" fill="none" aria-label="Pathloom logo" className={className}>
      {/* Navy-recolored (#E8F1F2) outer "P" spine and arc */}
      <path d="M36 22 V106" stroke="#E8F1F2" strokeWidth="9.5" strokeLinecap="round" />
      <path
        d="M36 22 H60 C84 22 98 37 98 56 C98 75 84 90 60 90 H50"
        stroke="#E8F1F2"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M54 48 C68 48 80 60 88 78" stroke="#E8F1F2" strokeWidth="8.5" strokeLinecap="round" />
      {/* Vertical teal bar & woven branches */}
      <path d="M54 22 V92" stroke="#2EC4B6" strokeWidth="8.5" strokeLinecap="round" />
      <path d="M36 46 C48 34 62 34 78 30" stroke="#2EC4B6" strokeWidth="8" strokeLinecap="round" />
      <path d="M20 56 H54" stroke="#2EC4B6" strokeWidth="8" strokeLinecap="round" />
      <path d="M36 104 C48 104 54 98 54 88" stroke="#2EC4B6" strokeWidth="8" strokeLinecap="round" />
      {/* Signature amber woven thread */}
      <path
        d="M36 86 C48 72 62 72 72 64 C79 58 84 56 91 56"
        stroke="#FFB547"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Teal tip accent */}
      <path d="M36 88 C39 82 43 79 47 76" stroke="#2EC4B6" strokeWidth="6" strokeLinecap="round" />
      {/* Nodes with hollow centers */}
      <circle cx="36" cy="22" r="10.5" fill="#E8F1F2" />
      <circle cx="36" cy="22" r="4.8" fill="#0E1F28" />

      <circle cx="36" cy="106" r="10.5" fill="#E8F1F2" />
      <circle cx="36" cy="106" r="4.8" fill="#0E1F28" />

      <circle cx="80" cy="30" r="9.5" fill="#2EC4B6" />
      <circle cx="80" cy="30" r="4.2" fill="#0E1F28" />

      <circle cx="20" cy="56" r="9.5" fill="#2EC4B6" />
      <circle cx="20" cy="56" r="4.2" fill="#0E1F28" />

      <circle cx="94" cy="56" r="9.5" fill="#2EC4B6" />
      <circle cx="94" cy="56" r="4.2" fill="#0E1F28" />

      <circle cx="52" cy="88" r="9.5" fill="#2EC4B6" />
      <circle cx="52" cy="88" r="4.2" fill="#0E1F28" />
    </svg>
  );
}

export function HeroGraphEmblem(): JSX.Element {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [parallax, setParallax] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>): void => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    setParallax({
      x: Math.max(-6, Math.min(6, nx * 6)),
      y: Math.max(-6, Math.min(6, ny * 6)),
    });
  };

  const handleMouseLeave = (): void => {
    setParallax({ x: 0, y: 0 });
  };

  return (
    <div
      ref={wrapperRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative mx-auto w-full max-w-[580px] select-none"
    >
      <div
        className="transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: `translate3d(${parallax.x}px, ${parallax.y}px, 0)` }}
      >
        <div
          className="pl-hero-float relative overflow-hidden rounded-3xl"
          style={{
            WebkitMaskImage:
              'radial-gradient(ellipse 88% 84% at 50% 50%, #000 62%, transparent 100%)',
            maskImage: 'radial-gradient(ellipse 88% 84% at 50% 50%, #000 62%, transparent 100%)',
          }}
        >
          <img
            src="/brand/pathloom-hero-graph.jpg"
            alt="Pathloom dependency graph emblem connecting auth.ts, db.ts, api.ts, graph.ts, parser.ts, cli.ts, and index.ts"
            className="block h-auto w-full object-contain"
          />
        </div>
      </div>
    </div>
  );
}
