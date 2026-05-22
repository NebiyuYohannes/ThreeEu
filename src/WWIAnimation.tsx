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

export const WWIAnimation: React.FC = () => {
  const frame = useCurrentFrame();

  const weekIndex = Math.min(4, Math.floor(frame / 120));
  const activeEvent = declarations[weekIndex];
  const relativeFrame = frame % 120;

  // Text transition animations (fade in / out and slide up)
  const opacity = interpolate(
    relativeFrame,
    [0, 20, 100, 119],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  const translateY = interpolate(
    relativeFrame,
    [0, 20, 100, 119],
    [20, 0, 0, -10],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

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

      {/* Persistent 3D Three.js Map Scene */}
      <ThreeEuropeMap frame={frame} />

      {/* Modern Overlay HUD: Week & Date */}
      <div
        style={{
          position: 'absolute',
          top: 110,
          left: 60,
          zIndex: 30,
          fontFamily: '"Outfit", sans-serif',
          opacity,
          transform: `translateY(${translateY * 0.5}px)`,
        }}
      >
        <div
          style={{
            fontSize: '14px',
            fontWeight: 900,
            letterSpacing: '5px',
            color: '#e65100', // glowing amber highlight
            marginBottom: '4px',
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
            opacity: 0.85,
          }}
        >
          {activeEvent.date}
        </div>
      </div>

      {/* Premium Glassmorphic Text Box at Bottom Center */}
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
          opacity,
          transform: `translateY(${translateY}px)`,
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
          }}
        />

        {/* Subtitle / Description */}
        <p
          style={{
            margin: 0,
            fontSize: '15px',
            fontWeight: 300,
            lineHeight: '1.6',
            color: 'rgba(255, 255, 255, 0.8)',
            letterSpacing: '0.5px',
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
