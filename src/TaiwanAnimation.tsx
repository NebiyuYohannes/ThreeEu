import React from 'react';
import { useCurrentFrame, interpolate } from 'remotion';
import { ThreeAsiaMap } from './ThreeAsiaMap';

export const TaiwanAnimation: React.FC = () => {
  const frame = useCurrentFrame();

  const titleSlide = interpolate(
    frame,
    [30, 50],
    [18, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const titleOpacity = interpolate(
    frame,
    [30, 50],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const exitSlide = interpolate(
    frame,
    [280, 299],
    [0, -8],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // --- Film Grain (ultra-subtle, deterministic for Remotion) ---
  const grainX = ((frame * 7 + 13) % 100) - 50;
  const grainY = ((frame * 11 + 29) % 100) - 50;

  return (
    <div
      style={{
        flex: 1,
        backgroundColor: '#0a0d14',
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <style>
        {`
          @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;500;700;900&family=Playfair+Display:ital,wght@0,600;1,400&display=swap');
          
          .vignette {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: radial-gradient(circle, rgba(10,13,20,0) 40%, rgba(5,7,10,0.85) 95%);
            pointer-events: none;
            z-index: 10;
          }
        `}
      </style>

      <div className="vignette" />

      <div
        style={{
          width: '100%',
          height: '100%',
          transformOrigin: 'center center',
        }}
      >
        <ThreeAsiaMap frame={frame} />
      </div>

      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          backgroundSize: '128px 128px',
          transform: `translate(${grainX}px, ${grainY}px)`,
          opacity: 0.02,
          pointerEvents: 'none',
          zIndex: 12,
          mixBlendMode: 'overlay',
        }}
      />

    </div>
  );
};
