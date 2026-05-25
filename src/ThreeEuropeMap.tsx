import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { ThreeCanvas } from '@remotion/three';
import * as topojson from 'topojson-client';
// @ts-ignore
import worldData from 'world-atlas/countries-50m.json';
import { geoMercator } from 'd3-geo';
import { Arrow } from './Arrow';
import { staticFile } from 'remotion';
import { EffectComposer, Bloom, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';

// Custom planar UV mapping generator to stretch flag textures perfectly across custom country borders
const createUVGenerator = (minX: number, maxX: number, minY: number, maxY: number) => {
  const width = maxX - minX || 1;
  const height = maxY - minY || 1;
  return {
    generateTopUV(geometry: any, vertices: number[], indexA: number, indexB: number, indexC: number) {
      const ax = vertices[indexA * 3];
      const ay = vertices[indexA * 3 + 1];
      const bx = vertices[indexB * 3];
      const by = vertices[indexB * 3 + 1];
      const cx = vertices[indexC * 3];
      const cy = vertices[indexC * 3 + 1];
      return [
        new THREE.Vector2((ax - minX) / width, (ay - minY) / height),
        new THREE.Vector2((bx - minX) / width, (by - minY) / height),
        new THREE.Vector2((cx - minX) / width, (cy - minY) / height),
      ];
    },
    generateSideWallUV() {
      // Keep side walls completely flat UV so the solid side colors don't pick up texture artifacts
      const zero = new THREE.Vector2(0, 0);
      return [zero, zero, zero, zero];
    }
  };
};

interface ThreeEuropeMapProps {
  frame: number;
}

const MapScene: React.FC<ThreeEuropeMapProps> = ({ frame }) => {
  const groupRef = useRef<THREE.Group>(null);
  const lookAtRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));

  // Load high-res NASA Earth texture for the base satellite layer
  const earthTexture = useMemo(() => {
    const tex = new THREE.TextureLoader().load(staticFile('earth.jpg'));
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  // Convert TopoJSON to GeoJSON
  const geoJson = useMemo(() => {
    return topojson.feature(worldData as any, worldData.objects.countries as any);
  }, []);

  const projection = useMemo(() => {
    // Center around Europe
    return geoMercator().scale(180).center([15, 55]).translate([0, 0]);
  }, []);

  // Set up the Extrude options for a clean blocky 3D layout (bevels off for performance)
  const extrudeSettings = useMemo(() => ({
    depth: 0.2,
    bevelEnabled: false,
  }), []);

  // European and surrounding countries to keep performance high
  const europeanCountries = useMemo(() => [
    'Albania', 'Andorra', 'Austria', 'Belarus', 'Belgium', 'Bosnia and Herz.', 'Bulgaria',
    'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France',
    'Germany', 'Greece', 'Hungary', 'Iceland', 'Ireland', 'Italy', 'Kosovo', 'Latvia',
    'Liechtenstein', 'Lithuania', 'Luxembourg', 'Malta', 'Moldova', 'Monaco', 'Montenegro',
    'Netherlands', 'North Macedonia', 'Norway', 'Poland', 'Portugal', 'Romania', 'Russia',
    'San Marino', 'Serbia', 'Slovakia', 'Slovenia', 'Spain', 'Sweden', 'Switzerland',
    'Ukraine', 'United Kingdom', 'Vatican', 'Turkey', 'Syria', 'Iraq', 'Iran', 'Morocco',
    'Algeria', 'Tunisia', 'Libya', 'Egypt', 'Georgia', 'Armenia', 'Azerbaijan', 'Israel',
    'Lebanon', 'Jordan', 'Saudi Arabia'
  ], []);

  // Local WWI Flag Textures served CORS-free from public folder
  const flagUrls = useMemo(() => ({
    'Austria-Hungary': staticFile('flag_ah.png'),
    'Serbia': staticFile('flag_serbia.png'),
    'Russia': staticFile('flag_russia.png'),
    'Germany': staticFile('flag_germany.png'),
    'France': staticFile('flag_france.png'),
    'Belgium': staticFile('flag_belgium.png'),
    'United Kingdom': staticFile('flag_uk.png'),
  }), []);

  // Pre-load and cache the flag textures so there are no stuttering or lag frames
  const flagTextures = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const textures: { [key: string]: THREE.Texture } = {};
    Object.entries(flagUrls).forEach(([name, url]) => {
      const tex = loader.load(url);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      textures[name] = tex;
    });
    return textures;
  }, [flagUrls]);

  // Process features into Three.js shapes and precompute geometries
  const countries = useMemo(() => {
    return (geoJson as any).features
      .filter((feature: any) => europeanCountries.includes(feature.properties?.name))
      .map((feature: any) => {
        const shapes: THREE.Shape[] = [];

        // Match historic groupings
        const isAH = [
          'Austria', 'Hungary', 'Czechia', 'Slovakia', 'Croatia', 'Slovenia', 'Bosnia and Herz.'
        ].includes(feature.properties?.name || '');
        const actualName = isAH ? 'Austria-Hungary' : (feature.properties?.name || '');
        const flagTexture = flagTextures[actualName] || null;
        // Only render polygon rings that touch the European theater.
        // Check if at least one point in the polygon is within the European window: longitude [-35, 65], latitude [25, 85]
        const isInEuropeanTheater = (polygon: any[]) => {
          return polygon.some((coord: any) => coord[0] > -35 && coord[0] < 65 && coord[1] > 25 && coord[1] < 85);
        };

        // Unwrap longitude to prevent jumps, and correctly subtract internal holes (like San Marino inside Italy)
        const createShapeWithHoles = (polygonCoords: any[][]) => {
          const shape = new THREE.Shape();
          const exteriorRing = polygonCoords[0];

          const addPointsToPath = (ring: any[], path: THREE.Shape | THREE.Path) => {
            let lastLon: number | null = null;
            ring.forEach((coord: any, i: number) => {
              let lon = coord[0];
              const lat = coord[1];

              if (lastLon !== null) {
                if (lon - lastLon > 180) lon -= 360;
                else if (lon - lastLon < -180) lon += 360;
              }
              lastLon = lon;

              const clampedLon = Math.max(-179.9, Math.min(lon, 179.9));
              const projected = projection([clampedLon, lat]);
              if (projected) {
                const [x, y] = projected;
                if (i === 0) path.moveTo(x, -y);
                else path.lineTo(x, -y);
              }
            });
          };

          // 1. Draw exterior country boundary
          addPointsToPath(exteriorRing, shape);

          // 2. Subtract any internal lakes/enclave holes
          for (let i = 1; i < polygonCoords.length; i++) {
            const holePath = new THREE.Path();
            addPointsToPath(polygonCoords[i], holePath);
            shape.holes.push(holePath);
          }

          return shape;
        };

        if (feature.geometry?.type === 'Polygon') {
          // Geometry is a single Polygon (array of rings)
          if (isInEuropeanTheater(feature.geometry.coordinates[0])) {
            shapes.push(createShapeWithHoles(feature.geometry.coordinates));
          }
        } else if (feature.geometry?.type === 'MultiPolygon') {
          // Geometry is an array of Polygons
          feature.geometry.coordinates.forEach((polygonCoords: any[][]) => {
            if (isInEuropeanTheater(polygonCoords[0])) {
              shapes.push(createShapeWithHoles(polygonCoords));
            }
          });
        }

        // Calculate shape bounds for custom planar UV mapping
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        shapes.forEach(shape => {
          const start = (shape as any).curves[0]?.v1;
          if (start) {
            minX = Math.min(minX, start.x);
            maxX = Math.max(maxX, start.x);
            minY = Math.min(minY, start.y);
            maxY = Math.max(maxY, start.y);
          }
          shape.curves.forEach((curve: any) => {
            minX = Math.min(minX, curve.v1.x, curve.v2.x);
            maxX = Math.max(maxX, curve.v1.x, curve.v2.x);
            minY = Math.min(minY, curve.v1.y, curve.v2.y);
            maxY = Math.max(maxY, curve.v1.y, curve.v2.y);
          });
        });

        const shapeGeo = new THREE.ShapeGeometry(shapes);

        const countryExtrudeSettings = {
          ...extrudeSettings,
          UVGenerator: createUVGenerator(minX, maxX, minY, maxY),
        };

        return {
          name: feature.properties?.name || '',
          shapes,
          extrudeGeometry: new THREE.ExtrudeGeometry(shapes, countryExtrudeSettings),
          edgesGeometry: new THREE.EdgesGeometry(shapeGeo),
          flagTexture,
        };
      });
  }, [geoJson, projection, extrudeSettings, flagTextures, europeanCountries]);

  // Calculate the 3D cinematic camera tilt intensity
  const current3D = useMemo(() => {
    let val = 0;
    if (frame > 320 && frame <= 450) {
      const p = (frame - 320) / 130; // Ramp up over 130 frames (~4.3 seconds)
      val = p * p * (3 - 2 * p); // smoothstep
    } else if (frame > 450 && frame <= 562) {
      val = 1; // Hold full 3D tilt
    } else if (frame > 562) {
      const p = Math.min(1, (frame - 562) / 38); // Ramp down over the last 38 frames
      const smoothP = p * p * (3 - 2 * p);
      val = 1 - smoothP; // Reverse smoothstep back to 0
    }
    return val;
  }, [frame]);

  // Calculate country centroids dynamically to place markers, labels, and connect arrows
  const centroids = useMemo(() => {
    const calculated: { [key: string]: [number, number, number] } = {};
    countries.forEach((country: any) => {
      let sumX = 0;
      let sumY = 0;
      let count = 0;

      country.shapes.forEach((shape: any) => {
        shape.curves.forEach((curve: any) => {
          sumX += curve.v1.x;
          sumY += curve.v1.y;
          count++;
        });
      });

      if (count > 0) {
        calculated[country.name] = [sumX / count, sumY / count, 0.5];
      } else {
        calculated[country.name] = [0, 0, 0.5];
      }
    });

    // Special grouping/averages for Austria-Hungary WWI entity
    if (calculated['Austria'] && calculated['Hungary']) {
      calculated['Austria-Hungary'] = [
        (calculated['Austria'][0] + calculated['Hungary'][0]) / 2,
        (calculated['Austria'][1] + calculated['Hungary'][1]) / 2,
        0.5,
      ];
    }

    // OVERRIDE: Hardcode centroids for major empires to their European theater centers.
    // This prevents arrows from flying across the entire globe to Siberia or Pacific territories!
    const overrides: Record<string, [number, number]> = {
      'Russia': [60.3, 59.9], // St. Petersburg (capital of Russian Empire, inside modern Russian borders)
      'France': [2.3, 46.2],  // Central France
      'United Kingdom': [-2.0, 53.0], // Central Britain
      'Germany': [10.4, 51.1], // Central Germany
      'Belgium': [4.4, 50.5], // Belgium
    };

    Object.entries(overrides).forEach(([name, coords]) => {
      const p = projection(coords as [number, number]);
      if (p) {
        calculated[name] = [p[0], -p[1], 0.5];
      }
    });

    return calculated;
  }, [countries, projection]);

  // WWI Historic Entities Definition & Matching
  const getCountryState = (name: string, frame: number) => {
    // Check if the country is part of Austria-Hungary grouping
    const isAH = [
      'Austria',
      'Hungary',
      'Czechia',
      'Slovakia',
      'Croatia',
      'Slovenia',
      'Bosnia and Herz.',
    ].includes(name);

    const actualName = isAH ? 'Austria-Hungary' : name;

    // Timeline state checks — follows the exact WWI escalation narrative:
    // 1. Assassination in Sarajevo (frame 0)
    // 2. Austria-Hungary declares war on Serbia (frame 0)
    // 3. Russia mobilizes to defend Serbia (frame 50)
    // 4. Germany declares war on Russia (frame 100)
    // 5. Germany declares war on France (allied with Russia) (frame 150)
    // 6. Germany marches through Belgium, Britain joins (frame 200, 250)
    const activeStates: { [key: string]: { start: number; alliance: 'Central' | 'Entente' | 'Neutral' } } = {
      'Austria-Hungary': { start: 0, alliance: 'Central' },
      'Serbia': { start: 0, alliance: 'Entente' },
      'Russia': { start: 100, alliance: 'Entente' },
      'Germany': { start: 200, alliance: 'Central' },
      'France': { start: 300, alliance: 'Entente' },
      'Belgium': { start: 400, alliance: 'Neutral' },
      'United Kingdom': { start: 500, alliance: 'Entente' },
    };

    const state = activeStates[actualName];
    if (!state) return { active: false, progress: 0, alliance: 'Neutral' as const, startFrame: 0 };

    const active = frame >= state.start;
    const progress = active ? Math.min(1, (frame - state.start) / 30) : 0;

    return {
      active,
      progress,
      alliance: state.alliance,
      startFrame: state.start,
    };
  };

  // Automated cinematic camera pathways — event-driven keyframes synced to the narrative
  const cameraTarget = useMemo(() => {
    if (
      !centroids['Austria-Hungary'] ||
      !centroids['Serbia'] ||
      !centroids['Russia'] ||
      !centroids['Germany'] ||
      !centroids['France'] ||
      !centroids['Belgium'] ||
      !centroids['United Kingdom']
    ) {
      return new THREE.Vector3(0, 0, 0);
    }

    const cAH = new THREE.Vector3(...centroids['Austria-Hungary']);
    const cSB = new THREE.Vector3(...centroids['Serbia']);
    const cRU = new THREE.Vector3(...centroids['Russia']);
    const cDE = new THREE.Vector3(...centroids['Germany']);
    const cFR = new THREE.Vector3(...centroids['France']);
    const cBE = new THREE.Vector3(...centroids['Belgium']);
    const cGB = new THREE.Vector3(...centroids['United Kingdom']);

    // Each keyframe: [triggerFrame, target position, zoom distance]
    // Camera arrives at each target exactly when that event fires!
    const keyframes: { frame: number; target: THREE.Vector3; zoom: number }[] = [
      { frame: 0, target: new THREE.Vector3().addVectors(cAH, cSB).multiplyScalar(0.5), zoom: 220 },  // A-H & Serbia
      { frame: 100, target: cSB.clone().lerp(cAH, 0.3), zoom: 220 },                                    // Serbia invaded
      { frame: 200, target: cRU, zoom: 450 },                                                             // Russia mobilizes (wide zoom!)
      { frame: 300, target: cDE, zoom: 280 },                                                             // Germany declares war on Russia
      { frame: 400, target: new THREE.Vector3().addVectors(cDE, cFR).multiplyScalar(0.5), zoom: 250 },   // Germany declares war on France
      { frame: 500, target: cBE, zoom: 220 },                                                             // Germany invades Belgium
      { frame: 600, target: new THREE.Vector3().addVectors(cGB, cBE).multiplyScalar(0.5), zoom: 260 },   // Britain joins
    ];

    // Find which two keyframes we're between
    let fromIdx = 0;
    for (let i = keyframes.length - 1; i >= 0; i--) {
      if (frame >= keyframes[i].frame) {
        fromIdx = i;
        break;
      }
    }
    const toIdx = Math.min(fromIdx + 1, keyframes.length - 1);

    const fromKf = keyframes[fromIdx];
    const toKf = keyframes[toIdx];
    const segDuration = toKf.frame - fromKf.frame || 1;
    const segProgress = Math.min(1, Math.max(0, (frame - fromKf.frame) / segDuration));

    // Smoothstep easing for buttery smooth transitions between each event
    const ease = segProgress * segProgress * (3 - 2 * segProgress);

    return new THREE.Vector3().lerpVectors(fromKf.target, toKf.target, ease);
  }, [centroids, frame]);

  const cameraPosition = useMemo(() => {
    if (
      !centroids['Austria-Hungary'] ||
      !centroids['Serbia'] ||
      !centroids['Russia'] ||
      !centroids['Germany'] ||
      !centroids['France'] ||
      !centroids['Belgium'] ||
      !centroids['United Kingdom']
    ) {
      return new THREE.Vector3(0, -12, 220);
    }

    const cAH = new THREE.Vector3(...centroids['Austria-Hungary']);
    const cSB = new THREE.Vector3(...centroids['Serbia']);
    const cRU = new THREE.Vector3(...centroids['Russia']);
    const cDE = new THREE.Vector3(...centroids['Germany']);
    const cFR = new THREE.Vector3(...centroids['France']);
    const cBE = new THREE.Vector3(...centroids['Belgium']);
    const cGB = new THREE.Vector3(...centroids['United Kingdom']);

    // Same keyframes as above, matched 1:1
    const keyframes: { frame: number; target: THREE.Vector3; zoom: number; tiltY: number }[] = [
      { frame: 0, target: new THREE.Vector3().addVectors(cAH, cSB).multiplyScalar(0.5), zoom: 220, tiltY: -5 },
      { frame: 100, target: cSB.clone().lerp(cAH, 0.3), zoom: 220, tiltY: -5 },
      { frame: 200, target: cRU, zoom: 450, tiltY: -8 },
      { frame: 300, target: cDE, zoom: 280, tiltY: -6 },
      { frame: 400, target: new THREE.Vector3().addVectors(cDE, cFR).multiplyScalar(0.5), zoom: 250, tiltY: -5 },
      { frame: 500, target: cBE, zoom: 220, tiltY: -6 },
      { frame: 600, target: new THREE.Vector3().addVectors(cGB, cBE).multiplyScalar(0.5), zoom: 260, tiltY: -8 },
    ];

    let fromIdx = 0;
    for (let i = keyframes.length - 1; i >= 0; i--) {
      if (frame >= keyframes[i].frame) {
        fromIdx = i;
        break;
      }
    }
    const toIdx = Math.min(fromIdx + 1, keyframes.length - 1);

    const fromKf = keyframes[fromIdx];
    const toKf = keyframes[toIdx];
    const segDuration = toKf.frame - fromKf.frame || 1;
    const segProgress = Math.min(1, Math.max(0, (frame - fromKf.frame) / segDuration));
    const ease = segProgress * segProgress * (3 - 2 * segProgress);

    const currentZoom = THREE.MathUtils.lerp(fromKf.zoom, toKf.zoom, ease);
    const currentTiltY = THREE.MathUtils.lerp(fromKf.tiltY, toKf.tiltY, ease);
    const target = new THREE.Vector3().lerpVectors(fromKf.target, toKf.target, ease);

    // Blend between standard top-down (0) and extreme 3D (1)
    const yOffset = THREE.MathUtils.lerp(12, currentZoom * 0.35, current3D);
    const zOffset = THREE.MathUtils.lerp(currentZoom, currentZoom * 0.25, current3D);
    const tiltMultiplier = THREE.MathUtils.lerp(1, 2, current3D);

    return new THREE.Vector3(
      target.x + currentTiltY * tiltMultiplier,
      target.y - yOffset,
      zOffset
    );
  }, [centroids, frame]);

  // Directly copy the mathematically exact deterministic camera position and lookAt target per frame
  useFrame(({ camera }) => {
    camera.position.copy(cameraPosition);
    lookAtRef.current.copy(cameraTarget);
    camera.lookAt(lookAtRef.current);
  });

  // Highlight color calculations - signature flag-inspired colors
  const getCountryColor = (name: string, progress: number, alliance: 'Central' | 'Entente' | 'Neutral') => {
    if (progress <= 0) return '#1e2530'; // Sleek dark slate gray for inactive/neutral nations

    // Match historic groupings
    const isAH = [
      'Austria', 'Hungary', 'Czechia', 'Slovakia', 'Croatia', 'Slovenia', 'Bosnia and Herz.'
    ].includes(name);

    const actualName = isAH ? 'Austria-Hungary' : name;

    const flagColors: { [key: string]: string } = {
      'Austria-Hungary': '#b89612',  // Austrian Imperial Habsburg Gold
      'Serbia': '#c62828',           // Serbian Red
      'Russia': '#1c5236',           // Russian Imperial Green
      'Germany': '#212529',          // Prussian Black/Steel Gray
      'France': '#1565c0',           // Royal French Blue
      'Belgium': '#e0a910',          // Belgian Yellow Gold
      'United Kingdom': '#0a2e5c',   // Union Jack Navy Blue
    };

    const targetColorHex = flagColors[actualName] || '#1e2530';
    const targetColor = new THREE.Color(targetColorHex);
    const baseColor = new THREE.Color('#1e2530');

    return '#' + baseColor.clone().lerp(targetColor, progress).getHexString();
  };

  // Connect animated paths / war declarations
  const arrows = useMemo(() => {
    if (
      !centroids['Austria-Hungary'] ||
      !centroids['Serbia'] ||
      !centroids['Russia'] ||
      !centroids['Germany'] ||
      !centroids['France'] ||
      !centroids['Belgium'] ||
      !centroids['United Kingdom']
    ) {
      return [];
    }

    // Arrows follow the exact WWI narrative escalation:
    const pathData = [
      {
        // 1. Austria-Hungary declares war on Serbia
        from: centroids['Austria-Hungary'],
        to: centroids['Serbia'],
        startFrame: 20,
        duration: 70,
        color: '#ff9100', // Central power amber arrow
      },
      {
        // 2. Russia mobilizes to defend Serbia
        from: centroids['Russia'],
        to: centroids['Serbia'],
        startFrame: 110,
        duration: 70,
        color: '#ff1744', // Entente crimson arrow
      },
      {
        // 3. Germany declares war on Russia
        from: centroids['Germany'],
        to: centroids['Russia'],
        startFrame: 210,
        duration: 70,
        color: '#ff9100',
      },
      {
        // 4. Germany declares war on France (allied with Russia)
        from: centroids['Germany'],
        to: centroids['France'],
        startFrame: 310,
        duration: 70,
        color: '#ff9100',
      },
      {
        // 5. Germany marches through Belgium
        from: centroids['Germany'],
        to: centroids['Belgium'],
        startFrame: 410,
        duration: 70,
        color: '#ff9100',
      },
      {
        // 6. Britain joins to defend Belgium
        from: centroids['United Kingdom'],
        to: centroids['Belgium'],
        startFrame: 510,
        duration: 70,
        color: '#ff1744',
      },
    ];

    return pathData.map((arrow, idx) => {
      const progress = frame >= arrow.startFrame
        ? Math.min(1, (frame - arrow.startFrame) / arrow.duration)
        : 0;

      return (
        <Arrow
          key={idx}
          from={arrow.from}
          to={arrow.to}
          progress={progress}
          color={arrow.color}
          lineWidth={4}
          frame={frame}
        />
      );
    });
  }, [centroids, frame]);

  // Country and Capital labels displaying exactly as WWI arrows land
  const labels = useMemo(() => {
    // Labels appear exactly when arrows land on each country:
    const pins = [
      { name: 'Vienna', country: 'Austria-Hungary', displayName: 'AUSTRIA-HUNGARY', activeFrame: 0, color: '#ff3d00' }, // Red (Aggressor)
      { name: 'Belgrade', country: 'Serbia', displayName: 'SERBIA', activeFrame: 90, color: '#ffea00' }, // Yellow (Defender)
      { name: 'St. Petersburg', country: 'Russia', displayName: 'RUSSIA', activeFrame: 110, color: '#ffea00' }, // Yellow (Defender)
      { name: 'Berlin', country: 'Germany', displayName: 'GERMANY', activeFrame: 210, color: '#ff3d00' }, // Red (Aggressor)
      { name: 'Paris', country: 'France', displayName: 'FRANCE', activeFrame: 310, color: '#ffea00' }, // Yellow (Defender)
      { name: 'Brussels', country: 'Belgium', displayName: 'BELGIUM', activeFrame: 410, color: '#ffea00' }, // Yellow (Defender)
      { name: 'London', country: 'United Kingdom', displayName: 'UNITED KINGDOM', activeFrame: 510, color: '#ffea00' }, // Yellow (Defender)
    ];

    return pins.map((pin, idx) => {
      const parentCentroid = pin.country === 'Austria-Hungary'
        ? centroids['Austria-Hungary']
        : centroids[pin.country === 'United Kingdom' ? 'United Kingdom' : pin.country];

      if (!parentCentroid || frame < pin.activeFrame) return null;

      // Animate entry scale and opacity
      const entryProgress = Math.min(1, (frame - pin.activeFrame) / 30);

      // Scale down font size as we get closer to the ground in 3D
      const dynamicFontSize = THREE.MathUtils.lerp(126, 60, current3D);

      return (
        <group key={idx} position={[parentCentroid[0], parentCentroid[1], parentCentroid[2] + 0.5]}>
          {/* Glowing City Pin Sphere exactly where the line starts */}
          <mesh>
            <sphereGeometry args={[0.2, 8, 8]} />
            <meshBasicMaterial color="#fff" />
          </mesh>
          <mesh scale={[1.8, 1.8, 1.8]}>
            <sphereGeometry args={[0.2, 8, 8]} />
            <meshBasicMaterial color={pin.color} transparent opacity={0.4} />
          </mesh>

          {/* Premium HTML Label overlay */}
          <Html distanceFactor={28}>
            <div
              style={{
                background: 'rgba(10, 13, 20, 0.92)',
                border: '2px solid rgba(255, 255, 255, 0.2)',
                boxShadow: '0 16px 48px rgba(0, 0, 0, 0.7)',
                borderRadius: '24px',
                padding: '20px 40px',
                color: pin.color,
                fontFamily: '"Outfit", "Inter", sans-serif',
                pointerEvents: 'none',
                whiteSpace: 'nowrap',
                transform: `scale(${entryProgress}) translate(-50%, -120%)`,
                opacity: entryProgress,
                fontWeight: 900,
                letterSpacing: '2px',
                fontSize: `${dynamicFontSize}px`,
                transition: 'font-size 0.1s linear',
              }}
            >
              {pin.displayName}
            </div>
          </Html>
        </group>
      );
    });
  }, [centroids, frame]);

  // Create perfectly UV-mapped massive ocean/earth plane aligned to Mercator projection
  const oceanGeometry = useMemo(() => {
    const pTopLeft = projection([-180, 85]);
    const pBottomRight = projection([180, -85]);
    if (!pTopLeft || !pBottomRight) return new THREE.PlaneGeometry();
    const width = (pBottomRight[0] - pTopLeft[0]) * 3; // Make 3x wider
    const height = (pBottomRight[1] - pTopLeft[1]) * 3; // Make 3x taller
    const cx = (pTopLeft[0] + pBottomRight[0]) / 2;
    const cy = -(pTopLeft[1] + pBottomRight[1]) / 2;

    const geo = new THREE.PlaneGeometry(width, height, 64, 64);
    geo.translate(cx, cy, -0.1); // Ocean base layer — lowest Z for clear depth separation

    const pos = geo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = -pos.getY(i);
      const lonLat = projection.invert ? projection.invert([x, y]) : null;
      if (lonLat) {
        uvs[i * 2] = (lonLat[0] + 180) / 360;
        uvs[i * 2 + 1] = (lonLat[1] + 90) / 180;
      }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }, [projection]);

  return (
    <>
      {/* Lighting and Shadows config */}
      <ambientLight intensity={0.25} />

      {/* Dynamic atmospheric lighting from the top-left */}
      <directionalLight
        position={[20, 30, 40]}
        intensity={1.2}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0001}
      />

      {/* Soft warm sunset fill light from the bottom-right */}
      <directionalLight position={[-15, -15, 20]} intensity={0.4} color="#ffe0b2" />

      {/* Geolayers Style: Base satellite earth map underneath */}
      <mesh receiveShadow geometry={oceanGeometry}>
        <meshStandardMaterial
          map={earthTexture}
          roughness={0.8}
          metalness={0.1}
        />
      </mesh>

      {/* Cloud shadow overlays — ultra-slow drifting shadows on the ocean */}
      {useMemo(() => {
        const cloudPlanes = [];
        for (let i = 0; i < 3; i++) {
          const size = 120 + i * 60;
          const driftX = Math.sin(frame * 0.0005 + i * 2.1) * 15;
          const driftY = Math.cos(frame * 0.0003 + i * 1.7) * 10;
          cloudPlanes.push(
            <mesh key={`cloud-${i}`} position={[driftX - 20 + i * 30, driftY - 10 + i * 15, -0.03]}>
              <circleGeometry args={[size, 32]} />
              <meshBasicMaterial
                color="#050810"
                transparent
                opacity={0.06 + i * 0.015}
                depthWrite={false}
              />
            </mesh>
          );
        }
        return cloudPlanes;
      }, [frame])}

      {/* Extruded Country Shapes */}
      <group ref={groupRef}>
        {countries.map((countryData: any, idx: number) => {
          const { progress, alliance, startFrame } = getCountryState(countryData.name, frame);
          const color = getCountryColor(countryData.name, progress, alliance);

          // Cap color fades from neutral dark gray to white (revealing the flag texture at full brightness)
          const baseColor = new THREE.Color('#1e2530');
          const targetCapColor = countryData.flagTexture ? new THREE.Color('#ffffff') : new THREE.Color(color);
          const capColor = '#' + baseColor.clone().lerp(targetCapColor, progress).getHexString();

          const isSelected = progress > 0;
          const countryOpacity = isSelected ? Math.min(1, progress * 1.5) : 0;
          const zElevation = progress * 0.4;

          // --- Pulsing Border Emissive Logic ---
          // 3-phase border animation: flash → pulse → settle
          const framesSinceActive = frame - startFrame;
          let borderOpacity = 0.15; // default dim for inactive
          let borderColor = 'rgba(255, 255, 255, 0.35)';

          if (isSelected) {
            const allianceColor = alliance === 'Entente' ? '#ff3d00' : '#ffea00';
            if (framesSinceActive < 10) {
              // Phase 1: FLASH — bright white burst
              const flashT = framesSinceActive / 10;
              const flashEase = 1 - flashT * flashT; // ease-out-quad
              borderOpacity = THREE.MathUtils.lerp(1.0, 0.7, flashT);
              const white = new THREE.Color('#ffffff');
              const target = new THREE.Color(allianceColor);
              borderColor = '#' + white.clone().lerp(target, 1 - flashEase).getHexString();
            } else if (framesSinceActive < 40) {
              // Phase 2: PULSE — oscillating glow
              const pulseT = (framesSinceActive - 10) / 30;
              const pulse = 0.5 + 0.3 * Math.sin(pulseT * Math.PI * 4);
              borderOpacity = pulse;
              borderColor = allianceColor;
            } else {
              // Phase 3: SETTLE — stable low glow
              borderOpacity = 0.4;
              borderColor = allianceColor;
            }
          }

          return (
            <mesh
              key={idx}
              position={[0, 0, zElevation]}
              geometry={countryData.extrudeGeometry}
              castShadow={isSelected}
              receiveShadow={isSelected}
            >
              {/* Cap Material (Top Surface) - displays country flag */}
              <meshStandardMaterial
                attach="material-0"
                color={capColor}
                map={countryData.flagTexture}
                roughness={0.3}
                metalness={0.1}
                side={THREE.DoubleSide}
                transparent={true}
                opacity={countryOpacity}
                depthWrite={isSelected}
              />

              {/* Side Material (Extrude Walls) */}
              <meshStandardMaterial
                attach="material-1"
                color={color}
                roughness={0.5}
                metalness={0.1}
                transparent={true}
                opacity={countryOpacity}
                depthWrite={isSelected}
              />

              {/* Pulsing country borders with 3-phase emissive animation */}
              <lineSegments position={[0, 0, 0.25]} geometry={countryData.edgesGeometry}>
                <lineBasicMaterial
                  color={borderColor}
                  linewidth={1}
                  transparent={true}
                  opacity={borderOpacity}
                />
              </lineSegments>
            </mesh>
          );
        })}

        {/* 3D Arrow movements */}
        {arrows}

        {/* Custom labels */}
        {labels}
      </group>

      {/* Atmospheric fog planes at map edges — subtle fog of war */}
      {[[-80, 0], [80, 0], [0, -70], [0, 70]].map(([x, y], i) => (
        <mesh
          key={`fog-${i}`}
          position={[
            x + Math.sin(frame * 0.001 + i) * 2,
            y + Math.cos(frame * 0.0008 + i) * 2,
            3.0
          ]}
        >
          <planeGeometry args={[120, 120]} />
          <meshBasicMaterial
            color="#060a14"
            transparent
            opacity={0.08}
            depthWrite={false}
            blending={THREE.NormalBlending}
          />
        </mesh>
      ))}

      {/* Postprocessing — restrained for readability */}
      <EffectComposer>
        <Bloom
          intensity={0.25}
          luminanceThreshold={0.65}
          luminanceSmoothing={0.4}
          mipmapBlur
        />
        <Noise
          premultiply
          blendFunction={BlendFunction.SOFT_LIGHT}
          opacity={0.02}
        />
        <Vignette
          darkness={0.35}
          offset={0.3}
        />
      </EffectComposer>
    </>
  );
};

export const ThreeEuropeMap: React.FC<ThreeEuropeMapProps> = ({ frame }) => {
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <ThreeCanvas
        width={1920}
        height={1080}
        shadows
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        camera={{ position: [0, -12, 35], fov: 40 }}
      >
        <MapScene frame={frame} />
      </ThreeCanvas>
    </div>
  );
};
