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
const createUVGenerator = (minX: number, maxX: number, minY: number, maxY: number, countryName?: string) => {
  const boxWidth = maxX - minX || 1;
  const boxHeight = maxY - minY || 1;
  
  let targetWidth = boxWidth;
  let targetHeight = boxHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (countryName === 'Taiwan') {
    // Force 1.5 aspect ratio (3:2) for Taiwan flag to prevent stretching
    if (boxWidth / boxHeight > 1.5) {
      targetHeight = boxWidth / 1.5;
    } else {
      targetWidth = boxHeight * 1.5;
    }

    // Align the top-left of the flag to the top-left of the bounding box
    // This ensures the sun emblem is fully visible in the upper part
    offsetX = 0;
    offsetY = boxHeight - targetHeight;
  }

  return {
    generateTopUV(geometry: any, vertices: number[], indexA: number, indexB: number, indexC: number) {
      const ax = vertices[indexA * 3];
      const ay = vertices[indexA * 3 + 1];
      const bx = vertices[indexB * 3];
      const by = vertices[indexB * 3 + 1];
      const cx = vertices[indexC * 3];
      const cy = vertices[indexC * 3 + 1];
      return [
        new THREE.Vector2((ax - minX - offsetX) / targetWidth, (ay - minY - offsetY) / targetHeight),
        new THREE.Vector2((bx - minX - offsetX) / targetWidth, (by - minY - offsetY) / targetHeight),
        new THREE.Vector2((cx - minX - offsetX) / targetWidth, (cy - minY - offsetY) / targetHeight),
      ];
    },
    generateSideWallUV() {
      // Keep side walls completely flat UV so the solid side colors don't pick up texture artifacts
      const zero = new THREE.Vector2(0, 0);
      return [zero, zero, zero, zero];
    }
  };
};

interface ThreeAsiaMapProps {
  frame: number;
}

