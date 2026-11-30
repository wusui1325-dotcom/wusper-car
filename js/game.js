// game.js — Main 3D Driving Engine, Physics, Multi-Touch Controller, Modes, Camera, HUD & Radar
import * as THREE from '../assets/three.module.min.js';
import { CARS, PAINT_COLORS, UNDERGLOW_COLORS, getCarSpec, buildPlayerCar, buildTrafficVehicle } from './cars.js';
import { World, ROAD_WIDTH, LANE_CENTERS, THEME_ORDER } from './world.js';
import { SoundEngine, RADIO_STATIONS } from './audio.js';
import { loadSave, persistSave, checkAchievements, ACHIEVEMENTS, I18N } from './storage.js';

const $ = (id) => document.getElementById(id);
const ACTIONS = ['left', 'right', 'up', 'down', 'drift', 'nitro'];

function vibrate(ms) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    // ignore unsupported environments
  }
}

class WusperCarGame {
  constructor() {
    this.save = loadSave();
    this.sound = new SoundEngine();
    this.sound.setVolumes(this.save.settings.sfxVolume, this.save.settings.bgmVolume);
    this.sound.station = this.save.settings.radioStation;

    this.state = 'menu'; // menu | playing | paused | gameover
    this.camMode = 0; // 0 chase, 1 hood, 2 top
    this.headlightsOn = true;

    // Separate keyboard & touch input states so they never conflict
    this.kbKeys = { left: false, right: false, up: false, down: false, drift: false, nitro: false };
    this.touchKeys = { left: false, right: false, up: false, down: false, drift: false, nitro: false };
    this.mousePointers = new Map(); // pointerId -> action (for non-touch pointer fallback)

    this.hasTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.matchMedia('(pointer: coarse)').matches;

    // Three.js core
    this.renderer = new THREE.WebGLRenderer({ canvas: $('game-canvas'), antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.save.settings.quality === 'high' ? 2 : 1));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 340);

    this.world = new World(this.scene);
    this.world.applyTheme(this.save.selectedTheme);

    // Entities
    this.playerCar = null;
    this.traffic = [];
    this.pickups = [];
    this.checkpoints = [];

