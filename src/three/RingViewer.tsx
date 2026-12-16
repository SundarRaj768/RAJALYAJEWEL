import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * Interactive 3D solitaire ring built from geometry (no external model or
 * HDR download). Swap in a compressed GLB from Blender later by replacing
 * <SolitaireRing /> with a useGLTF() model.
 */
export default function RingViewer({ metal = '#E6E8EC', autoRotate = true }: { metal?: string; autoRotate?: boolean }) {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [0, 0.2, 7.4], fov: 32 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      data-testid="ring-canvas"
    >
      <color attach="background" args={['#0B2A22']} />
      <ambientLight intensity={0.25} />
      <SolitaireRing metal={metal} />
      <ContactShadows position={[0, -1.7, 0]} opacity={0.55} scale={6} blur={2.6} far={2.5} color="#000000" />
      <Environment resolution={256}>
        <mesh scale={30}>
          <sphereGeometry args={[1, 32, 16]} />
          <meshBasicMaterial color="#3d4f47" side={THREE.BackSide} />
        </mesh>
        <Lightformer form="rect" intensity={3} position={[0, 4, 2]} scale={[6, 2, 1]} />
        <Lightformer form="rect" intensity={2} position={[-4, 1, 0]} rotation-y={Math.PI / 2} scale={[4, 3, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[4, 0.5, -1]} rotation-y={-Math.PI / 2} scale={[4, 3, 1]} color="#FFE9C2" />
        <Lightformer form="ring" intensity={2} position={[0, 0, -4]} scale={3} />
      </Environment>
      <OrbitControls enablePan={false} enableZoom={false} autoRotate={autoRotate} autoRotateSpeed={1.2} minPolarAngle={0.6} maxPolarAngle={2} />
    </Canvas>
  );
}

function SolitaireRing({ metal }: { metal: string }) {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (group.current) group.current.position.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.04;
  });

  const diamond = useMemo(() => {
    // brilliant-cut profile: table → crown → girdle → pavilion
    const pts = [
      new THREE.Vector2(0.0001, 0.3),
      new THREE.Vector2(0.26, 0.3),
      new THREE.Vector2(0.46, 0.12),
      new THREE.Vector2(0.48, 0.08),
      new THREE.Vector2(0.0001, -0.42),
    ];
    const g = new THREE.LatheGeometry(pts, 16);
    g.computeVertexNormals();
    return g;
  }, []);

  const prongs = useMemo(() => [0, 1, 2, 3, 4, 5].map((i) => (i / 6) * Math.PI * 2), []);

  return (
    <group ref={group} position={[0, -0.4, 0]} rotation={[0.12, 0.55, 0]}>
      {/* band, upright and facing the camera */}
      <mesh>
        <torusGeometry args={[1, 0.11, 48, 200]} />
        <meshStandardMaterial color={metal} metalness={1} roughness={0.16} envMapIntensity={1.5} />
      </mesh>
      {/* setting on top of the band */}
      <group position={[0, 1.08, 0]}>
        <mesh position={[0, -0.12, 0]}>
          <cylinderGeometry args={[0.22, 0.12, 0.26, 32]} />
          <meshStandardMaterial color={metal} metalness={1} roughness={0.15} />
        </mesh>
        {prongs.map((a) => (
          <mesh key={a} position={[Math.cos(a) * 0.4, 0.24, Math.sin(a) * 0.4]} rotation={[Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]}>
            <cylinderGeometry args={[0.03, 0.035, 0.62, 10]} />
            <meshStandardMaterial color={metal} metalness={1} roughness={0.15} />
          </mesh>
        ))}
        <mesh geometry={diamond} position={[0, 0.5, 0]}>
          <meshPhysicalMaterial
            color="#F4FAFF"
            metalness={0.15}
            roughness={0.02}
            transmission={0.35}
            ior={2.4}
            thickness={0.4}
            clearcoat={1}
            emissive="#1c2733"
            envMapIntensity={3.2}
            flatShading
          />
        </mesh>
      </group>
    </group>
  );
}
