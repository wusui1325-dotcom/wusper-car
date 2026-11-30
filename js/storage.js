// storage.js — Persistent local profile, coins, unlocks, achievements, settings & i18n

const STORAGE_KEY = 'wusper_car_save_v1';

export const ACHIEVEMENTS = [
  { id: 'first_drive', icon: '🏁', zh: '初出茅廬', en: 'First Ignition', descZh: '完成第一趟駕駛', descEn: 'Complete your first run' },
  { id: 'speed_300', icon: '⚡', zh: '破風 300', en: '300 Club', descZh: '極速突破 300 km/h', descEn: 'Reach 300 km/h' },
  { id: 'near_miss_10', icon: '🔥', zh: '擦身狂魔', en: 'Close Call Master', descZh: '單場完成 10 次擦身而過', descEn: '10 near misses in one run' },
  { id: 'drift_king', icon: '💨', zh: '秋名山車神', en: 'Drift King', descZh: '單場甩尾分數超過 3,000', descEn: 'Score 3,000+ drift points in one run' },
  { id: 'distance_5km', icon: '🛣️', zh: '公路旅人', en: 'Highway Nomad', descZh: '累積行駛 10 公里', descEn: 'Drive 10 km total' },
  { id: 'rich_driver', icon: '🪙', zh: '黃金車庫', en: 'Garage Tycoon', descZh: '擁有超過 500 金幣', descEn: 'Hold 500+ coins' },
  { id: 'collector', icon: '🏎️', zh: '全車制霸', en: 'Full Garage', descZh: '解鎖所有車款', descEn: 'Unlock all 4 vehicles' },
  { id: 'combo_5', icon: '💥', zh: '連擊風暴', en: 'Combo Storm', descZh: '達成 x5 以上連擊倍率', descEn: 'Reach a x5 combo multiplier' }
];

