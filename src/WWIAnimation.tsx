import React from 'react';
import { useCurrentFrame, interpolate } from 'remotion';
import { ThreeEuropeMap } from './ThreeEuropeMap';

// Highly descriptive, cinematic timeline for WWI escalation
const declarations = [
  {
    week: 'WEEK 1',
    date: 'JULY 28, 1914',
    title: 'AUSTRIA-HUNGARY ATTACKS SERBIA',
    subtitle: 'Following the assassination of Archduke Franz Ferdinand, the Austro-Hungarian Empire declares war, igniting the conflict.',
  },
  {
    week: 'WEEK 2',
    date: 'JULY 30, 1914',
    title: 'RUSSIA MOBILIZES TO DEFEND SERBIA',
    subtitle: 'Bound by alliance, the Russian Empire orders full military mobilization to protect its Slavic neighbor Serbia.',
  },
  {
    week: 'WEEK 3',
    date: 'AUGUST 1-3, 1914',
    title: 'GERMANY DECLARES WAR ON RUSSIA',
    subtitle: 'France is allied with Russia — so Germany declares war on France too, launching a two-front assault.',
  },
  {
    week: 'WEEK 4',
    date: 'AUGUST 4, 1914',
    title: 'BELGIUM NEUTRALITY VIOLATED',
    subtitle: 'German columns breach the border of neutral Belgium to bypass French border fortresses, sparking global outrage.',
  },
  {
    week: 'WEEK 5',
    date: 'AUGUST 4, 1914',
    title: 'GREAT BRITAIN JOINS THE WAR',
    subtitle: 'Fulfilling its treaty to protect Belgian neutrality, the British Empire declares war, sealing the global escalation.',
  },
];

// Impact frames: moments of major war declarations
const IMPACT_FRAMES = [0, 100, 200, 300, 400, 500];

// Easing functions for cinematic transitions
const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

