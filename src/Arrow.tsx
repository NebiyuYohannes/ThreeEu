import React, { useMemo } from 'react';
import * as THREE from 'three';

export interface ArrowProps {
  from: [number, number, number];
  to: [number, number, number];
  progress: number; // 0 to 1
  color?: string;
  lineWidth?: number;
  frame?: number; // current frame for particle animation
}

// Attempt a fast smoothstep for easing
const smoothstep = (t: number) => t * t * (3 - 2 * t);

// Attempt an ease-out-cubic for energy particles
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export const Arrow: React.FC<ArrowProps> = ({
  from,
  to,
  progress,
  color = '#ffcc00',
  lineWidth = 3,
  frame = 0,
}) => {
  const vFrom = useMemo(() => new THREE.Vector3(...from), [from]);
  const vTo = useMemo(() => new THREE.Vector3(...to), [to]);

  // Build the Bezier curve
  const curve = useMemo(() => {
    const midPoint = new THREE.Vector3().addVectors(vFrom, vTo).multiplyScalar(0.5);
    const distance = vFrom.distanceTo(vTo);
    midPoint.z += distance * 0.2 + 1.5;
    return new THREE.QuadraticBezierCurve3(vFrom, midPoint, vTo);
  }, [vFrom, vTo]);

  // Tapered tube: main arrow body with thickness variation along length
  const mainTube = useMemo(() => {
    if (progress <= 0.05) return null;

    const easedProgress = smoothstep(Math.min(1, progress));
    const totalSegments = 40;
    const visibleSegments = Math.max(2, Math.floor(easedProgress * totalSegments));

    // Build partial curve for visible portion only
    const partialPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= visibleSegments; i++) {
      const t = i / totalSegments;
      partialPoints.push(curve.getPoint(t));
    }

    // Create a CatmullRom path from the visible points for the tube
    const path = new THREE.CatmullRomCurve3(partialPoints, false);

    // Taper: thickest at origin (0.18), thinning to leading edge (0.06)
    const radiusSegments = 6;
    const tubularSegments = Math.max(3, visibleSegments);
    const geo = new THREE.TubeGeometry(path, tubularSegments, 0.14, radiusSegments, false);

    // Manually taper the radius by scaling vertex positions
    const posAttr = geo.attributes.position;
    const totalVerts = posAttr.count;
    const vertsPerRing = radiusSegments + 1;
    const numRings = Math.floor(totalVerts / vertsPerRing);

    for (let ring = 0; ring < numRings; ring++) {
      const t = ring / Math.max(1, numRings - 1);
      // Taper: starts at 1.0 (full thickness), eases to 0.35 at the tip
      const taper = THREE.MathUtils.lerp(1.0, 0.35, easeOutCubic(t));

      for (let v = 0; v < vertsPerRing; v++) {
        const idx = ring * vertsPerRing + v;
        if (idx >= totalVerts) break;

        // Get the center position of this ring from the path
        const centerT = t;
        const center = path.getPoint(centerT);

        // Scale the vertex offset from center
        const vx = posAttr.getX(idx);
        const vy = posAttr.getY(idx);
        const vz = posAttr.getZ(idx);

        const dx = vx - center.x;
        const dy = vy - center.y;
        const dz = vz - center.z;

        posAttr.setXYZ(
          idx,
          center.x + dx * taper,
          center.y + dy * taper,
          center.z + dz * taper
        );
      }
    }

    posAttr.needsUpdate = true;
    geo.computeVertexNormals();

    return geo;
  }, [curve, progress]);

  // Glow trail: wider, semi-transparent version behind the main tube
  const glowTube = useMemo(() => {
    if (progress <= 0.05) return null;

    const easedProgress = smoothstep(Math.min(1, progress));
    const totalSegments = 30;
    const visibleSegments = Math.max(2, Math.floor(easedProgress * totalSegments));

    const partialPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= visibleSegments; i++) {
      const t = i / totalSegments;
      partialPoints.push(curve.getPoint(t));
    }

    const path = new THREE.CatmullRomCurve3(partialPoints, false);
    return new THREE.TubeGeometry(path, Math.max(3, visibleSegments), 0.35, 6, false);
  }, [curve, progress]);

  // Traveling energy particles: 4 staggered glowing spheres racing along the path
  const particles = useMemo(() => {
    if (progress <= 0.15) return [];

    const numParticles = 4;
    const result: { position: THREE.Vector3; scale: number; opacity: number }[] = [];

    for (let i = 0; i < numParticles; i++) {
      // Stagger: each particle is offset in time
      const stagger = i * 0.18;
      const cycleSpeed = 0.04; // frames per full cycle
      const raw = ((frame * cycleSpeed) - stagger) % 1.0;
      const t = raw < 0 ? raw + 1 : raw;

      // Only show particles within the drawn portion
      const maxT = smoothstep(Math.min(1, progress));
      if (t > maxT) continue;

      // Ease the particle position for organic movement
      const easedT = easeOutCubic(t);
      const pos = curve.getPoint(Math.min(0.999, easedT));

      // Pulse scale: particles breathe slightly
      const pulse = 0.8 + 0.4 * Math.sin(frame * 0.15 + i * 1.5);

      // Fade opacity at the edges (near start and end of curve)
      const edgeFade = Math.min(1, t * 5) * Math.min(1, (maxT - t) * 5);

      result.push({
        position: pos,
        scale: pulse * 0.22,
        opacity: Math.max(0, edgeFade * 0.9),
      });
    }

    return result;
  }, [curve, progress, frame]);

  // Arrowhead: cone at the leading edge with pulsing emissive
  const arrowHead = useMemo(() => {
    if (progress <= 0.1) return null;

    const easedProgress = smoothstep(Math.min(1, progress));
    const headT = Math.min(0.995, easedProgress);
    const position = curve.getPoint(headT);
    const tangent = curve.getTangentAt(Math.min(0.99, headT)).normalize();

    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    quaternion.setFromUnitVectors(up, tangent);

    // Subtle pulse for the arrowhead
    const pulse = 0.9 + 0.15 * Math.sin(frame * 0.2);

    return { position, quaternion, pulse };
  }, [curve, progress, frame]);

  if (progress <= 0.05) return null;

  const arrowColor = new THREE.Color(color);
  const glowColor = arrowColor.clone();

  return (
    <group>
      {/* Glow trail — wider, additive, semi-transparent */}
      {glowTube && (
        <mesh geometry={glowTube}>
          <meshBasicMaterial
            color={glowColor}
            transparent
            opacity={0.12}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Main tapered tube */}
      {mainTube && (
        <mesh geometry={mainTube}>
          <meshBasicMaterial
            color={arrowColor}
            transparent
            opacity={0.85}
          />
        </mesh>
      )}

      {/* Traveling energy particles */}
      {particles.map((p, i) => (
        <mesh key={i} position={p.position}>
          <sphereGeometry args={[p.scale, 8, 8]} />
          <meshBasicMaterial
            color={'#ffffff'}
            transparent
            opacity={p.opacity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Upgraded arrowhead */}
      {arrowHead && (
        <mesh position={arrowHead.position} quaternion={arrowHead.quaternion}>
          <coneGeometry args={[0.35 * arrowHead.pulse, 1.0, 8]} />
          <meshBasicMaterial
            color={arrowColor}
            transparent
            opacity={0.95}
          />
        </mesh>
      )}
    </group>
  );
};
