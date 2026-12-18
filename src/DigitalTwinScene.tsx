import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import type { SensorId } from "./twinModel";

const componentColors: Record<SensorId, string> = {
  flow: "#84e3c2",
  pressure: "#79b9ff",
  vibration: "#f0b575",
  temperature: "#ff827b",
};

function Pipe({
  from,
  to,
  radius = 0.075,
  color = "#627b83",
}: {
  from: THREE.Vector3;
  to: THREE.Vector3;
  radius?: number;
  color?: string;
}) {
  const direction = new THREE.Vector3().subVectors(to, from);
  const midpoint = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  const rotation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.clone().normalize(),
  );
  return (
    <mesh position={midpoint} quaternion={rotation} castShadow receiveShadow>
      <cylinderGeometry args={[radius, radius, direction.length(), 20]} />
      <meshStandardMaterial color={color} metalness={0.78} roughness={0.28} />
    </mesh>
  );
}

function PumpRotor({ selected, reducedMotion }: { selected: boolean; reducedMotion: boolean }) {
  const rotor = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (rotor.current && !reducedMotion) rotor.current.rotation.z += delta * 1.6;
  });

  return (
    <group ref={rotor} rotation={[Math.PI / 2, 0, 0]}>
      <mesh>
        <torusGeometry args={[0.48, 0.045, 10, 48]} />
        <meshStandardMaterial
          color={selected ? componentColors.vibration : "#6b8289"}
          metalness={0.7}
          roughness={0.25}
        />
      </mesh>
      {[0, 1, 2, 3].map((blade) => (
        <mesh key={blade} rotation={[0, 0, (blade * Math.PI) / 2]}>
          <boxGeometry args={[0.09, 0.78, 0.055]} />
          <meshStandardMaterial color="#9eb1b5" metalness={0.55} roughness={0.3} />
        </mesh>
      ))}
      <mesh>
        <cylinderGeometry args={[0.13, 0.13, 0.13, 24]} />
        <meshStandardMaterial color="#c6d3d4" metalness={0.8} roughness={0.2} />
      </mesh>
    </group>
  );
}

function AssetModel({
  selected,
  onSelect,
  reducedMotion,
}: {
  selected: SensorId;
  onSelect: (id: SensorId) => void;
  reducedMotion: boolean;
}) {
  const flow = componentColors.flow;
  const pressure = componentColors.pressure;
  const temperature = componentColors.temperature;
  const vibration = componentColors.vibration;
  const lineMaterial = (color: string) => (
    <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.18} />
  );

  return (
    <group rotation={[0.12, -0.22, 0]} position={[0, -0.12, 0]}>
      <mesh position={[0, -0.63, 0]} receiveShadow>
        <boxGeometry args={[3.8, 0.16, 2.2]} />
        <meshStandardMaterial color="#26363b" metalness={0.56} roughness={0.42} />
      </mesh>
      {[-1.45, 1.45].map((x) => (
        <mesh key={x} position={[x, -0.78, 0]} castShadow>
          <boxGeometry args={[0.16, 0.2, 0.18]} />
          <meshStandardMaterial color="#64767b" metalness={0.72} roughness={0.32} />
        </mesh>
      ))}
      <mesh position={[-0.48, -0.18, 0]} castShadow>
        <boxGeometry args={[1.15, 0.72, 0.88]} />
        <meshStandardMaterial color="#425a60" metalness={0.55} roughness={0.34} />
      </mesh>
      <mesh
        position={[0.7, -0.12, 0]}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onSelect("vibration");
        }}
      >
        <cylinderGeometry args={[0.67, 0.67, 0.42, 48]} />
        {lineMaterial(selected === "vibration" ? vibration : "#557177")}
      </mesh>
      <mesh position={[0.7, -0.12, 0.23]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.53, 0.055, 12, 48]} />
        <meshStandardMaterial color="#9db0b4" metalness={0.78} roughness={0.2} />
      </mesh>
      <group position={[0.7, -0.12, 0.46]}>
        <PumpRotor selected={selected === "vibration"} reducedMotion={reducedMotion} />
      </group>
      <Pipe from={new THREE.Vector3(0.7, 0.38, 0)} to={new THREE.Vector3(0.7, 1.25, 0)} color={flow} />
      <Pipe from={new THREE.Vector3(0.7, 1.25, 0)} to={new THREE.Vector3(1.45, 1.25, 0)} color={flow} />
      <Pipe from={new THREE.Vector3(1.45, 1.25, 0)} to={new THREE.Vector3(1.45, 0.48, 0)} color={flow} />
      <Pipe from={new THREE.Vector3(-0.2, -0.12, 0)} to={new THREE.Vector3(-1.28, -0.12, 0)} color="#52686e" />
      <Pipe from={new THREE.Vector3(-1.28, -0.12, 0)} to={new THREE.Vector3(-1.28, 0.55, 0)} color="#52686e" />
      <mesh
        position={[1.45, 0.75, 0]}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onSelect("pressure");
        }}
      >
        <cylinderGeometry args={[0.17, 0.17, 0.1, 24]} />
        <meshStandardMaterial color={selected === "pressure" ? pressure : "#86a2a8"} />
      </mesh>
      <mesh position={[1.45, 1.05, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 0.48, 12]} />
        <meshStandardMaterial color={pressure} />
      </mesh>
      <mesh
        position={[-1.28, 0.72, 0]}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onSelect("flow");
        }}
      >
        <boxGeometry args={[0.3, 0.22, 0.3]} />
        {lineMaterial(selected === "flow" ? flow : "#66878b")}
      </mesh>
      <mesh
        position={[-0.5, 0.27, 0.48]}
        castShadow
        onClick={(event) => {
          event.stopPropagation();
          onSelect("temperature");
        }}
      >
        <boxGeometry args={[0.22, 0.16, 0.16]} />
        {lineMaterial(selected === "temperature" ? temperature : "#52686e")}
      </mesh>
      <mesh position={[-0.5, 0.37, 0.48]}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshBasicMaterial color={temperature} />
      </mesh>
    </group>
  );
}

export default function DigitalTwinScene({
  selectedSensor,
  onSelectSensor,
  reducedMotion,
}: {
  selectedSensor: SensorId;
  onSelectSensor: (id: SensorId) => void;
  reducedMotion: boolean;
}) {
  return (
    <Canvas
      camera={{ position: [4.1, 3.2, 5.3], fov: 36 }}
      dpr={[1, 1.5]}
      frameloop={reducedMotion ? "demand" : "always"}
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      aria-hidden="true"
    >
      <color attach="background" args={["#11191c"]} />
      <ambientLight intensity={1.4} />
      <directionalLight position={[4, 6, 5]} intensity={3.5} castShadow />
      <pointLight position={[-3, 2, -2]} intensity={18} color="#5cd8ad" />
      <gridHelper args={[12, 24, "#314347", "#202d31"]} position={[0, -0.73, 0]} />
      <AssetModel selected={selectedSensor} onSelect={onSelectSensor} reducedMotion={reducedMotion} />
      <OrbitControls
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={4}
        maxDistance={9}
        minPolarAngle={0.55}
        maxPolarAngle={1.35}
      />
    </Canvas>
  );
}