export const WWIAnimation: React.FC = () => {
  const frame = useCurrentFrame();

  const weekIndex = Math.min(4, Math.floor(frame / 120));
  const activeEvent = declarations[weekIndex];
  const relativeFrame = frame % 120;

  // Text transition with overlapping stagger: week label leads, title follows, subtitle trails
  const weekLabelOpacity = interpolate(
    relativeFrame,
    [0, 12, 100, 115],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const titleOpacity = interpolate(
    relativeFrame,
    [4, 22, 100, 117],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const subtitleOpacity = interpolate(
    relativeFrame,
    [10, 30, 100, 119],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Staggered slide-up with easing curves
  const weekSlide = interpolate(
    relativeFrame,
    [0, 14],
    [12, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const titleSlide = interpolate(
    relativeFrame,
    [4, 24],
    [18, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const subtitleSlide = interpolate(
    relativeFrame,
    [10, 32],
    [14, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Exit slide-down
  const exitSlide = interpolate(
    relativeFrame,
    [100, 119],
    [0, -8],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // --- Cinematic Impact Effects ---
  // Calculate the closest impact frame and how far we are from it
  let impactIntensity = 0;
  for (const impactFrame of IMPACT_FRAMES) {
    const delta = frame - impactFrame;
    if (delta >= 0 && delta < 15) {
      // Ease-out flash over 15 frames
      const t = delta / 15;
      impactIntensity = Math.max(impactIntensity, 1 - easeOutQuart(t));
    }
  }

  // Flash overlay opacity (max 0.12 — restrained, not blinding)
  const flashOpacity = impactIntensity * 0.12;

  // Contrast/brightness spike
  const contrastBoost = 1 + impactIntensity * 0.15;
  const brightnessBoost = 1 + impactIntensity * 0.06;

  // Zoom emphasis (very subtle: max 1.015x)
  const zoomScale = 1 + impactIntensity * 0.015;

  // --- Film Grain (ultra-subtle, deterministic for Remotion) ---
  // Use frame-based pseudo-random offset for grain noise pattern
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
      {/* Google Font Preload */}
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
          
          .letterbox-top {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 80px;
            background: #05070a;
            border-bottom: 1px solid rgba(255,255,255,0.03);
            z-index: 20;
          }

          .letterbox-bottom {
            position: absolute;
            bottom: 0;
            left: 0;
            width: 100%;
            height: 80px;
            background: #05070a;
            border-top: 1px solid rgba(255,255,255,0.03);
            z-index: 20;
          }
        `}
      </style>

      {/* Cinematic Overlays */}
      <div className="vignette" />

      {/* 3D Map with zoom emphasis on impact */}
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: `scale(${zoomScale})`,
          filter: `contrast(${contrastBoost}) brightness(${brightnessBoost})`,
          transformOrigin: 'center center',
        }}
      >
        <ThreeEuropeMap frame={frame} />
      </div>

      {/* Impact flash overlay — white pulse on war declaration */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: `radial-gradient(circle, rgba(255,200,150,${flashOpacity * 0.7}) 0%, rgba(255,255,255,${flashOpacity}) 40%, rgba(255,255,255,0) 80%)`,
          pointerEvents: 'none',
          zIndex: 11,
        }}
      />

      {/* Film grain overlay — barely perceptible, deterministic */}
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

      {/* Warm analog vignette burn — faint sepia edges */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'radial-gradient(circle, transparent 50%, rgba(120, 90, 50, 0.04) 100%)',
          pointerEvents: 'none',
          zIndex: 13,
        }}
      />

      {/* Modern Overlay HUD: Week & Date — staggered entry */}
      <div
        style={{
          position: 'absolute',
          top: 110,
          left: 60,
          zIndex: 30,
          fontFamily: '"Outfit", sans-serif',
        }}
      >
        <div
          style={{
            fontSize: '14px',
            fontWeight: 900,
            letterSpacing: '5px',
            color: '#e65100',
            marginBottom: '4px',
            opacity: weekLabelOpacity,
            transform: `translateY(${weekSlide + exitSlide}px)`,
          }}
        >
          {activeEvent.week}
        </div>
        <div
          style={{
            fontSize: '24px',
            fontWeight: 300,
            letterSpacing: '1px',
            color: '#fff',
            fontFamily: '"Playfair Display", serif',
            fontStyle: 'italic',
            opacity: titleOpacity * 0.85,
            transform: `translateY(${weekSlide + exitSlide}px)`,
          }}
        >
          {activeEvent.date}
        </div>
      </div>

      {/* Premium Glassmorphic Text Box at Bottom Center — staggered entry */}
      <div
        style={{
          position: 'absolute',
          bottom: '60px',
          left: '30%',
          right: '30%',
          background: 'rgba(10, 13, 20, 0.85)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.7)',
          borderRadius: '12px',
          padding: '12px 20px',
          color: '#fff',
          zIndex: 30,
          textAlign: 'center',
          fontFamily: '"Outfit", sans-serif',
          opacity: subtitleOpacity,
          transform: `translateY(${subtitleSlide + exitSlide}px)`,
        }}
      >
        {/* Title */}
        <h2
          style={{
            margin: '0 0 8px 0',
            fontSize: '24px',
            fontWeight: 700,
            letterSpacing: '2px',
            color: '#fff',
            textShadow: '0 2px 4px rgba(0,0,0,0.5)',
            opacity: titleOpacity,
            transform: `translateY(${titleSlide * 0.3}px)`,
          }}
        >
          {activeEvent.title}
        </h2>

        {/* Divider */}
        <div
          style={{
            width: '80px',
            height: '2px',
            background: 'linear-gradient(90deg, transparent, #e65100, transparent)',
            margin: '12px auto',
            opacity: subtitleOpacity,
          }}
        />

        {/* Subtitle / Description — stagger delayed */}
        <p
          style={{
            margin: 0,
            fontSize: '15px',
            fontWeight: 300,
            lineHeight: '1.6',
            color: 'rgba(255, 255, 255, 0.8)',
            letterSpacing: '0.5px',
            opacity: subtitleOpacity,
            transform: `translateY(${subtitleSlide * 0.2}px)`,
          }}
        >
          {activeEvent.week === 'WEEK 3' ? (
            <>
              France is allied with Russia — so{' '}
              <span
                style={{
                  color: frame >= 310 ? '#ff3d00' : 'inherit',
                  fontWeight: frame >= 310 ? 700 : 'inherit',
                  textShadow: frame >= 310 ? '0 0 12px rgba(255, 61, 0, 0.8)' : 'none',
                  transition: 'all 0.3s ease',
                  background: frame >= 310 ? 'rgba(255, 61, 0, 0.15)' : 'transparent',
                  padding: '2px 4px',
                  borderRadius: '4px',
                }}
              >
                Germany declares war on France too
              </span>
              , launching a two-front assault.
            </>
          ) : (
            activeEvent.subtitle
          )}
        </p>
      </div>

      {/* Cinematic Linear Timeline Progress Bar at bottom */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          width: '100%',
          height: '3px',
          background: 'rgba(255, 255, 255, 0.05)',
          zIndex: 45,
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${(frame / 600) * 100}%`,
            background: 'linear-gradient(90deg, #c62828, #e65100)',
            boxShadow: '0 0 8px rgba(230, 81, 0, 0.7)',
          }}
        />
      </div>
    </div>
  );
};
