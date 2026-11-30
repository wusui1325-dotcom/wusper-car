// cars.js — Vehicle catalog, custom paint/underglow palettes & 3D procedural car builders
import * as THREE from '../assets/three.module.min.js';

export const PAINT_COLORS = [
  { name: 'Cyber Cyan', hex: '#06b6d4' },
  { name: 'Crimson GT', hex: '#f43f5e' },
  { name: 'Pearl White', hex: '#f8fafc' },
  { name: 'Solar Gold', hex: '#f59e0b' },
  { name: 'Hyper Violet', hex: '#8b5cf6' },
  { name: 'Emerald RS', hex: '#10b981' }
];

export const UNDERGLOW_COLORS = [
  { name: 'Sky Cyan', hex: '#38bdf8' },
  { name: 'Neon Pink', hex: '#ec4899' },
  { name: 'Acid Lime', hex: '#84cc16' },
  { name: 'Plasma Violet', hex: '#a855f7' },
  { name: 'Ember Orange', hex: '#f97316' },
  { name: 'Off', hex: '#000000' }
];

export const CARS = [
  {
    id: 'ae86',
    name: 'AE-86 GT-S',
    tagZh: '經典甩尾神車',
    tagEn: 'Classic Drift Legend',
    cost: 0,
    topSpeed: 285,
    accel: 1.0,
    handling: 1.18,
    driftBonus: 1.35,
    maxShield: 2,
    stats: { speed: 78, accel: 80, handling: 95, shield: 65 },
    shape: 'coupe'
  },
  {
    id: 'gtr35',
    name: 'GTR-35 APEX',
    tagZh: '東瀛四驅戰神',
    tagEn: 'AWD Street Monster',
    cost: 0,
    topSpeed: 315,
    accel: 1.18,
    handling: 1.05,
    driftBonus: 1.1,
    maxShield: 2,
    stats: { speed: 90, accel: 94, handling: 86, shield: 72 },
    shape: 'gt'
  },
  {
    id: 'cyberv12',
    name: 'CYBER-V12',
    tagZh: '未來極速超跑',
    tagEn: 'Hypercar Prototype',
    cost: 300,
    topSpeed: 355,
    accel: 1.3,
    handling: 1.12,
    driftBonus: 1.15,
    maxShield: 2,
    stats: { speed: 100, accel: 98, handling: 92, shield: 68 },
    shape: 'hyper'
  },
  {
    id: 'titanx',
    name: 'TITAN-X SUV',
    tagZh: '重裝護盾越野',
    tagEn: 'Armored Heavy SUV',
    cost: 220,
    topSpeed: 270,
    accel: 0.96,
    handling: 0.92,
    driftBonus: 0.95,
    maxShield: 4,
    stats: { speed: 72, accel: 76, handling: 74, shield: 100 },
    shape: 'suv'
  }
];