export const DEFAULT_SAVE = {
  coins: 150,
  unlockedCars: ['ae86', 'gtr35'],
  selectedCar: 'ae86',
  selectedMode: 'endless',
  selectedTheme: 'neon',
  paintColor: '#06b6d4',
  underglowColor: '#38bdf8',
  bestScores: { endless: 0, timeattack: 0, drift: 0, cruise: 0 },
  leaderboard: [],
  stats: {
    totalRuns: 0,
    totalDistanceKm: 0,
    topSpeedKmh: 0,
    totalNearMisses: 0,
    bestDriftScore: 0
  },
  achievements: [],
  settings: {
    lang: 'zh',
    unit: 'kmh',
    sfxVolume: 0.7,
    bgmVolume: 0.45,
    radioStation: 1,
    quality: 'high',
    showRadar: true,
    touchMode: 'auto', // auto | on | off
    autoGas: false
  }
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      bestScores: { ...DEFAULT_SAVE.bestScores, ...(parsed.bestScores || {}) },
      stats: { ...DEFAULT_SAVE.stats, ...(parsed.stats || {}) },
      settings: { ...DEFAULT_SAVE.settings, ...(parsed.settings || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore quota errors
  }
}

export function checkAchievements(save, runStats = {}) {
  const newlyUnlocked = [];
  const add = (id) => {
    if (!save.achievements.includes(id)) {
      save.achievements.push(id);
      const meta = ACHIEVEMENTS.find((a) => a.id === id);
      if (meta) newlyUnlocked.push(meta);
    }
  };

  if (save.stats.totalRuns >= 1) add('first_drive');
  if (save.stats.topSpeedKmh >= 300 || (runStats.topSpeed || 0) >= 300) add('speed_300');
  if ((runStats.nearMisses || 0) >= 10) add('near_miss_10');
  if ((runStats.driftScore || 0) >= 3000) add('drift_king');
  if (save.stats.totalDistanceKm >= 10) add('distance_5km');
  if (save.coins >= 500) add('rich_driver');
  if (save.unlockedCars.length >= 4) add('collector');
  if ((runStats.maxCombo || 1) >= 5) add('combo_5');

  return newlyUnlocked;
}

export const I18N = {
  zh: {
    subtitle: '3D 霓虹極速公路駕駛',
    play: '開始駕駛',
    garage: '車庫改裝',
    achievements: '成就與紀錄',
    settings: '設定',
    mode_endless: '無盡車流',
    mode_endless_desc: '高速閃避車陣，擦身連擊衝高分',
    mode_timeattack: '極限計時',
    mode_timeattack_desc: '限時衝過發光檢查點延續時間',
    mode_drift: '甩尾大師',
    mode_drift_desc: '拉手煞車華麗甩尾，累積巨額積分',
    mode_cruise: '自由巡航',
    mode_cruise_desc: '無碰撞懲罰，自由試駕全車款與風景',
    theme_neon: '霓虹夜都',
    theme_sunset: '落日海岸',
    theme_sakura: '櫻花山道',
    theme_storm: '暴雨高速',
    speed: '極速',
    accel: '加速',
    handling: '操控',
    shield: '護盾',
    unlock: '解鎖',
    unlocked: '已擁有',
    selected: '已選擇',
    paint: '車身烤漆',
    underglow: '底盤霓虹',
    score: '分數',
    distance: '距離',
    time: '剩餘時間',
    best: '最高分',
    pause: '遊戲暫停',
    resume: '繼續駕駛',
    restart: '重新開始',
    backGarage: '返回車庫',
    gameOver: '行程結束',
    timeUp: '時間到！',
    crashed: '車輛損毀！',
    newBest: '新紀錄！',
    coinsEarned: '獲得金幣',
    nearMisses: '擦身次數',
    topSpeed: '最高時速',
    driftPts: '甩尾積分',
    cam_chase: '追尾視角',
    cam_hood: '低空車頭',
    cam_top: '俯視街機',
    radio_off: '電台：關閉',
    controlsHint: 'WASD/方向鍵 駕駛 · Space 甩尾 · Shift 氮氣 · C 視角 · T 場景 · H 喇叭 · L 頭燈（行動端支援多指滑動觸控）'
  },
  en: {
    subtitle: '3D NEON HIGHWAY DRIVING',
    play: 'DRIVE NOW',
    garage: 'GARAGE',
    achievements: 'RECORDS',
    settings: 'SETTINGS',
    mode_endless: 'Endless Highway',
    mode_endless_desc: 'Weave through traffic for near-miss combos',
    mode_timeattack: 'Time Attack',
    mode_timeattack_desc: 'Hit glowing checkpoints before time runs out',
    mode_drift: 'Drift Challenge',
    mode_drift_desc: 'Hold handbrake to slide and stack drift points',
    mode_cruise: 'Free Cruise',
    mode_cruise_desc: 'No crash game over — test every car & theme',
    theme_neon: 'Neon City',
    theme_sunset: 'Sunset Coast',
    theme_sakura: 'Sakura Touge',
    theme_storm: 'Midnight Storm',
    speed: 'TOP SPEED',
    accel: 'ACCEL',
    handling: 'HANDLING',
    shield: 'SHIELD',
    unlock: 'Unlock',
    unlocked: 'Owned',
    selected: 'Selected',
    paint: 'Body Paint',
    underglow: 'Underglow',
    score: 'SCORE',
    distance: 'DIST',
    time: 'TIME',
    best: 'BEST',
    pause: 'PAUSED',
    resume: 'RESUME',
    restart: 'RESTART',
    backGarage: 'GARAGE',
    gameOver: 'RUN COMPLETE',
    timeUp: 'TIME UP!',
    crashed: 'WRECKED!',
    newBest: 'NEW RECORD!',
    coinsEarned: 'Coins Earned',
    nearMisses: 'Near Misses',
    topSpeed: 'Top Speed',
    driftPts: 'Drift Score',
    cam_chase: 'Chase Cam',
    cam_hood: 'Hood Cam',
    cam_top: 'Arcade Top',
    radio_off: 'Radio: OFF',
    controlsHint: 'WASD/Arrows Drive · Space Drift · Shift Nitro · C Cam · T Theme · H Horn · L Lights (Multi-touch ready)'
  }
};