const MapScene: React.FC<ThreeAsiaMapProps> = ({ frame }) => {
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
    return geoMercator().scale(400).center([120, 23]).translate([0, 0]);
  }, []);

  // Set up the Extrude options for a clean blocky 3D layout (bevels off for performance)
  const extrudeSettings = useMemo(() => ({
    depth: 0.2,
    bevelEnabled: false,
  }), []);

  // European and surrounding countries to keep performance high
  const asianCountries = useMemo(() => ['Taiwan', 'China', 'Japan', 'South Korea', 'North Korea', 'Philippines', 'Vietnam'], []);

  

  const flagUrls = useMemo(() => ({
    'China': staticFile('flag_china.png'),
    'Taiwan': staticFile('flag_taiwan.png'),
  }), []);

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
      .filter((feature: any) => asianCountries.includes(feature.properties?.name))
      .map((feature: any) => {
        const shapes: THREE.Shape[] = [];

        const actualName = feature.properties?.name || '';
        const flagTexture = flagTextures[actualName] || null;
        // Only render polygon rings that touch the European theater.
        // Check if at least one point in the polygon is within the European window: longitude [-35, 65], latitude [25, 85]
        const isInAsianTheater = (polygon: any[]) => {
          return polygon.some((coord: any) => coord[0] > 90 && coord[0] < 150 && coord[1] > 0 && coord[1] < 55);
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
          if (isInAsianTheater(feature.geometry.coordinates[0])) {
            shapes.push(createShapeWithHoles(feature.geometry.coordinates));
          }
        } else if (feature.geometry?.type === 'MultiPolygon') {
          // Geometry is an array of Polygons
          feature.geometry.coordinates.forEach((polygonCoords: any[][]) => {
            if (isInAsianTheater(polygonCoords[0])) {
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
          UVGenerator: createUVGenerator(minX, maxX, minY, maxY, actualName),
        };

        return {
          name: feature.properties?.name || '',
          shapes,
          extrudeGeometry: new THREE.ExtrudeGeometry(shapes, countryExtrudeSettings),
          edgesGeometry: new THREE.EdgesGeometry(shapeGeo),
          flagTexture,
        };
      });
  }, [geoJson, projection, extrudeSettings, asianCountries, flagTextures]);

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

    

    

    return calculated;
  }, [countries, projection]);

  // WWI Historic Entities Definition & Matching
  
  const getCountryState = (name: string, frame: number) => {
    if (name === 'Taiwan') {
       const active = frame >= 120;
       const progress = active ? Math.min(1, (frame - 120) / 60) : 0;
       return { active, progress, type: 'Taiwan', startFrame: 120 };
    } else if (name === 'China') {
       return { active: true, progress: 1, type: 'China', startFrame: 0 };
    }
    return { active: false, progress: 0, type: 'Neutral', startFrame: 0 };
  };



  // Automated cinematic camera pathways — event-driven keyframes synced to the narrative
  
  const cameraTarget = useMemo(() => {
    if (!centroids['Taiwan'] || !centroids['China']) return new THREE.Vector3(0, 0, 0);
    const cTW = new THREE.Vector3(...centroids['Taiwan']);
    const cCN = new THREE.Vector3(...centroids['China']);
    
    const progress = Math.min(1, frame / 240);
    const ease = progress * progress * (3 - 2 * progress);
    
    // Start camera over average of China, Taiwan, Japan to show surrounding countries
    const startTarget = new THREE.Vector3().addVectors(cCN, cTW).multiplyScalar(0.5);
    startTarget.y += 10; // offset slightly north
    
    return new THREE.Vector3().lerpVectors(startTarget, cTW, ease);
  }, [centroids, frame]);

  const cameraPosition = useMemo(() => {
    if (!centroids['Taiwan'] || !centroids['China']) return new THREE.Vector3(0, -12, 220);
    const cTW = new THREE.Vector3(...centroids['Taiwan']);
    const cCN = new THREE.Vector3(...centroids['China']);
    
    const progress = Math.min(1, frame / 240);
    const ease = progress * progress * (3 - 2 * progress);
    
    // Start with a much top view
    const currentZoom = THREE.MathUtils.lerp(700, 50, ease);
    const tiltY = THREE.MathUtils.lerp(0, -12, ease);
    
    const startTarget = new THREE.Vector3().addVectors(cCN, cTW).multiplyScalar(0.5);
    startTarget.y += 10;
    
    const target = new THREE.Vector3().lerpVectors(startTarget, cTW, ease);
    
    return new THREE.Vector3(
      target.x,
      target.y + tiltY,
      currentZoom
    );
  }, [centroids, frame]);


  // Directly copy the mathematically exact deterministic camera position and lookAt target per frame
  useFrame(({ camera }) => {
    camera.position.copy(cameraPosition);
    lookAtRef.current.copy(cameraTarget);
    camera.lookAt(lookAtRef.current);
  });

  // Highlight color calculations - signature flag-inspired colors
  
  const getCountryColor = (name: string, progress: number, type: string) => {
    if (type === 'Taiwan') {
      const baseColor = new THREE.Color('#1e2530');
      const targetColor = new THREE.Color('#00e5ff'); // Cyan
      return '#' + baseColor.clone().lerp(targetColor, progress).getHexString();
    } else if (type === 'China') {
      return '#1a1012'; // Dark red/gray tones
    }
    return '#1e2530';
  };



  // Connect animated paths / war declarations
  const arrows = [];

  // Country and Capital labels displaying exactly as WWI arrows land
  
  const labels = useMemo(() => {
    const cTW = centroids['Taiwan'];
    const cCN = centroids['China'];
    
    // Use CSS transform scale instead of dynamic fontSize to prevent severe layout thrashing (stuttering)
    const zoomProgress = Math.min(1, frame / 240);
    const cssScale = THREE.MathUtils.lerp(1, 0.4, zoomProgress);
    const entryProgress = Math.min(1, Math.max(0, (frame - 120) / 30));

    return (
      <group>
        {/* Taiwan Label */}
        {cTW && frame >= 120 && (
          <group position={[cTW[0], cTW[1], cTW[2] + 0.5]}>
            <mesh>
              <sphereGeometry args={[0.2, 8, 8]} />
              <meshBasicMaterial color="#fff" />
            </mesh>
            <mesh scale={[1.8, 1.8, 1.8]}>
              <sphereGeometry args={[0.2, 8, 8]} />
              <meshBasicMaterial color="#00e5ff" transparent opacity={0.6 * entryProgress} />
            </mesh>
            
            {/* The Original Glassmorphic Container */}
            <Html distanceFactor={28}>
              <div
                style={{
                  background: 'rgba(10, 13, 20, 0.92)',
                  border: '2px solid rgba(0, 229, 255, 0.4)',
                  boxShadow: '0 0 24px rgba(0, 229, 255, 0.4)',
                  borderRadius: '24px',
                  padding: '16px 32px',
                  color: '#00e5ff',
                  fontFamily: '"Outfit", "Inter", sans-serif',
                  pointerEvents: 'none',
                  whiteSpace: 'nowrap',
                  transform: `translate(-50%, -240%) scale(${entryProgress * cssScale})`,
                  opacity: entryProgress,
                  fontWeight: 900,
                  letterSpacing: '2px',
                  fontSize: `100px`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  willChange: 'transform, opacity',
                }}
              >
                <div>TAIWAN</div>
              </div>
            </Html>

            {/* The 23 MILLION PEOPLE along the longest side */}
            <Html distanceFactor={28}>
              <div
                style={{
                  color: 'rgba(255, 255, 255, 0.95)',
                  fontFamily: '"Outfit", "Inter", sans-serif',
                  pointerEvents: 'none',
                  whiteSpace: 'nowrap',
                  transform: `translate(-50%, 0%) rotate(-65deg) scale(${entryProgress * cssScale})`,
                  opacity: entryProgress,
                  fontWeight: 900,
                  letterSpacing: '8px',
                  fontSize: `145px`,
                  textShadow: '0 4px 12px rgba(0,0,0,0.9), 0 2px 16px rgba(0,229,255,0.6)',
                  willChange: 'transform, opacity',
                }}
              >
                23 MILLION PEOPLE
              </div>
            </Html>
          </group>
        )}

        {/* China Label */}
        {cCN && (
          <group position={[cCN[0], cCN[1], cCN[2] + 0.5]}>
            <Html distanceFactor={28}>
              <div
                style={{
                  color: 'rgba(255, 255, 255, 0.5)',
                  fontFamily: '"Outfit", "Inter", sans-serif',
                  fontWeight: 900,
                  letterSpacing: '32px',
                  fontSize: `800px`,
                  pointerEvents: 'none',
                  whiteSpace: 'nowrap',
                  transform: `translate(-50%, -50%) scale(${cssScale})`,
                  textShadow: '0 8px 32px rgba(0,0,0,0.9)',
                  willChange: 'transform',
                }}
              >
                CHINA
              </div>
            </Html>
          </group>
        )}

        {/* Neighboring Country Labels */}
        {['Japan', 'South Korea', 'North Korea', 'Philippines', 'Vietnam'].map(country => {
          const c = centroids[country];
          if (!c) return null;
          
          let tilt = `translate(-50%, -50%) scale(${cssScale})`;
          if (country === 'South Korea' || country === 'North Korea') {
             tilt = `translate(-50%, -50%) rotate(-15deg) scale(${cssScale})`;
          } else if (country === 'Japan') {
             tilt = `translate(-50%, -50%) rotate(-30deg) scale(${cssScale})`;
          }

          return (
            <group key={country} position={[c[0], c[1], c[2] + 0.5]}>
              <Html distanceFactor={28}>
                <div
                  style={{
                    color: 'rgba(255, 255, 255, 0.65)',
                    fontFamily: '"Outfit", "Inter", sans-serif',
                    fontWeight: 900,
                    letterSpacing: '16px',
                    fontSize: `450px`,
                    pointerEvents: 'none',
                    whiteSpace: 'nowrap',
                    transform: tilt,
                    textShadow: '0 4px 16px rgba(0,0,0,0.9)',
                    textTransform: 'uppercase',
                    willChange: 'transform',
                  }}
                >
                  {country}
                </div>
              </Html>
            </group>
          );
        })}
      </group>
    );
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
          const { progress, type, startFrame } = getCountryState(countryData.name, frame);
          const color = getCountryColor(countryData.name, progress, type);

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
          
          let borderOpacity = 0.8;
          let borderColor = 'rgba(255, 255, 255, 0.8)';

          if (type === 'Taiwan') {
             const pulseT = frame / 30;
             const pulse = 0.5 + 0.5 * Math.sin(pulseT * Math.PI * 2);
             borderOpacity = pulse;
             borderColor = '#00e5ff';
          } else if (type === 'China') {
             borderOpacity = 0.6;
             borderColor = 'rgba(255, 255, 255, 0.6)';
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

export const ThreeAsiaMap: React.FC<ThreeAsiaMapProps> = ({ frame }) => {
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
