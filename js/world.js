// world.js — 3D Highway World, 4 Dynamic Themes (Neon/Sunset/Sakura/Storm), Scenery & Particles
import * as THREE from '../assets/three.module.min.js';

export const ROAD_WIDTH = 16;
export const LANE_CENTERS = [-5.6, -1.9, 1.9, 5.6];

export const THEMES = {
  neon: {
    id: 'neon',
    skyTop: 0x050816,
    fogColor: 0x0c1029,
    fogDensity: 0.0052,
    ambientColor: 0x6366f1,
    ambientIntensity: 0.9,
    dirColor: 0x38bdf8,
    dirIntensity: 1.35,
    roadColor: 0x111827,
    groundColor: 0x070b18,
    railColor: 0x06b6d4,
    archColor: 0xf43f5e,
    sunColor: 0xec4899,
    sunVisible: false,
    starsVisible: true,
    rainVisible: false,
    sakuraVisible: false
  },
  sunset: {
    id: 'sunset',
    skyTop: 0x2e1065,
    fogColor: 0x7c2d64,
    fogDensity: 0.0046,
    ambientColor: 0xfb923c,
    ambientIntensity: 1.05,
    dirColor: 0xfde047,
    dirIntensity: 1.55,
    roadColor: 0x1e1b2e,
    groundColor: 0x2b123f,
    railColor: 0xf59e0b,
    archColor: 0xf97316,
    sunColor: 0xff6b6b,
    sunVisible: true,
    starsVisible: true,
    rainVisible: false,
    sakuraVisible: false
  },
  sakura: {
    id: 'sakura',
    skyTop: 0x1e1b4b,
    fogColor: 0x4c1d4b,
    fogDensity: 0.0048,
    ambientColor: 0xf9a8d4,
    ambientIntensity: 1.1,
    dirColor: 0xfbcfe8,
    dirIntensity: 1.4,
    roadColor: 0x1f2433,
    groundColor: 0x1f162b,
    railColor: 0xf472b6,
    archColor: 0xf9a8d4,
    sunColor: 0xfda4af,
    sunVisible: true,
    starsVisible: true,
    rainVisible: false,
    sakuraVisible: true
  },
  storm: {
    id: 'storm',
    skyTop: 0x020617,
    fogColor: 0x0f172a,
    fogDensity: 0.0072,
    ambientColor: 0x475569,
    ambientIntensity: 0.75,
    dirColor: 0x94a3b8,
    dirIntensity: 1.0,
    roadColor: 0x0b1120,
    groundColor: 0x050914,
    railColor: 0x38bdf8,
    archColor: 0x0ea5e9,
    sunColor: 0x38bdf8,
    sunVisible: false,
    starsVisible: false,
    rainVisible: true,
    sakuraVisible: false
  }
};

export const THEME_ORDER = ['neon', 'sunset', 'sakura', 'storm'];

function createRoadTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Asphalt base
  ctx.fillStyle = '#151b28';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle grain
  for (let i = 0; i < 4500; i++) {
    const v = 18 + Math.floor(Math.random() * 20);
    ctx.fillStyle = `rgb(${v},${v + 4},${v + 12})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  // Outer shoulder solid neon lines
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(18, 0, 10, 512);
  ctx.fillRect(484, 0, 10, 512);

  // Center double yellow/amber divider
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(250, 0, 4, 512);
  ctx.fillRect(258, 0, 4, 512);

  // Dashed lane lines (between lane 0-1 and lane 2-3)
  ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
  for (let y = 24; y < 512; y += 128) {
    ctx.fillRect(134, y, 7, 68);
    ctx.fillRect(371, y, 7, 68);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.anisotropy = 8;
  return tex;
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.themeId = 'neon';
    this.scrollOffset = 0;
    this.lightningTimer = 4;

    // Lights
    this.ambient = new THREE.AmbientLight(0x6366f1, 0.9);
    scene.add(this.ambient);

    this.dirLight = new THREE.DirectionalLight(0x38bdf8, 1.35);
    this.dirLight.position.set(18, 35, 16);
    scene.add(this.dirLight);

    this.flashLight = new THREE.DirectionalLight(0xe0f2fe, 0);
    this.flashLight.position.set(-20, 40, -30);
    scene.add(this.flashLight);

    // Road plane
    this.roadTex = createRoadTexture();
    this.roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTex,
      roughness: 0.42,
      metalness: 0.25
    });
    this.road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 320), this.roadMat);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.set(0, 0, -120);
    scene.add(this.road);

    // Ground shoulder planes
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x070b18, roughness: 0.95 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(460, 360), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, -0.06, -120);
    scene.add(this.ground);

    // Glowing guardrails
    this.railMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.1,
      roughness: 0.3
    });
    [-ROAD_WIDTH / 2 - 0.35, ROAD_WIDTH / 2 + 0.35].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.65, 320), this.railMat);
      rail.position.set(rx, 0.35, -120);
      scene.add(rail);
    });

    // Retro horizon sun
    this.sunMat = new THREE.MeshBasicMaterial({ color: 0xff6b6b, fog: false });
    this.sun = new THREE.Mesh(new THREE.CircleGeometry(34, 32), this.sunMat);
    this.sun.position.set(0, 26, -240);
    scene.add(this.sun);

    // Starfield
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 360;
      starPos[i * 3 + 1] = 18 + Math.random() * 110;
      starPos[i * 3 + 2] = -60 - Math.random() * 220;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.85, fog: false }));
    scene.add(this.stars);

    // Repeating Highway Arches
    this.arches = [];
    this.archMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.4
    });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.4 });
    for (let i = 0; i < 9; i++) {
      const arch = new THREE.Group();
      const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.5, 0.55), pillarMat);
      leftP.position.set(-ROAD_WIDTH / 2 - 0.6, 4.25, 0);
      const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.5, 0.55), pillarMat);
      rightP.position.set(ROAD_WIDTH / 2 + 0.6, 4.25, 0);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 1.8, 0.38, 0.45), this.archMat);
      topBar.position.set(0, 8.4, 0);
      arch.add(leftP, rightP, topBar);
      arch.position.z = -i * 34;
      scene.add(arch);
      this.arches.push(arch);
    }

    // Scenery props (buildings / trees)
    this.scenery = [];
    this.buildScenery();

    // Weather particles: Rain & Sakura petals
    this.rain = this.createWeatherParticles(360, 0x7dd3fc, 0.25, 2.4);
    this.sakura = this.createWeatherParticles(220, 0xf9a8d4, 0.55, 0.55);
    scene.add(this.rain, this.sakura);

    // Tire smoke & spark pool
    this.particles = [];
    this.smokeGeo = new THREE.SphereGeometry(0.28, 6, 6);
    this.sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.35);

    this.applyTheme('neon');
  }

  createWeatherParticles(count, color, sizeX, sizeY) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 44;
      pos[i * 3 + 1] = Math.random() * 24;
      pos[i * 3 + 2] = -Math.random() * 90 + 12;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size: Math.max(sizeX, sizeY) * 0.45,
      transparent: true,
      opacity: 0.72
    });
    return new THREE.Points(geo, mat);
  }

  buildScenery() {
    const winPalette = [0x38bdf8, 0xf43f5e, 0xa855f7, 0xfacc15, 0x2dd4bf];
    for (let i = 0; i < 44; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();

      // City tower
      const bh = 10 + Math.random() * 28;
      const bw = 4 + Math.random() * 5.5;
      const bMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7, metalness: 0.3 });
      const tower = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw), bMat);
      tower.position.y = bh / 2;
      const neonCol = winPalette[i % winPalette.length];
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(bw + 0.12, 0.35, bw + 0.12),
        new THREE.MeshBasicMaterial({ color: neonCol })
      );
      strip.position.y = bh - 1.2;
      const cityObj = new THREE.Group();
      cityObj.add(tower, strip);
      cityObj.name = 'city';

      // Tree (for sunset palm / sakura blossom)
      const treeObj = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.36, 5.2, 6),
        new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 })
      );
      trunk.position.y = 2.6;
      const crownMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.65 });
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 0), crownMat);
      crown.position.y = 5.6;
      treeObj.add(trunk, crown);
      treeObj.userData.crownMat = crownMat;
      treeObj.name = 'tree';

      g.add(cityObj, treeObj);
      const distX = ROAD_WIDTH / 2 + 5.5 + Math.random() * 18;
      g.position.set(side * distX, 0, -i * 7.2);
      this.scene.add(g);
      this.scenery.push({ group: g, cityObj, treeObj });
    }
  }

  applyTheme(id) {
    const t = THEMES[id] || THEMES.neon;
    this.themeId = t.id;
    this.scene.background = new THREE.Color(t.skyTop);
    this.scene.fog = new THREE.FogExp2(t.fogColor, t.fogDensity);
    this.ambient.color.setHex(t.ambientColor);
    this.ambient.intensity = t.ambientIntensity;
    this.dirLight.color.setHex(t.dirColor);
    this.dirLight.intensity = t.dirIntensity;
    this.groundMat.color.setHex(t.groundColor);
    this.railMat.color.setHex(t.railColor);
    this.railMat.emissive.setHex(t.railColor);
    this.archMat.color.setHex(t.archColor);
    this.archMat.emissive.setHex(t.archColor);
    this.sunMat.color.setHex(t.sunColor);
    this.sun.visible = t.sunVisible;
    this.stars.visible = t.starsVisible;
    this.rain.visible = t.rainVisible;
    this.sakura.visible = t.sakuraVisible;

    const showTrees = t.id === 'sakura' || t.id === 'sunset';
    const treeColor = t.id === 'sakura' ? 0xf9a8d4 : 0x15803d;
    for (const s of this.scenery) {
      s.cityObj.visible = !showTrees;
      s.treeObj.visible = showTrees;
      s.treeObj.userData.crownMat.color.setHex(treeColor);
    }
  }

  spawnParticle(x, y, z, type = 'smoke') {
    const isSpark = type === 'spark';
    const mat = new THREE.MeshBasicMaterial({
      color: isSpark ? 0xfbbf24 : 0xe2e8f0,
      transparent: true,
      opacity: isSpark ? 0.95 : 0.45,
      depthWrite: false
    });
    const m = new THREE.Mesh(isSpark ? this.sparkGeo : this.smokeGeo, mat);
    m.position.set(x, y, z);
    this.scene.add(m);
    this.particles.push({
      mesh: m,
      vx: (Math.random() - 0.5) * (isSpark ? 4.5 : 1.8),
      vy: isSpark ? 1.8 + Math.random() * 2.5 : 0.7 + Math.random() * 1.1,
      vz: 4 + Math.random() * 6,
      life: 0,
      maxLife: isSpark ? 0.34 : 0.55,
      isSpark
    });
  }

  update(dt, speedMs) {
    // Scroll road texture
    this.scrollOffset += speedMs * dt;
    this.roadTex.offset.y = (this.scrollOffset * 0.085) % 1;

    // Move highway arches
    for (const arch of this.arches) {
      arch.position.z += speedMs * dt;
      if (arch.position.z > 24) arch.position.z -= 9 * 34;
    }

    // Move scenery props
    for (const s of this.scenery) {
      s.group.position.z += speedMs * dt;
      if (s.group.position.z > 24) s.group.position.z -= 44 * 7.2;
    }

    // Rain animation + storm lightning
    if (this.rain.visible) {
      const pos = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= 34 * dt;
        pos[i + 2] += (speedMs * 0.7 + 12) * dt;
        if (pos[i + 1] < 0) pos[i + 1] = 24;
        if (pos[i + 2] > 14) pos[i + 2] = -80;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;

      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.flashLight.intensity = 4.2;
        this.lightningTimer = 3.5 + Math.random() * 6;
      }
      if (this.flashLight.intensity > 0) {
        this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 16);
      }
    } else {
      this.flashLight.intensity = 0;
    }

    // Sakura petals animation
    if (this.sakura.visible) {
      const pos = this.sakura.geometry.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += Math.sin(this.scrollOffset * 0.05 + i) * 1.4 * dt;
        pos[i + 1] -= 2.4 * dt;
        pos[i + 2] += (speedMs * 0.45 + 4) * dt;
        if (pos[i + 1] < 0) pos[i + 1] = 18;
        if (pos[i + 2] > 14) pos[i + 2] = -80;
      }
      this.sakura.geometry.attributes.position.needsUpdate = true;
    }

    // Update smoke & spark particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += (p.vz + speedMs * 0.4) * dt;
      if (!p.isSpark) {
        const s = 1 + p.life * 3.2;
        p.mesh.scale.set(s, s, s);
      } else {
        p.vy -= 9.8 * dt;
      }
      p.mesh.material.opacity = (1 - p.life / p.maxLife) * (p.isSpark ? 0.95 : 0.42);
    }
  }
}