export function getCarSpec(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function buildPlayerCar(spec, paintHex, underglowHex) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(paintHex),
    metalness: 0.65,
    roughness: 0.22
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.4,
    roughness: 0.55
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.9,
    roughness: 0.08,
    emissive: 0x0b1a2e,
    emissiveIntensity: 0.4
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 2.2
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff1e42,
    emissive: 0xff0033,
    emissiveIntensity: 1.5
  });

  const isSUV = spec.shape === 'suv';
  const isHyper = spec.shape === 'hyper';
  const width = isSUV ? 2.25 : 2.08;
  const length = isHyper ? 4.8 : isSUV ? 4.65 : 4.45;
  const chassisH = isSUV ? 0.72 : isHyper ? 0.44 : 0.54;

  // Main chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(width, chassisH, length), bodyMat);
  chassis.position.y = isSUV ? 0.74 : 0.54;
  chassis.castShadow = true;
  bodyGroup.add(chassis);

  // Sculpted front hood slope
  const hood = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.22, length * 0.34), bodyMat);
  hood.position.set(0, chassis.position.y + chassisH * 0.42, -length * 0.27);
  hood.rotation.x = 0.14;
  bodyGroup.add(hood);

  // Cabin
  const cabinW = width * (isSUV ? 0.88 : 0.82);
  const cabinH = isSUV ? 0.68 : isHyper ? 0.38 : 0.48;
  const cabinL = isSUV ? length * 0.56 : length * 0.44;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinL), glassMat);
  cabin.position.set(0, chassis.position.y + chassisH * 0.5 + cabinH * 0.42, isSUV ? 0.1 : 0.22);
  bodyGroup.add(cabin);

  // Roof cap
  const roof = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.92, 0.08, cabinL * 0.76), bodyMat);
  roof.position.set(0, cabin.position.y + cabinH * 0.5, cabin.position.z + 0.05);
  bodyGroup.add(roof);

  // Side skirts & front splitter
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width * 1.04, 0.1, 0.42), darkMat);
  splitter.position.set(0, 0.28, -length * 0.48);
  bodyGroup.add(splitter);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.16, 0.3), darkMat);
  diffuser.position.set(0, 0.32, length * 0.48);
  bodyGroup.add(diffuser);

  // Rear wing / spoiler (for non-SUV)
  if (!isSUV) {
    const wingY = chassis.position.y + chassisH * 0.5 + (isHyper ? 0.32 : 0.28);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(width * 0.98, 0.07, 0.34), darkMat);
    wing.position.set(0, wingY, length * 0.42);
    wing.rotation.x = 0.12;
    bodyGroup.add(wing);

    [-0.58, 0.58].forEach((sx) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.18), darkMat);
      strut.position.set(sx, wingY - 0.15, length * 0.42);
      bodyGroup.add(strut);
    });
  } else {
    // Roof rack bars for SUV
    [-0.7, 0.7].forEach((sx) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, cabinL * 0.85), darkMat);
      bar.position.set(sx, roof.position.y + 0.08, roof.position.z);
      bodyGroup.add(bar);
    });
  }

  // Headlights
  [-width * 0.34, width * 0.34].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.12), headMat);
    hl.position.set(hx, chassis.position.y + 0.06, -length * 0.5);
    bodyGroup.add(hl);
  });

  // Tail light bar
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.13, 0.1), tailMat);
  tailBar.position.set(0, chassis.position.y + 0.08, length * 0.5);
  bodyGroup.add(tailBar);

  // Volumetric headlight beams (toggleable with L)
  const beamGroup = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  [-width * 0.34, width * 0.34].forEach((hx) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 22, 16, 1, true), beamMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(hx, 0.55, -length * 0.5 - 11);
    beamGroup.add(cone);
  });
  bodyGroup.add(beamGroup);

  // Underglow plane + light
  const glowColor = new THREE.Color(underglowHex === '#000000' ? '#000000' : underglowHex);
  const glowMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: underglowHex === '#000000' ? 0 : 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.45, length * 1.18), glowMat);
  glowPlane.rotation.x = -Math.PI / 2;
  glowPlane.position.y = 0.06;
  root.add(glowPlane);

  // Dual Nitro Exhaust Flames
  const flameGroup = new THREE.Group();
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const flames = [];
  [-0.48, 0.48].forEach((fx) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.35, 10), flameMat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(fx, 0.34, length * 0.5 + 0.65);
    flameGroup.add(cone);
    flames.push(cone);
  });
  flameGroup.visible = false;
  bodyGroup.add(flameGroup);

  // Wheels (4 wheels with front steering pivots)
  const wheelGeo = new THREE.CylinderGeometry(isSUV ? 0.44 : 0.36, isSUV ? 0.44 : 0.36, 0.28, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(isSUV ? 0.26 : 0.22, isSUV ? 0.26 : 0.22, 0.3, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });

  const wheels = [];
  const frontPivots = [];
  const wheelPositions = [
    { x: -width * 0.5, z: -length * 0.31, front: true },
    { x: width * 0.5, z: -length * 0.31, front: true },
    { x: -width * 0.5, z: length * 0.31, front: false },
    { x: width * 0.5, z: length * 0.31, front: false }
  ];

  for (const wp of wheelPositions) {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, isSUV ? 0.44 : 0.36, wp.z);
    const wheelMesh = new THREE.Group();
    wheelMesh.add(new THREE.Mesh(wheelGeo, tireMat));
    wheelMesh.add(new THREE.Mesh(rimGeo, rimMat));
    pivot.add(wheelMesh);
    root.add(pivot);
    wheels.push(wheelMesh);
    if (wp.front) frontPivots.push(pivot);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontPivots,
    tailMat,
    beamGroup,
    flameGroup,
    flames,
    glowMat,
    bodyMat,
    halfWidth: width * 0.5,
    halfLength: length * 0.5
  };
}

// Reusable traffic car builder
const TRAFFIC_COLORS = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xe2e8f0, 0xa855f7, 0xf97316, 0xec4899];

export function buildTrafficVehicle(type = 'sedan') {
  const g = new THREE.Group();
  const color = type === 'taxi' ? 0xfacc15 : TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
  const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.38 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.15 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2244, emissive: 0xff0033, emissiveIntensity: 1.6 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 1.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });

  let w = 2.0, l = 4.3, h = 0.62;
  if (type === 'truck') {
    w = 2.45; l = 7.2; h = 2.1;
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(w, h, l * 0.72), new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.5 }));
    cargo.position.set(0, 1.48, 0.75);
    g.add(cargo);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 1.55, l * 0.26), bodyMat);
    cab.position.set(0, 1.2, -l * 0.36);
    g.add(cab);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.55, 0.1), glassMat);
    wind.position.set(0, 1.5, -l * 0.49);
    g.add(wind);
  } else {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), bodyMat);
    chassis.position.y = 0.58;
    g.add(chassis);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.52, l * 0.48), glassMat);
    cabin.position.set(0, 1.1, 0.15);
    g.add(cabin);
    if (type === 'taxi') {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.25), headMat);
      sign.position.set(0, 1.45, 0.1);
      g.add(sign);
    }
  }

  // Tail & Head lights
  const tail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.16, 0.1), tailMat);
  tail.position.set(0, 0.68, l * 0.5);
  g.add(tail);

  const head = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.16, 0.1), headMat);
  head.position.set(0, 0.68, -l * 0.5);
  g.add(head);

  // Simple wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  [[-w * 0.48, -l * 0.32], [w * 0.48, -l * 0.32], [-w * 0.48, l * 0.32], [w * 0.48, l * 0.32]].forEach(([wx, wz]) => {
    const wh = new THREE.Mesh(wheelGeo, tireMat);
    wh.position.set(wx, 0.36, wz);
    g.add(wh);
  });

  return { mesh: g, halfWidth: w * 0.5, halfLength: l * 0.5 };
}