    // Shared pickup geometries
    this.coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 14);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.2 });

    this.orbGeo = new THREE.OctahedronGeometry(0.62, 0);
    this.orbMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.5, metalness: 0.6, roughness: 0.1 });

    // Run telemetry
    this.resetRunVars();
    this.rebuildPlayerCar();

    this.radarCanvas = $('radar-canvas');
    this.radarCtx = this.radarCanvas ? this.radarCanvas.getContext('2d') : null;

    this.bindUI();
    this.bindInputs();
    this.updateTouchVisibility();
    this.applyLanguage();
    this.renderGarageUI();

    this.lastTime = performance.now();
    this.menuOrbitAngle = 0;
    window.addEventListener('resize', () => this.onResize());
    requestAnimationFrame((t) => this.loop(t));
  }

  isActive(action) {
    return this.kbKeys[action] || this.touchKeys[action];
  }

  clearAllInputs() {
    for (const a of ACTIONS) {
      this.kbKeys[a] = false;
      this.touchKeys[a] = false;
    }
    this.mousePointers.clear();
    document.querySelectorAll('.tc-btn.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  updateTouchVisibility() {
    const mode = this.save.settings.touchMode || 'auto';
    const show = mode === 'on' || (mode === 'auto' && this.hasTouch);
    document.body.classList.toggle('touch-enabled', show);
    const btn = $('hud-touch-btn');
    if (btn) btn.classList.toggle('active', show);
  }

  t(key) {
    const lang = this.save.settings.lang === 'en' ? 'en' : 'zh';
    return (I18N[lang] && I18N[lang][key]) || key;
  }

  resetRunVars() {
    this.carSpec = getCarSpec(this.save.selectedCar);
    this.mode = this.save.selectedMode;
    this.playerX = 0;
    this.speedKmh = 60;
    this.lateralVel = 0;
    this.yawAngle = 0;
    this.driftAngle = 0;
    this.isDrifting = false;
    this.isNitro = false;
    this.nitro = 100;
    this.shield = this.carSpec.maxShield;
    this.invulnTimer = 0;
    this.shakeTimer = 0;
    this.score = 0;
    this.distanceM = 0;
    this.coinsRun = 0;
    this.nearMisses = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.maxCombo = 1;
    this.driftScore = 0;
    this.activeDriftPts = 0;
    this.topSpeedRun = 0;
    this.timeLeft = this.mode === 'timeattack' ? 45 : 0;
    this.spawnTimer = 0.6;
    this.pickupTimer = 1.0;
    this.particleAccum = 0;
  }

  rebuildPlayerCar() {
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
    }
    const spec = getCarSpec(this.save.selectedCar);
    this.playerCar = buildPlayerCar(spec, this.save.paintColor, this.save.underglowColor);
    this.playerCar.beamGroup.visible = this.headlightsOn;
    this.playerCar.root.position.set(0, 0, 0);
    this.scene.add(this.playerCar.root);
  }

  clearWorldEntities() {
    for (const v of this.traffic) this.scene.remove(v.mesh);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    for (const c of this.checkpoints) this.scene.remove(c.mesh);
    this.traffic = [];
    this.pickups = [];
    this.checkpoints = [];
  }

  startGame() {
    const spec = getCarSpec(this.save.selectedCar);
    if (this.save.selectedMode !== 'cruise' && !this.save.unlockedCars.includes(spec.id)) {
      this.toast(this.save.settings.lang === 'en' ? 'Unlock this car first or use Free Cruise!' : '請先解鎖此車款，或切換至「自由巡航」免費試駕！', '#f43f5e');
      return;
    }

    this.sound.init();
    this.sound.playClick();
    this.clearAllInputs();
    this.clearWorldEntities();
    this.resetRunVars();
    this.rebuildPlayerCar();
    this.world.applyTheme(this.save.selectedTheme);

    this.state = 'playing';
    $('menu-overlay').classList.add('hidden');
    $('pause-overlay').classList.add('hidden');
    $('gameover-overlay').classList.add('hidden');
    $('drift-banner').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('touch-controls').classList.remove('hidden');
    $('hud-time-wrap').classList.toggle('hidden', this.mode !== 'timeattack');
    $('hud-shield-wrap').classList.toggle('hidden', this.mode === 'cruise');
    $('radar-wrap').classList.toggle('hidden', !this.save.settings.showRadar);

    if (this.mode === 'timeattack') {
      this.spawnCheckpoint(-190);
    }
    this.updateTouchVisibility();
    this.updateRadioLabel();
    this.updateShieldUI();
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.clearAllInputs();
    this.sound.updateDriving(0, 0, false, false, false);
    $('drift-banner').classList.add('hidden');
    $('pause-overlay').classList.remove('hidden');
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.lastTime = performance.now();
    $('pause-overlay').classList.add('hidden');
  }

  backToMenu() {
    this.state = 'menu';
    this.clearAllInputs();
    this.clearWorldEntities();
    this.sound.updateDriving(0, 0, false, false, false);
    this.playerCar.root.position.set(0, 0, 0);
    this.playerCar.root.rotation.set(0, 0, 0);
    this.playerCar.bodyGroup.rotation.set(0, 0, 0);
    this.playerCar.flameGroup.visible = false;
    $('hud').classList.add('hidden');
    $('touch-controls').classList.add('hidden');
    $('drift-banner').classList.add('hidden');
    $('pause-overlay').classList.add('hidden');
    $('gameover-overlay').classList.add('hidden');
    $('speed-lines').style.opacity = '0';
    $('menu-overlay').classList.remove('hidden');
    this.renderGarageUI();
  }

  endGame(reason = 'crashed') {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    this.clearAllInputs();
    this.sound.updateDriving(0, 0, false, false, false);
    $('speed-lines').style.opacity = '0';
    $('drift-banner').classList.add('hidden');
    $('touch-controls').classList.add('hidden');

    const finalScore = Math.floor(this.score);
    const distKm = this.distanceM / 1000;
    const bonusCoins = Math.floor(finalScore / 220) + this.coinsRun;

    this.save.coins += bonusCoins;
    this.save.stats.totalRuns += 1;
    this.save.stats.totalDistanceKm = Number((this.save.stats.totalDistanceKm + distKm).toFixed(2));
    this.save.stats.topSpeedKmh = Math.max(this.save.stats.topSpeedKmh, Math.floor(this.topSpeedRun));
    this.save.stats.totalNearMisses += this.nearMisses;
    this.save.stats.bestDriftScore = Math.max(this.save.stats.bestDriftScore, Math.floor(this.driftScore));

    const prevBest = this.save.bestScores[this.mode] || 0;
    const isNewBest = finalScore > prevBest;
    if (isNewBest) this.save.bestScores[this.mode] = finalScore;

    if (finalScore > 0) {
      this.save.leaderboard.push({
        score: finalScore,
        mode: this.mode,
        car: this.carSpec.name,
        dist: distKm.toFixed(2),
        date: new Date().toLocaleDateString()
      });
      this.save.leaderboard.sort((a, b) => b.score - a.score);
      this.save.leaderboard = this.save.leaderboard.slice(0, 8);
    }

    const unlocked = checkAchievements(this.save, {
      topSpeed: this.topSpeedRun,
      nearMisses: this.nearMisses,
      driftScore: this.driftScore,
      maxCombo: this.maxCombo
    });
    persistSave(this.save);

    $('go-reason').textContent = reason === 'timeup' ? this.t('timeUp') : this.t('crashed');
    $('go-score').textContent = finalScore.toLocaleString();
    $('go-newbest').classList.toggle('hidden', !isNewBest);
    $('go-coins').textContent = `+${bonusCoins}`;
    $('go-dist').textContent = `${distKm.toFixed(2)} km`;
    $('go-topspeed').textContent = this.formatSpeed(this.topSpeedRun);
    $('go-nearmiss').textContent = String(this.nearMisses);
    $('go-drift').textContent = Math.floor(this.driftScore).toLocaleString();

    const achBox = $('go-achievements');
    if (unlocked.length) {
      achBox.classList.remove('hidden');
      achBox.innerHTML = unlocked
        .map((a) => `<span class="ach-pill">${a.icon} ${this.save.settings.lang === 'en' ? a.en : a.zh}</span>`)
        .join('');
    } else {
      achBox.classList.add('hidden');
    }

    $('gameover-overlay').classList.remove('hidden');
  }

  formatSpeed(kmh) {
    if (this.save.settings.unit === 'mph') {
      return `${Math.round(kmh * 0.621371)} mph`;
    }
    return `${Math.round(kmh)} km/h`;
  }

  toast(msg, color = '#38bdf8') {
    const host = $('toast-container');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.style.borderColor = color;
    el.style.color = color;
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => el.remove(), 1450);
  }

  spawnTraffic() {
    const laneIdx = Math.floor(Math.random() * LANE_CENTERS.length);
    const laneX = LANE_CENTERS[laneIdx];
    for (const v of this.traffic) {
      if (Math.abs(v.mesh.position.x - laneX) < 2.2 && v.mesh.position.z < -150) return;
    }
    const r = Math.random();
    const type = r < 0.18 ? 'truck' : r < 0.36 ? 'taxi' : 'sedan';
    const veh = buildTrafficVehicle(type);
    const laneSpeed = laneIdx < 2 ? 75 + Math.random() * 40 : 105 + Math.random() * 45;
    veh.mesh.position.set(laneX, 0, -210 - Math.random() * 40);
    this.scene.add(veh.mesh);
    this.traffic.push({
      ...veh,
      speedKmh: laneSpeed,
      nearMissed: false,
      laneIdx
    });
  }

  spawnPickup() {
    const laneX = LANE_CENTERS[Math.floor(Math.random() * LANE_CENTERS.length)];
    const isOrb = Math.random() < 0.32;
    const mesh = new THREE.Mesh(isOrb ? this.orbGeo : this.coinGeo, isOrb ? this.orbMat : this.coinMat);
    mesh.position.set(laneX, 0.95, -205);
    this.scene.add(mesh);
    this.pickups.push({ mesh, type: isOrb ? 'nitro' : 'coin' });
  }

  spawnCheckpoint(zPos = -220) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), mat);
    left.position.set(-ROAD_WIDTH / 2 + 0.5, 3.5, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 0.6), mat);
    right.position.set(ROAD_WIDTH / 2 - 0.5, 3.5, 0);
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH - 1, 1.4), mat);
    beam.position.set(0, 6.2, 0);
    g.add(left, right, beam);
    g.position.set(0, 0, zPos);
    this.scene.add(g);
    this.checkpoints.push({ mesh: g, passed: false });
  }

  updateShieldUI() {
    const el = $('hud-shield-bars');
    if (!el) return;
    let html = '';
    for (let i = 0; i < this.carSpec.maxShield; i++) {
      html += `<span class="shield-pip ${i < this.shield ? 'active' : ''}"></span>`;
    }
    el.innerHTML = html;
  }

  updateRadioLabel() {
    const st = RADIO_STATIONS[this.sound.station];
    const btn = $('hud-radio-btn');
    if (btn) {
      btn.textContent = st.id === 0 ? '🔇 OFF' : `📻 ${this.save.settings.lang === 'en' ? st.name : st.zh}`;
    }
  }

  stepPlaying(dt) {
    if (this.mode === 'timeattack') {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endGame('timeup');
        return;
      }
    }

    const inpLeft = this.isActive('left');
    const inpRight = this.isActive('right');
    const inpDown = this.isActive('down');
    const inpUp = this.isActive('up') || (this.save.settings.autoGas && !inpDown);
    const inpDrift = this.isActive('drift');
    const inpNitro = this.isActive('nitro');

    // Nitro logic
    const wantsNitro = inpNitro && this.nitro > 4 && this.speedKmh > 60;
    this.isNitro = wantsNitro;
    if (this.isNitro) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + (this.isDrifting ? 14 : 4.5) * dt);
    }

    // Longitudinal acceleration
    const maxSpd = this.carSpec.topSpeed * (this.isNitro ? 1.24 : 1.0);
    const baseAccel = 72 * this.carSpec.accel * (this.isNitro ? 1.85 : 1.0);
    if (inpUp || this.isNitro) {
      this.speedKmh += baseAccel * dt * (1 - (this.speedKmh / (maxSpd * 1.18)) * 0.65);
    } else if (inpDown) {
      this.speedKmh -= 155 * dt;
    } else {
      const coastTarget = 85;
      if (this.speedKmh > coastTarget) this.speedKmh -= 28 * dt;
      else this.speedKmh += 18 * dt;
    }
    this.speedKmh = THREE.MathUtils.clamp(this.speedKmh, 28, maxSpd);
    if (this.speedKmh > this.topSpeedRun) this.topSpeedRun = this.speedKmh;

    const speedMs = this.speedKmh / 3.6;
    const speedRatio = this.speedKmh / this.carSpec.topSpeed;

    // Steering + Drift physics
    const steerInput = (inpRight ? 1 : 0) - (inpLeft ? 1 : 0);
    this.isDrifting = inpDrift && Math.abs(steerInput) > 0 && this.speedKmh > 75;

    const steerRate = (13.5 + speedRatio * 5.5) * this.carSpec.handling * (this.isDrifting ? 1.28 : 1.0);
    const targetLatVel = steerInput * steerRate;
    const latLerp = this.isDrifting ? 4.2 : 10.5;
    this.lateralVel = THREE.MathUtils.lerp(this.lateralVel, targetLatVel, Math.min(1, dt * latLerp));
    this.playerX += this.lateralVel * dt;

    // Road edge clamp & guardrail sparks
    const maxOffset = ROAD_WIDTH / 2 - this.playerCar.halfWidth - 0.35;
    if (Math.abs(this.playerX) > maxOffset) {
      this.playerX = Math.sign(this.playerX) * maxOffset;
      this.lateralVel *= -0.25;
      this.world.spawnParticle(this.playerX + Math.sign(this.playerX) * 1.0, 0.4, 0, 'spark');
    }

    // Drift yaw & live banner
    const targetDrift = this.isDrifting ? -steerInput * 0.38 : -steerInput * 0.11;
    this.driftAngle = THREE.MathUtils.lerp(this.driftAngle, targetDrift, Math.min(1, dt * 7.5));

    const driftBanner = $('drift-banner');
    if (this.isDrifting) {
      const gained = speedMs * 2.4 * this.carSpec.driftBonus * dt * (this.mode === 'drift' ? 2.2 : 1.0);
      this.activeDriftPts += gained;
      this.driftScore += gained;
      this.score += gained * this.combo;

      if (this.activeDriftPts > 20) {
        driftBanner.textContent = `💨 DRIFT +${Math.floor(this.activeDriftPts)}`;
        driftBanner.classList.remove('hidden');
      }

      this.particleAccum += dt;
      if (this.particleAccum > 0.036) {
        this.particleAccum = 0;
        this.world.spawnParticle(this.playerX - 0.75, 0.22, 1.5, 'smoke');
        this.world.spawnParticle(this.playerX + 0.75, 0.22, 1.5, 'smoke');
        if (Math.random() < 0.45) {
          this.world.spawnParticle(this.playerX + (Math.random() - 0.5) * 1.4, 0.2, 1.7, 'spark');
        }
      }
    } else {
      driftBanner.classList.add('hidden');
      if (this.activeDriftPts > 80) {
        this.toast(`💨 DRIFT +${Math.floor(this.activeDriftPts)}`, '#f59e0b');
      }
      this.activeDriftPts = 0;
    }

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // Distance & base score
    this.distanceM += speedMs * dt;
    this.score += speedMs * dt * (this.mode === 'drift' ? 0.5 : 1.15) * this.combo;

    // Animate player car visuals
    this.playerCar.root.position.x = this.playerX;
    this.playerCar.root.rotation.y = this.driftAngle;
    this.playerCar.bodyGroup.rotation.z = THREE.MathUtils.lerp(this.playerCar.bodyGroup.rotation.z, -steerInput * 0.065, dt * 8);
    this.playerCar.bodyGroup.rotation.x = THREE.MathUtils.lerp(
      this.playerCar.bodyGroup.rotation.x,
      inpDown ? 0.045 : this.isNitro ? -0.04 : 0,
      dt * 8
    );
    this.playerCar.tailMat.emissiveIntensity = inpDown ? 3.8 : 1.4;
    this.playerCar.flameGroup.visible = this.isNitro;
    if (this.isNitro) {
      const fScale = 0.85 + Math.random() * 0.5;
      this.playerCar.flames.forEach((f) => f.scale.set(1, fScale, 1));
    }

    for (const w of this.playerCar.wheels) w.rotation.x -= speedMs * dt * 2.2;
    for (const fp of this.playerCar.frontPivots) fp.rotation.y = -steerInput * 0.32;

    if (this.invulnTimer > 0) {
      this.invulnTimer -= dt;
      this.playerCar.bodyGroup.visible = Math.floor(this.invulnTimer * 16) % 2 === 0;
    } else {
      this.playerCar.bodyGroup.visible = true;
    }

    this.world.update(dt, speedMs);

    // Spawn traffic
    const trafficInterval = this.mode === 'cruise' ? 1.55 : this.mode === 'drift' ? 1.2 : Math.max(0.42, 1.05 - this.distanceM * 0.00008);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = trafficInterval * (0.75 + Math.random() * 0.5);
      this.spawnTraffic();
    }

    // Spawn pickups
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0) {
      this.pickupTimer = 1.6 + Math.random() * 1.4;
      this.spawnPickup();
    }

    // Update traffic & collisions / near-misses
    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const v = this.traffic[i];
      const relSpeedMs = (this.speedKmh - v.speedKmh) / 3.6;
      v.mesh.position.z += relSpeedMs * dt;

      if (v.mesh.position.z > 26 || v.mesh.position.z < -280) {
        this.scene.remove(v.mesh);
        this.traffic.splice(i, 1);
        continue;
      }

      const dx = Math.abs(v.mesh.position.x - this.playerX);
      const dz = Math.abs(v.mesh.position.z);
      const hitX = v.halfWidth + this.playerCar.halfWidth - 0.25;
      const hitZ = v.halfLength + this.playerCar.halfLength - 0.35;

      if (dx < hitX && dz < hitZ) {
        if (this.mode === 'cruise') {
          this.playerX += (this.playerX < v.mesh.position.x ? -1 : 1) * 1.4;
          this.speedKmh = Math.max(55, this.speedKmh * 0.72);
          this.shakeTimer = 0.22;
          this.sound.playCrash();
          vibrate(35);
        } else if (this.invulnTimer <= 0) {
          this.shield -= 1;
          this.updateShieldUI();
          this.sound.playCrash();
          vibrate([45, 30, 70]);
          this.shakeTimer = 0.42;
          this.combo = 1;
          this.comboTimer = 0;
          for (let k = 0; k < 10; k++) {
            this.world.spawnParticle(this.playerX, 0.8, -1.2, 'spark');
          }
          if (this.shield <= 0) {
            this.endGame('crashed');
            return;
          } else {
            this.invulnTimer = 2.0;
            this.speedKmh = Math.max(60, this.speedKmh * 0.55);
            this.toast(this.save.settings.lang === 'en' ? '⚠️ SHIELD HIT!' : '⚠️ 護盾受損！', '#f43f5e');
          }
        }
      } else if (!v.nearMissed && v.mesh.position.z > 1.5 && dx < hitX + 1.45 && this.speedKmh > 105) {
        v.nearMissed = true;
        this.nearMisses += 1;
        this.combo = Math.min(10, this.combo + 1);
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.comboTimer = 4.2;
        const pts = 150 * this.combo;
        this.score += pts;
        this.nitro = Math.min(100, this.nitro + 12);
        this.sound.playNearMiss(this.combo);
        vibrate(18);
        this.toast(`⚡ NEAR MISS +${pts} (x${this.combo})`, '#38bdf8');
      }
    }

    // Update pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.mesh.position.z += speedMs * dt;
      p.mesh.rotation.y += dt * 3.2;

      if (p.mesh.position.z > 16) {
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
        continue;
      }

      if (Math.abs(p.mesh.position.x - this.playerX) < 1.8 && Math.abs(p.mesh.position.z) < 2.6) {
        if (p.type === 'coin') {
          this.coinsRun += 10;
          this.score += 100 * this.combo;
          this.sound.playCoin();
          this.toast('🪙 +10', '#facc15');
        } else {
          this.nitro = Math.min(100, this.nitro + 38);
          this.sound.playCoin();
          this.toast('⚡ NITRO +38%', '#38bdf8');
        }
        vibrate(14);
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }

    // Update Time Attack Checkpoints
    if (this.mode === 'timeattack') {
      for (let i = this.checkpoints.length - 1; i >= 0; i--) {
        const cp = this.checkpoints[i];
        cp.mesh.position.z += speedMs * dt;
        if (!cp.passed && cp.mesh.position.z > 0) {
          cp.passed = true;
          this.timeLeft += 15;
          this.score += 500;
          this.sound.playCheckpoint();
          vibrate(28);
          this.toast('🏁 CHECKPOINT +15s!', '#22c55e');
          this.spawnCheckpoint(-230);
        }
        if (cp.mesh.position.z > 20) {
          this.scene.remove(cp.mesh);
          this.checkpoints.splice(i, 1);
        }
      }
    }

    // Camera positioning & FOV warp
    const targetFov = this.isNitro ? 78 : 60 + speedRatio * 10;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
    this.camera.updateProjectionMatrix();

    let shakeX = 0, shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      shakeX = (Math.random() - 0.5) * 0.45;
      shakeY = (Math.random() - 0.5) * 0.35;
    } else if (this.isNitro) {
      shakeX = (Math.random() - 0.5) * 0.08;
      shakeY = (Math.random() - 0.5) * 0.06;
    }

    if (this.camMode === 0) {
      this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, this.playerX * 0.78, Math.min(1, dt * 7)) + shakeX;
      this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, 3.6, dt * 6) + shakeY;
      this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, this.isNitro ? 8.4 : 7.6, dt * 6);
      this.camera.lookAt(this.playerX * 0.55, 1.2, -16);
    } else if (this.camMode === 1) {
      this.camera.position.set(this.playerX + shakeX * 0.4, 1.38 + shakeY * 0.4, -0.9);
      this.camera.lookAt(this.playerX, 1.15, -35);
    } else {
      this.camera.position.set(this.playerX * 0.45 + shakeX, 14.5 + shakeY, 9.5);
      this.camera.lookAt(this.playerX * 0.4, 0, -14);
    }

    const slOpacity = this.isNitro ? 0.65 : Math.max(0, (speedRatio - 0.72) * 1.4);
    $('speed-lines').style.opacity = slOpacity.toFixed(2);

    const gear = Math.min(6, Math.max(1, Math.floor(this.speedKmh / 52) + 1));
    const gearFloor = (gear - 1) * 52;
    const rpmRatio = THREE.MathUtils.clamp((this.speedKmh - gearFloor) / 55, 0.15, 1.0);
    this.sound.updateDriving(speedRatio, rpmRatio, this.isDrifting, this.isNitro, true);

    const displaySpd = this.save.settings.unit === 'mph' ? Math.round(this.speedKmh * 0.621371) : Math.round(this.speedKmh);
    $('hud-speed').textContent = String(displaySpd);
    $('hud-unit').textContent = this.save.settings.unit === 'mph' ? 'MPH' : 'KM/H';
    $('hud-gear').textContent = `G${gear}`;
    $('hud-rpm-fill').style.width = `${Math.round(rpmRatio * 100)}%`;
    $('hud-nitro-fill').style.width = `${Math.round(this.nitro)}%`;
    $('hud-score').textContent = Math.floor(this.score).toLocaleString();
    $('hud-dist').textContent = `${(this.distanceM / 1000).toFixed(2)} km`;
    $('hud-coins').textContent = String(this.save.coins + this.coinsRun);
    if (this.mode === 'timeattack') {
      $('hud-time').textContent = `${this.timeLeft.toFixed(1)}s`;
      $('hud-time').style.color = this.timeLeft < 10 ? '#f43f5e' : '#22c55e';
    }
    const comboEl = $('hud-combo');
    if (this.combo > 1) {
      comboEl.textContent = `x${this.combo}`;
      comboEl.classList.remove('hidden');
    } else {
      comboEl.classList.add('hidden');
    }

    if (this.save.settings.showRadar && this.radarCtx) {
      this.drawRadar();
    }
  }

  drawRadar() {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const lx = (w / 4) * i;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
      ctx.stroke();
    }

    for (const v of this.traffic) {
      if (v.mesh.position.z > 12 || v.mesh.position.z < -160) continue;
      const rx = ((v.mesh.position.x + ROAD_WIDTH / 2) / ROAD_WIDTH) * w;
      const ry = h - 18 + (v.mesh.position.z / 160) * (h - 24);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(rx - 4, ry - 6, 8, 12);
    }

    for (const p of this.pickups) {
      if (p.mesh.position.z > 8 || p.mesh.position.z < -160) continue;
      const rx = ((p.mesh.position.x + ROAD_WIDTH / 2) / ROAD_WIDTH) * w;
      const ry = h - 18 + (p.mesh.position.z / 160) * (h - 24);
      ctx.fillStyle = p.type === 'coin' ? '#facc15' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(rx, ry, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = ((this.playerX + ROAD_WIDTH / 2) / ROAD_WIDTH) * w;
    ctx.fillStyle = '#22d3ee';
    ctx.beginPath();
    ctx.moveTo(px, h - 26);
    ctx.lineTo(px - 5, h - 12);
    ctx.lineTo(px + 5, h - 12);
    ctx.closePath();
    ctx.fill();
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.state === 'playing') {
      this.stepPlaying(dt);
    } else if (this.state === 'menu') {
      this.menuOrbitAngle += dt * 0.36;
      this.world.update(dt, 14);
      for (const w of this.playerCar.wheels) w.rotation.x -= dt * 10;
      const radius = 8.4;
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(Math.sin(this.menuOrbitAngle) * radius, 3.1, Math.cos(this.menuOrbitAngle) * radius);
      this.camera.lookAt(0, 0.85, 0);
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this.loop(t));
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  cycleCamera() {
    this.camMode = (this.camMode + 1) % 3;
    const keys = ['cam_chase', 'cam_hood', 'cam_top'];
    this.toast(`🎥 ${this.t(keys[this.camMode])}`, '#a855f7');
  }

  cycleTheme() {
    const idx = (THEME_ORDER.indexOf(this.save.selectedTheme) + 1) % THEME_ORDER.length;
    this.save.selectedTheme = THEME_ORDER[idx];
    persistSave(this.save);
    this.world.applyTheme(this.save.selectedTheme);
    this.toast(`🌆 ${this.t('theme_' + this.save.selectedTheme)}`, '#f59e0b');
  }

  toggleHeadlights() {
    this.headlightsOn = !this.headlightsOn;
    if (this.playerCar) this.playerCar.beamGroup.visible = this.headlightsOn;
    this.toast(this.headlightsOn ? '💡 Headlights ON' : '💡 Headlights OFF', '#fef08a');
  }

  bindInputs() {
    const setKb = (code, pressed) => {
      if (code === 'ArrowLeft' || code === 'KeyA') this.kbKeys.left = pressed;
      if (code === 'ArrowRight' || code === 'KeyD') this.kbKeys.right = pressed;
      if (code === 'ArrowUp' || code === 'KeyW') this.kbKeys.up = pressed;
      if (code === 'ArrowDown' || code === 'KeyS') this.kbKeys.down = pressed;
      if (code === 'Space') this.kbKeys.drift = pressed;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.kbKeys.nitro = pressed;
    };

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      setKb(e.code, true);
      if (e.repeat) return;

      if (this.state === 'playing') {
        if (e.code === 'KeyC') this.cycleCamera();
        if (e.code === 'KeyT') this.cycleTheme();
        if (e.code === 'KeyL') this.toggleHeadlights();
        if (e.code === 'KeyH') { this.sound.init(); this.sound.playHorn(); }
        if (e.code === 'KeyM') {
          this.sound.init();
          const st = this.sound.cycleStation();
          this.save.settings.radioStation = st.id;
          persistSave(this.save);
          this.updateRadioLabel();
          this.toast(`📻 ${this.save.settings.lang === 'en' ? st.name : st.zh}`, '#38bdf8');
        }
        if (e.code === 'Escape' || e.code === 'KeyP') this.pauseGame();
      } else if (this.state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        this.resumeGame();
      }
    });

    window.addEventListener('keyup', (e) => setKb(e.code, false));

    // Reset stuck inputs if user switches app / loses focus
    window.addEventListener('blur', () => this.clearAllInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clearAllInputs();
    });

    // Auto-enable touch controls the instant any touch event occurs
    window.addEventListener('touchstart', () => {
      if (!this.hasTouch) {
        this.hasTouch = true;
        this.updateTouchVisibility();
      }
    }, { passive: true, once: true });

    // Multi-Touch Engine for #touch-controls (supports simultaneous fingers + smooth Left/Right thumb slide!)
    const tcButtons = Array.from(document.querySelectorAll('#touch-controls .tc-btn'));
    const steerPad = $('tc-steer-pad');
    const pedalPad = $('tc-pedal-pad');

    const syncTouchStateFromTouches = (touchList) => {
      const next = { left: false, right: false, up: false, down: false, drift: false, nitro: false };
      const SLOP = 14; // generous hit-slop px around each button

      const steerRect = steerPad ? steerPad.getBoundingClientRect() : null;
      const btnRects = tcButtons.map((el) => ({
        el,
        action: el.dataset.action,
        rect: el.getBoundingClientRect()
      }));

      for (let i = 0; i < touchList.length; i++) {
        const t = touchList[i];
        const x = t.clientX;
        const y = t.clientY;

        // Smooth thumb-slide steering across the entire Left/Right pad
        if (steerRect && x >= steerRect.left - SLOP && x <= steerRect.right + SLOP && y >= steerRect.top - SLOP && y <= steerRect.bottom + SLOP) {
          const midX = (steerRect.left + steerRect.right) * 0.5;
          if (x < midX) next.left = true;
          else next.right = true;
          continue;
        }

        // Hit-test pedal buttons (Gas / Brake / Drift / Nitro)
        for (const b of btnRects) {
          if (b.action === 'left' || b.action === 'right') continue;
          const r = b.rect;
          if (x >= r.left - SLOP && x <= r.right + SLOP && y >= r.top - SLOP && y <= r.bottom + SLOP) {
            next[b.action] = true;
          }
        }
      }

      // Include any active mouse pointers (for desktop testing of touch overlay)
      for (const act of this.mousePointers.values()) {
        next[act] = true;
      }

      for (const a of ACTIONS) {
        if (next[a] && !this.touchKeys[a]) vibrate(12);
        this.touchKeys[a] = next[a];
      }
      for (const b of btnRects) {
        b.el.classList.toggle('pressed', !!next[b.action]);
      }
    };

    const handleTouch = (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.sound.init();
      syncTouchStateFromTouches(e.touches);
    };

    [steerPad, pedalPad].forEach((pad) => {
      if (!pad) return;
      pad.addEventListener('touchstart', handleTouch, { passive: false });
      pad.addEventListener('touchmove', handleTouch, { passive: false });
      pad.addEventListener('touchend', handleTouch, { passive: false });
      pad.addEventListener('touchcancel', handleTouch, { passive: false });
      pad.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // Non-touch pointer fallback (mouse / pen) on touch buttons
    tcButtons.forEach((btn) => {
      const action = btn.dataset.action;
      btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') return; // handled by TouchEvents above
        e.preventDefault();
        this.sound.init();
        try { btn.setPointerCapture(e.pointerId); } catch {}
        this.mousePointers.set(e.pointerId, action);
        this.touchKeys[action] = true;
        btn.classList.add('pressed');
      });
      const releaseMouse = (e) => {
        if (e.pointerType === 'touch') return;
        this.mousePointers.delete(e.pointerId);
        const stillHeld = Array.from(this.mousePointers.values()).includes(action);
        this.touchKeys[action] = stillHeld;
        btn.classList.toggle('pressed', stillHeld);
      };
      btn.addEventListener('pointerup', releaseMouse);
      btn.addEventListener('pointercancel', releaseMouse);
    });
  }

  bindUI() {
    $('btn-play').addEventListener('click', () => this.startGame());
    $('btn-resume').addEventListener('click', () => this.resumeGame());
    $('btn-restart').addEventListener('click', () => this.startGame());
    $('btn-pause-menu').addEventListener('click', () => this.backToMenu());
    $('btn-go-retry').addEventListener('click', () => this.startGame());
    $('btn-go-menu').addEventListener('click', () => this.backToMenu());

    $('hud-pause-btn').addEventListener('click', () => this.pauseGame());
    $('hud-cam-btn').addEventListener('click', () => this.cycleCamera());
    $('hud-theme-btn').addEventListener('click', () => this.cycleTheme());
    $('hud-horn-btn').addEventListener('click', () => { this.sound.init(); this.sound.playHorn(); });
    $('hud-touch-btn').addEventListener('click', () => {
      const currentlyOn = document.body.classList.contains('touch-enabled');
      this.save.settings.touchMode = currentlyOn ? 'off' : 'on';
      persistSave(this.save);
      this.updateTouchVisibility();
      this.toast(currentlyOn ? '🎮 觸控按鍵：關閉' : '🎮 觸控按鍵：開啟', '#38bdf8');
    });
    $('hud-radio-btn').addEventListener('click', () => {
      this.sound.init();
      const st = this.sound.cycleStation();
      this.save.settings.radioStation = st.id;
      persistSave(this.save);
      this.updateRadioLabel();
    });

    $('btn-lang').addEventListener('click', () => {
      this.save.settings.lang = this.save.settings.lang === 'zh' ? 'en' : 'zh';
      persistSave(this.save);
      this.applyLanguage();
      this.renderGarageUI();
    });

    $('btn-records').addEventListener('click', () => {
      this.renderRecordsModal();
      $('records-modal').classList.remove('hidden');
    });
    $('btn-close-records').addEventListener('click', () => $('records-modal').classList.add('hidden'));

    $('btn-settings').addEventListener('click', () => {
      this.syncSettingsUI();
      $('settings-modal').classList.remove('hidden');
    });
    $('btn-close-settings').addEventListener('click', () => $('settings-modal').classList.add('hidden'));

    $('set-sfx').addEventListener('input', (e) => {
      this.save.settings.sfxVolume = parseFloat(e.target.value);
      this.sound.setVolumes(this.save.settings.sfxVolume, this.save.settings.bgmVolume);
      persistSave(this.save);
    });
    $('set-bgm').addEventListener('input', (e) => {
      this.save.settings.bgmVolume = parseFloat(e.target.value);
      this.sound.setVolumes(this.save.settings.sfxVolume, this.save.settings.bgmVolume);
      persistSave(this.save);
    });
    $('set-unit').addEventListener('change', (e) => {
      this.save.settings.unit = e.target.value;
      persistSave(this.save);
    });
    $('set-quality').addEventListener('change', (e) => {
      this.save.settings.quality = e.target.value;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, e.target.value === 'high' ? 2 : 1));
      persistSave(this.save);
    });
    $('set-touch').addEventListener('change', (e) => {
      this.save.settings.touchMode = e.target.value;
      persistSave(this.save);
      this.updateTouchVisibility();
    });
    $('set-autogas').addEventListener('change', (e) => {
      this.save.settings.autoGas = e.target.checked;
      persistSave(this.save);
    });
    $('set-radar').addEventListener('change', (e) => {
      this.save.settings.showRadar = e.target.checked;
      persistSave(this.save);
    });
  }

  syncSettingsUI() {
    $('set-sfx').value = String(this.save.settings.sfxVolume);
    $('set-bgm').value = String(this.save.settings.bgmVolume);
    $('set-unit').value = this.save.settings.unit;
    $('set-quality').value = this.save.settings.quality;
    $('set-touch').value = this.save.settings.touchMode || 'auto';
    $('set-autogas').checked = !!this.save.settings.autoGas;
    $('set-radar').checked = this.save.settings.showRadar;
  }

  applyLanguage() {
    $('btn-lang').textContent = this.save.settings.lang === 'zh' ? 'EN' : '繁中';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      el.textContent = this.t(k);
    });
  }

  renderGarageUI() {
    $('menu-coins').textContent = this.save.coins.toLocaleString();

    const modes = ['endless', 'timeattack', 'drift', 'cruise'];
    const modeIcons = { endless: '🛣️', timeattack: '⏱️', drift: '💨', cruise: '🌆' };
    $('mode-list').innerHTML = modes
      .map((m) => `
        <button class="mode-card ${this.save.selectedMode === m ? 'active' : ''}" data-mode="${m}">
          <div class="mode-top"><span>${modeIcons[m]} ${this.t('mode_' + m)}</span><span class="mode-best">★ ${(this.save.bestScores[m] || 0).toLocaleString()}</span></div>
          <div class="mode-desc">${this.t('mode_' + m + '_desc')}</div>
        </button>
      `).join('');

    $('mode-list').querySelectorAll('.mode-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.selectedMode = btn.dataset.mode;
        persistSave(this.save);
        this.renderGarageUI();
      });
    });

    $('theme-list').innerHTML = THEME_ORDER
      .map((th) => `<button class="pill-btn ${this.save.selectedTheme === th ? 'active' : ''}" data-theme="${th}">${this.t('theme_' + th)}</button>`)
      .join('');
    $('theme-list').querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.selectedTheme = btn.dataset.theme;
        persistSave(this.save);
        this.world.applyTheme(this.save.selectedTheme);
        this.renderGarageUI();
      });
    });

    const lang = this.save.settings.lang;
    $('car-list').innerHTML = CARS.map((c) => {
      const owned = this.save.unlockedCars.includes(c.id);
      const active = this.save.selectedCar === c.id;
      const badge = active ? this.t('selected') : owned ? this.t('unlocked') : `🪙 ${c.cost}`;
      return `
        <button class="car-card ${active ? 'active' : ''} ${!owned ? 'locked' : ''}" data-car="${c.id}">
          <div class="car-name">${c.name}</div>
          <div class="car-tag">${lang === 'en' ? c.tagEn : c.tagZh}</div>
          <div class="car-badge">${badge}</div>
        </button>
      `;
    }).join('');

    $('car-list').querySelectorAll('.car-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const car = getCarSpec(btn.dataset.car);
        const owned = this.save.unlockedCars.includes(car.id);
        if (!owned && this.save.selectedCar === car.id && this.save.coins >= car.cost) {
          this.save.coins -= car.cost;
          this.save.unlockedCars.push(car.id);
          checkAchievements(this.save);
          this.sound.init();
          this.sound.playCheckpoint();
          this.toast(`🏎️ ${car.name} ${this.t('unlocked')}!`, '#22c55e');
        }
        this.save.selectedCar = car.id;
        persistSave(this.save);
        this.rebuildPlayerCar();
        this.renderGarageUI();
      });
    });

    const cur = getCarSpec(this.save.selectedCar);
    const owned = this.save.unlockedCars.includes(cur.id);
    $('car-stats').innerHTML = `
      <div class="stat-row"><span>${this.t('speed')}</span><div class="bar"><div style="width:${cur.stats.speed}%"></div></div></div>
      <div class="stat-row"><span>${this.t('accel')}</span><div class="bar"><div style="width:${cur.stats.accel}%"></div></div></div>
      <div class="stat-row"><span>${this.t('handling')}</span><div class="bar"><div style="width:${cur.stats.handling}%"></div></div></div>
      <div class="stat-row"><span>${this.t('shield')}</span><div class="bar"><div style="width:${cur.stats.shield}%"></div></div></div>
      ${!owned ? `<button id="btn-unlock-car" class="unlock-btn">${this.t('unlock')} ${cur.name} (🪙 ${cur.cost})</button>` : ''}
    `;

    const unlockBtn = $('btn-unlock-car');
    if (unlockBtn) {
      unlockBtn.addEventListener('click', () => {
        if (this.save.coins >= cur.cost) {
          this.save.coins -= cur.cost;
          this.save.unlockedCars.push(cur.id);
          checkAchievements(this.save);
          persistSave(this.save);
          this.sound.init();
          this.sound.playCheckpoint();
          this.renderGarageUI();
        } else {
          this.toast(lang === 'en' ? 'Not enough coins!' : '金幣不足！去跑幾趟賺金幣吧', '#f43f5e');
        }
      });
    }

    $('paint-swatches').innerHTML = PAINT_COLORS.map((p) =>
      `<button class="swatch ${this.save.paintColor === p.hex ? 'active' : ''}" style="background:${p.hex}" title="${p.name}" data-hex="${p.hex}"></button>`
    ).join('');
    $('paint-swatches').querySelectorAll('.swatch').forEach((b) => {
      b.addEventListener('click', () => {
        this.save.paintColor = b.dataset.hex;
        persistSave(this.save);
        this.rebuildPlayerCar();
        this.renderGarageUI();
      });
    });

    $('glow-swatches').innerHTML = UNDERGLOW_COLORS.map((p) =>
      `<button class="swatch ${this.save.underglowColor === p.hex ? 'active' : ''}" style="background:${p.hex === '#000000' ? 'linear-gradient(135deg,#1e293b,#0f172a)' : p.hex}" title="${p.name}" data-hex="${p.hex}"></button>`
    ).join('');
    $('glow-swatches').querySelectorAll('.swatch').forEach((b) => {
      b.addEventListener('click', () => {
        this.save.underglowColor = b.dataset.hex;
        persistSave(this.save);
        this.rebuildPlayerCar();
        this.renderGarageUI();
      });
    });
  }

  renderRecordsModal() {
    const lang = this.save.settings.lang;
    const s = this.save.stats;
    $('records-summary').innerHTML = `
      <div class="rec-kpi"><strong>${s.totalRuns}</strong><span>${lang === 'en' ? 'Runs' : '總場次'}</span></div>
      <div class="rec-kpi"><strong>${s.totalDistanceKm.toFixed(1)} km</strong><span>${lang === 'en' ? 'Distance' : '總里程'}</span></div>
      <div class="rec-kpi"><strong>${this.formatSpeed(s.topSpeedKmh)}</strong><span>${lang === 'en' ? 'Top Speed' : '最高時速'}</span></div>
      <div class="rec-kpi"><strong>${s.totalNearMisses}</strong><span>${lang === 'en' ? 'Near Misses' : '總擦身次數'}</span></div>
    `;

    $('ach-grid').innerHTML = ACHIEVEMENTS.map((a) => {
      const done = this.save.achievements.includes(a.id);
      return `
        <div class="ach-card ${done ? 'done' : ''}">
          <div class="ach-icon">${a.icon}</div>
          <div>
            <div class="ach-title">${lang === 'en' ? a.en : a.zh}</div>
            <div class="ach-desc">${lang === 'en' ? a.descEn : a.descZh}</div>
          </div>
        </div>
      `;
    }).join('');

    const lb = this.save.leaderboard;
    $('lb-list').innerHTML = lb.length
      ? lb.map((r, i) => `<div class="lb-row"><span>#${i + 1} ${r.car}</span><span>${this.t('mode_' + r.mode)}</span><strong>${r.score.toLocaleString()}</strong></div>`).join('')
      : `<div class="lb-empty">${lang === 'en' ? 'No runs recorded yet.' : '尚無行駛紀錄，快出發創造紀錄！'}</div>`;
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new WusperCarGame();
});
