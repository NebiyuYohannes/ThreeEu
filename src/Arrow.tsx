import React, { useMemo } from 'react';
import { Line } from '@react-three/drei';
import * as THREE from 'three';

export interface ArrowProps {
  from: [number, number, number];
  to: [number, number, number];
  progress: number; // 0 to 1
  color?: string;
  lineWidth?: number;
}

export const Arrow: React.FC<ArrowProps> = ({
  from,
  to,
  progress,
  color = '#ffcc00',
  lineWidth = 3,
}) => {
  const vFrom = useMemo(() => new THREE.Vector3(...from), [from]);
  const vTo = useMemo(() => new THREE.Vector3(...to), [to]);

  const { points, tangent, lastPoint } = useMemo(() => {
    const midPoint = new THREE.Vector3().addVectors(vFrom, vTo).multiplyScalar(0.5);
    const distance = vFrom.distanceTo(vTo);
    // Arch towards the camera (Z direction)
    midPoint.z += distance * 0.2 + 1.5;

    const curve = new THREE.QuadraticBezierCurve3(vFrom, midPoint, vTo);
    const totalPoints = 30;
    const curvePoints = curve.getPoints(totalPoints);

    // Keep at least 2 points to avoid Drei Line rendering errors
    const visibleCount = Math.max(2, Math.floor(progress * totalPoints));
    const visiblePoints = curvePoints.slice(0, visibleCount);

    const t = Math.min(0.99, progress);
    const tg = curve.getTangentAt(t).normalize();
    const lp = visiblePoints[visiblePoints.length - 1] || vTo;

    return {
      points: visiblePoints,
      tangent: tg,
      lastPoint: lp,
    };
  }, [vFrom, vTo, progress]);

  // Orientation quaternion for arrowhead cone
  const arrowHeadRotation = useMemo(() => {
    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0); // cone points up by default
    quaternion.setFromUnitVectors(up, tangent);
    return quaternion;
  }, [tangent]);

  if (progress <= 0.05) return null;

  return (
    <group>
      {/* Curved glowing line */}
      <Line
        points={points}
        color={color}
        lineWidth={lineWidth}
      />



      {/* Arrowhead cone */}
      {progress > 0.1 && (
        <mesh
          position={lastPoint}
          quaternion={arrowHeadRotation}
        >
          <coneGeometry args={[0.4, 1.2, 8]} />
          <meshBasicMaterial color={color} />
        </mesh>
      )}
    </group>
  );
};
