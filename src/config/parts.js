export const STORAGE_KEY = 'clanker_wars_loadouts_v1';

export const WEIGHT_CLASSES = [
  { id: 'featherweight', name: 'Featherweight', shortName: 'FEATHER', capKg: 95, speedScale: 1.18, impulseScale: 1.22, hpScale: 0.85 },
  { id: 'middleweight', name: 'Middleweight', shortName: 'MIDDLE', capKg: 135, speedScale: 1.0, impulseScale: 1.0, hpScale: 1.0 },
  { id: 'heavyweight', name: 'Heavyweight', shortName: 'HEAVY', capKg: 185, speedScale: 0.9, impulseScale: 0.88, hpScale: 1.22 },
];

export const CHASSIS_OPTIONS = [
  {
    id: 'tracked',
    name: 'Tracked Heavy',
    shortName: 'TRACKED',
    desc: 'High torque tank treads. Maximum grip and armor bonus.',
    weight: 42,
    topSpeed: 10.5,
    turnRate: 4.4,
    armor: 30,
    traction: 1.35,
    spinUpBonus: 0,
    fuelBonus: 10,
    sparkMaterial: 'steel',
  },
  {
    id: 'fourWheel',
    name: '4-Wheel Heavy',
    shortName: '4-WHEEL',
    desc: 'Balanced armored drivetrain with nimble cornering.',
    weight: 26,
    topSpeed: 13.0,
    turnRate: 5.3,
    armor: 15,
    traction: 1.15,
    spinUpBonus: 0,
    fuelBonus: 5,
    sparkMaterial: 'steel',
  },
  {
    id: 'twoWheel',
    name: '2-Wheel Low-Profile',
    shortName: '2-WHEEL',
    desc: 'Ultra-fast agile wedge platform with quicker weapon spin-up.',
    weight: 10,
    topSpeed: 15.5,
    turnRate: 6.4,
    armor: 0,
    traction: 1.0,
    spinUpBonus: 0.15,
    fuelBonus: 0,
    sparkMaterial: 'aluminum',
  },
];

export const ARMOR_OPTIONS = [
  {
    id: 'wedge',
    name: 'Sloped Titanium Wedge',
    shortName: 'WEDGE',
    desc: 'Deflects 28% frontal weapon damage. Slight speed edge.',
    weight: 16,
    armor: 35,
    frontDeflect: 0.28,
    topSpeedMod: 0.3,
    contactBonus: 1.0,
    sparkMaterial: 'titanium',
    ferrous: false,
  },
  {
    id: 'boxy',
    name: 'Boxy Steel Plates',
    shortName: 'BOXY AR500',
    desc: 'Heavy riveted slabs. Massive armor integrity (magnetic-sensitive).',
    weight: 30,
    armor: 65,
    frontDeflect: 0.12,
    topSpeedMod: -0.9,
    contactBonus: 1.0,
    sparkMaterial: 'steel',
    ferrous: true,
  },
  {
    id: 'spiked',
    name: 'Spiked Perimeter',
    shortName: 'SPIKED',
    desc: '14 machined spikes add +45% scrape damage and snag chance.',
    weight: 22,
    armor: 45,
    frontDeflect: 0.08,
    topSpeedMod: -0.3,
    contactBonus: 1.45,
    sparkMaterial: 'magnesium',
    ferrous: true,
  },
];

export const WEAPON_OPTIONS = [
  {
    id: 'verticalDisc',
    name: 'Heavy Vertical Disc',
    shortName: 'V-DISC',
    desc: 'Uppercuts bots skyward with intense titanium-blue spark showers.',
    weight: 28,
    baseDamage: 24,
    spinUpTime: 2.1,
    maxRpm: 3200,
    launchForce: { up: 11.5, knock: 8.0 },
    type: 'spinner',
    sparkMaterial: 'titanium',
  },
  {
    id: 'horizontalBlade',
    name: 'Horizontal Blade',
    shortName: 'H-BLADE',
    desc: 'Brutal wide-reach bar spinner sending foes flying sideways.',
    weight: 32,
    baseDamage: 27,
    spinUpTime: 2.4,
    maxRpm: 2800,
    launchForce: { up: 3.5, knock: 16.5 },
    type: 'spinner',
    sparkMaterial: 'steel',
  },
  {
    id: 'drumSpinner',
    name: 'Drum Spinner',
    shortName: 'DRUM',
    desc: 'Fast-spooling magnesium-edged toothed steel drum.',
    weight: 22,
    baseDamage: 20,
    spinUpTime: 1.25,
    maxRpm: 4200,
    launchForce: { up: 8.5, knock: 6.5 },
    type: 'spinner',
    sparkMaterial: 'magnesium',
  },
  {
    id: 'flipper',
    name: 'Hydraulic Flipper',
    shortName: 'FLIPPER',
    desc: 'Pneumatic spatula launches opponents airborne with shockwave dust.',
    weight: 20,
    baseDamage: 16,
    spinUpTime: 0.85,
    maxRpm: 100,
    launchForce: { up: 16.5, knock: 7.5 },
    type: 'flipper',
    sparkMaterial: 'aluminum',
  },
];

export const UTILITY_OPTIONS = [
  {
    id: 'flameNozzle',
    name: 'Flame Nozzle',
    shortName: 'FLAMER',
    desc: 'Pressurized propane turret that scorches armor up close.',
    weight: 8,
    fuelMax: 100,
    fuelRegen: 16,
    utilityType: 'flame',
    ramBonus: 1.0,
    rearDeflect: 0,
  },
  {
    id: 'spikedRam',
    name: 'Spiked Ram + Nitro',
    shortName: 'RAM NITRO',
    desc: 'Afterburner thrusters + twin battering spikes (1.5x ram DMG).',
    weight: 16,
    fuelMax: 100,
    fuelRegen: 20,
    utilityType: 'ram',
    ramBonus: 1.5,
    rearDeflect: 0,
  },
  {
    id: 'rearWedge',
    name: 'Rear Wedge + Boost',
    shortName: 'REAR WEDGE',
    desc: 'Heavy tail plow cuts rear damage by 45% + nitro boost.',
    weight: 14,
    fuelMax: 100,
    fuelRegen: 22,
    utilityType: 'rearWedge',
    ramBonus: 1.15,
    rearDeflect: 0.45,
  },
];

export const SRIMECH_OPTIONS = [
  { id: 'none', name: 'No Srimech', shortName: 'NONE', desc: 'Save weight; relies on slow auto-rock recovery.', weight: 0, recoveryTime: 2.3, invertible: false },
  { id: 'rearHoop', name: 'Rear Roll Hoop', shortName: 'HOOP', desc: 'Curved steel hoop automatically rolls bot upright.', weight: 6, recoveryTime: 1.05, invertible: false },
  { id: 'hingedRollbar', name: 'Pneumatic Rollbar', shortName: 'ARM', desc: 'Powered roof arm snaps bot upright instantly.', weight: 9, recoveryTime: 0.5, invertible: false },
  { id: 'invertible', name: 'Invertible Frame', shortName: 'INVERT', desc: 'Runs upside down seamlessly with auto-flipped steering.', weight: 4, recoveryTime: 0, invertible: true },
];

export const WHEEL_STYLE_OPTIONS = [
  { id: 'softRubber', name: 'Soft Grip Rubber', shortName: 'RUBBER', desc: 'Max cornering grip, tears faster under saws.', weight: 0, gripMul: 1.22, shredVuln: 1.35, canStrafe: false },
  { id: 'foamFilled', name: 'Armored Foam-Fill', shortName: 'FOAM', desc: 'Puncture-resistant balanced tires.', weight: 3, gripMul: 1.05, shredVuln: 0.5, canStrafe: false },
  { id: 'omniWheel', name: 'Omni-Wheels', shortName: 'OMNI', desc: 'Enables lateral strafing (Q/E) and nimble pivoting.', weight: 4, gripMul: 0.98, shredVuln: 0.85, canStrafe: true },
  { id: 'steelCleat', name: 'Steel-Cleated', shortName: 'CLEAT', desc: 'Near-indestructible steel lugs; throws sparks when spinning.', weight: 7, gripMul: 1.16, shredVuln: 0.14, canStrafe: false },
];

export const TOOTH_OPTIONS = [
  { id: 'singleTooth', name: 'Single-Tooth Asym', shortName: '1-TOOTH', desc: 'Massive bite & launch (+26%), slightly slower spool.', weight: 2, biteMul: 1.26, spinUpMul: 1.14, gyroMul: 1.16, sparkMul: 1.15 },
  { id: 'doubleTooth', name: 'Double-Tooth Balanced', shortName: '2-TOOTH', desc: 'Balanced fast spin-up and low vibration.', weight: 0, biteMul: 1.0, spinUpMul: 0.86, gyroMul: 0.88, sparkMul: 1.0 },
  { id: 'sawToothed', name: 'Serrated Saw-Edge', shortName: 'SERRATED', desc: 'Shreds tires (+50%) and sprays dense sparks.', weight: 3, biteMul: 0.92, spinUpMul: 0.98, gyroMul: 0.95, sparkMul: 1.4 },
];

export const DECAL_OPTIONS = [
  { id: 'none', name: 'Clean Steel', shortName: 'NONE' },
  { id: 'hazard', name: 'Hazard Triangle', shortName: 'HAZARD' },
  { id: 'skull', name: 'Crusher Skull', shortName: 'SKULL' },
  { id: 'bolt', name: 'High-Volt Bolt', shortName: 'VOLT' },
  { id: 'chevron', name: 'Apex Chevrons', shortName: 'CHEVRON' },
  { id: 'flame', name: 'Pyro Mark', shortName: 'FLAME' },
];

export const ARENA_THEMES = [
  { id: 'industrial', name: 'Classic Industrial Steel', shortName: 'STEEL', accent: '#ff9c1a' },
  { id: 'scrapyard', name: 'Scrapyard Pit', shortName: 'SCRAPYARD', accent: '#c97b32' },
  { id: 'foundry', name: 'High-Voltage Foundry', shortName: 'FOUNDRY', accent: '#ff5218' },
  { id: 'cyber', name: 'Neon Cyber-Cage', shortName: 'CYBER-CAGE', accent: '#24d6ff' },
];

export const GAME_MODES = [
  { id: '1P_AI', name: '1P VS AI' },
  { id: 'BO3', name: 'BEST OF 3' },
  { id: '2P_LOCAL', name: '2P LOCAL' },
  { id: 'AI_VS_AI', name: 'AI VS AI' },
  { id: '2V2_TAG', name: '2V2 TAG' },
  { id: 'SUMO', name: 'SUMO PIT' },
  { id: 'SURVIVAL', name: 'SURVIVAL' },
  { id: 'SANDBOX', name: 'SANDBOX' },
  { id: 'TOURNAMENT', name: 'TOURNEY' },
];

export const CHASSIS_SWATCHES = [
  { name: 'Crimson Oxide', hex: '#c9342b' },
  { name: 'Cobalt Steel', hex: '#2563a8' },
  { name: 'Hazard Amber', hex: '#d48814' },
  { name: 'Gunmetal Slate', hex: '#4b5563' },
  { name: 'Olive Ordnance', hex: '#4d6b3b' },
  { name: 'Titanium Silver', hex: '#a6b0bc' },
  { name: 'Obsidian Iron', hex: '#232832' },
  { name: 'Plasma Violet', hex: '#6d35a3' },
];

export const ACCENT_SWATCHES = [
  { name: 'Molten Gold', hex: '#ffaa1d' },
  { name: 'Arc Cyan', hex: '#38e8ff' },
  { name: 'Signal Orange', hex: '#ff5d14' },
  { name: 'Toxic Lime', hex: '#8cff24' },
  { name: 'Crimson LED', hex: '#ff2b4e' },
  { name: 'Chrome White', hex: '#e8eff7' },
  { name: 'Volt Yellow', hex: '#ffe135' },
  { name: 'Cobalt Glow', hex: '#3b82f6' },
];

export const DEFAULT_CONFIGS = {
  p1: {
    name: 'IRON VIPER',
    weightClass: 'middleweight',
    chassis: 'fourWheel',
    armor: 'wedge',
    weapon: 'verticalDisc',
    utility: 'flameNozzle',
    srimech: 'hingedRollbar',
    wheelStyle: 'foamFilled',
    toothGeom: 'doubleTooth',
    armorThickness: { front: 6, side: 5, rear: 4 },
    powerBalance: 50,
    decal: 'hazard',
    decalNumber: '01',
    decalText: 'APEX',
    chassisColor: '#76808c',
    accentColor: '#d99a18',
    weathering: 45,
  },
  p2: {
    name: 'SAWBREAKER',
    weightClass: 'middleweight',
    chassis: 'tracked',
    armor: 'boxy',
    weapon: 'horizontalBlade',
    utility: 'spikedRam',
    srimech: 'rearHoop',
    wheelStyle: 'steelCleat',
    toothGeom: 'singleTooth',
    armorThickness: { front: 7, side: 6, rear: 4 },
    powerBalance: 65,
    decal: 'skull',
    decalNumber: '88',
    decalText: 'CRUSH',
    chassisColor: '#3a414c',
    accentColor: '#e0a419',
    weathering: 55,
  },
};

export const DEFAULT_SETTINGS = {
  graphicsTier: 'HIGH', // 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA'
  splitScreen: 'shared', // 'shared' | 'splitV' | 'splitH'
  slowMoFinisher: true,
  colorblindPalette: 'standard', // 'standard' | 'protanopia' | 'deuteranopia' | 'highContrast'
  drsEnabled: true,
  workerPhysics: false,
  keyboardAssist: true,
  analogCurve: 1.15,
  debugHud: false,
  broadcastHud: false,
  announcerEnabled: true,
  lowStimulus: false,
  touchControls: 'auto', // 'auto' | 'on' | 'off'
  audioMix: { master: 0.78, weapons: 0.85, flames: 0.8, uiCrowd: 0.7 },
};

export const PART_ICONS = {
  tracked: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="18" width="24" height="8" rx="4"/><circle cx="9" cy="22" r="2"/><circle cx="16" cy="22" r="2"/><circle cx="23" cy="22" r="2"/><path d="M8 18V12l4-3h8l4 3v6"/></svg>`,
  fourWheel: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="10" width="18" height="12" rx="2"/><rect x="3" y="8" width="4" height="7" rx="1"/><rect x="25" y="8" width="4" height="7" rx="1"/><rect x="3" y="17" width="4" height="7" rx="1"/><rect x="25" y="17" width="4" height="7" rx="1"/></svg>`,
  twoWheel: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M8 20L16 8l8 12z"/><rect x="3" y="14" width="5" height="11" rx="2"/><rect x="24" y="14" width="5" height="11" rx="2"/><line x1="11" y1="22" x2="21" y2="22"/></svg>`,
  wedge: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><polygon points="4,23 26,23 26,11 16,13"/></svg>`,
  boxy: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="8" width="20" height="16" rx="1"/><circle cx="10" cy="12" r="1" fill="currentColor"/><circle cx="22" cy="12" r="1" fill="currentColor"/><circle cx="10" cy="20" r="1" fill="currentColor"/><circle cx="22" cy="20" r="1" fill="currentColor"/></svg>`,
  spiked: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="10" width="14" height="12"/><path d="M9 13L4 12l5 4m0 2l-5 2 5 2m14-9l5-1-5 4m0 2l5 2-5 2m-11-9l2-5 2 5m2 0l2-5 2 5"/></svg>`,
  verticalDisc: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><circle cx="16" cy="16" r="9"/><path d="M16 4v5m0 14v5M4 16h5m14 0h5m-18-8l3 3m11 11l3 3"/><circle cx="16" cy="16" r="2.5" fill="currentColor"/></svg>`,
  horizontalBlade: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="13" width="26" height="6" rx="2"/><circle cx="16" cy="16" r="4"/><path d="M6 13l-2-3m22 9l2 3"/></svg>`,
  drumSpinner: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="9" width="18" height="14" rx="2"/><line x1="11" y1="9" x2="11" y2="23"/><line x1="16" y1="9" x2="16" y2="23"/><line x1="21" y1="9" x2="21" y2="23"/><line x1="3" y1="16" x2="7" y2="16"/><line x1="25" y1="16" x2="29" y2="16"/></svg>`,
  flipper: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 23h24"/><path d="M6 23L24 9l2 3-11 11"/><line x1="19" y1="16" x2="22" y2="23"/></svg>`,
  flameNozzle: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M16 4c4 5 7 9 7 14a7 7 0 0 1-14 0c0-3 1.5-5.5 3-7.5 0 2 1 3.5 2 3.5 0-3.5 0-6.5 2-10z"/><path d="M16 14c1.5 2 2.5 3.5 2.5 5a2.5 2.5 0 0 1-5 0c0-1.5 1-3 2.5-5z" fill="currentColor"/></svg>`,
  spikedRam: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="13" width="11" height="6"/><polygon points="17,11 28,13 17,15"/><polygon points="17,17 28,19 17,21"/><path d="M6 14l-3-2v8l3-2"/></svg>`,
  rearWedge: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><polygon points="27,23 7,23 7,12 18,14"/><path d="M4 15l3 2-3 2m0 1l3 2"/></svg>`,
  none: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="16" cy="16" r="9"/><line x1="9" y1="9" x2="23" y2="23"/></svg>`,
  rearHoop: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 22C6 10 26 10 26 22"/><line x1="4" y1="22" x2="28" y2="22"/></svg>`,
  hingedRollbar: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 24h20M10 24L22 9l4 15"/></svg>`,
  invertible: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="6" y="11" width="20" height="10" rx="2"/><circle cx="9" cy="16" r="6"/><circle cx="23" cy="16" r="6"/></svg>`,
  softRubber: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="4"/></svg>`,
  foamFilled: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="16" cy="16" r="10"/><circle cx="16" cy="16" r="7" stroke-dasharray="3 2"/><circle cx="16" cy="16" r="3" fill="currentColor"/></svg>`,
  omniWheel: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="16" cy="16" r="10"/><path d="M16 5v4m0 14v4M5 16h4m14 0h4M9 9l3 3m8 8l3 3M23 9l-3 3m-8 8l-3 3"/></svg>`,
  steelCleat: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="22" height="10" rx="4"/><path d="M10 11v10m6-10v10m6-10v10"/></svg>`,
  singleTooth: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="16" cy="16" r="8"/><polygon points="14,3 19,8 14,9" fill="currentColor"/></svg>`,
  doubleTooth: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="16" cy="16" r="8"/><polygon points="14,3 19,8 14,9" fill="currentColor"/><polygon points="18,29 13,24 18,23" fill="currentColor"/></svg>`,
  sawToothed: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M16 4l3 4 5-1-1 5 4 4-4 3 1 5-5-1-3 4-3-4-5 1 1-5-4-3 4-4-1-5 5 1z"/></svg>`,
};

export function findOption(list, id) {
  return list.find((item) => item.id === id) || list[0];
}

export function getPartBundle(config) {
  return {
    weightClass: findOption(WEIGHT_CLASSES, config.weightClass),
    chassis: findOption(CHASSIS_OPTIONS, config.chassis),
    armor: findOption(ARMOR_OPTIONS, config.armor),
    weapon: findOption(WEAPON_OPTIONS, config.weapon),
    utility: findOption(UTILITY_OPTIONS, config.utility),
    srimech: findOption(SRIMECH_OPTIONS, config.srimech),
    wheelStyle: findOption(WHEEL_STYLE_OPTIONS, config.wheelStyle),
    toothGeom: findOption(TOOTH_OPTIONS, config.toothGeom),
  };
}

export function computeBotStats(config) {
  const b = getPartBundle(config);
  const thick = config.armorThickness || { front: 5, side: 5, rear: 5 };
  const tFront = Math.max(1, Math.min(10, Number(thick.front) || 5));
  const tSide = Math.max(1, Math.min(10, Number(thick.side) || 5));
  const tRear = Math.max(1, Math.min(10, Number(thick.rear) || 5));
  const armorPlateWeight = Math.round((tFront + tSide + tRear - 15) * 1.4);

  // Power Balance: 0 = Propane Tank Focus, 100 = LiPo Battery Focus
  const bal = Math.max(0, Math.min(100, Number(config.powerBalance ?? 50)));
  const lipoNorm = bal / 100; // 0..1
  const propaneNorm = 1 - lipoNorm;

  const baseWeight =
    b.chassis.weight +
    b.armor.weight +
    b.weapon.weight +
    b.utility.weight +
    b.srimech.weight +
    b.wheelStyle.weight +
    b.toothGeom.weight +
    armorPlateWeight;

  const weight = Math.max(38, baseWeight);
  const overCapKg = Math.max(0, weight - b.weightClass.capKg);
  const overCapPenalty = overCapKg * 0.11;

  const maxHpBase = (175 + b.chassis.armor * 1.5 + b.armor.armor * 1.5 + Math.round((tFront + tSide + tRear - 15) * 4.5)) * b.weightClass.hpScale;
  const maxHp = Math.round(Math.min(440, Math.max(185, maxHpBase)));

  const weightSpeedPenalty = (weight - 78) * 0.04;
  const topSpeed = Math.max(
    8.0,
    Math.min(18.0, (b.chassis.topSpeed + b.armor.topSpeedMod - weightSpeedPenalty - overCapPenalty) * b.weightClass.speedScale),
  );
  const turnRate = Math.max(3.2, Math.min(7.6, (b.chassis.turnRate - (weight - 85) * 0.011) * (b.wheelStyle.canStrafe ? 1.15 : 1.0)));

  const spinUpBase = b.weapon.spinUpTime * (1 - b.chassis.spinUpBonus) * b.toothGeom.spinUpMul * (1.18 - lipoNorm * 0.34);
  const spinUpTime = Math.max(0.42, spinUpBase);

  const fuelMax = Math.round((b.utility.fuelMax + b.chassis.fuelBonus) * (b.utility.utilityType === 'flame' ? 0.65 + propaneNorm * 0.72 : 0.7 + lipoNorm * 0.62));
  const fuelRegen = Math.round(b.utility.fuelRegen * (b.utility.utilityType === 'flame' ? 0.8 + propaneNorm * 0.45 : 0.8 + lipoNorm * 0.48));
  const batteryCap = Math.round(65 + lipoNorm * 70);

  // Direction-localized armor mitigation from custom armor thickness sliders
  const frontDeflect = Math.min(0.55, b.armor.frontDeflect + (tFront - 5) * 0.032);
  const sideDeflect = Math.min(0.42, Math.max(-0.18, (tSide - 5) * 0.035));
  const rearDeflect = Math.min(0.62, b.utility.rearDeflect + (tRear - 5) * 0.035);

  // Compute 3D Center of Mass offset relative to chassis center (Front = -Z)
  const wFront = b.weapon.weight * 0.85 + tFront * 1.4;
  const wRear = b.utility.weight * 0.65 + b.srimech.weight * 0.9 + tRear * 1.4;
  const comZ = Math.max(-0.52, Math.min(0.48, (wRear - wFront) * 0.012));
  const comY = Math.max(-0.08, Math.min(0.28, (b.weapon.id === 'verticalDisc' ? 0.14 : 0.04) + b.srimech.weight * 0.01));
  const comLabel = comZ < -0.18 ? 'NOSE-HEAVY' : comZ > 0.18 ? 'TAIL-HEAVY' : 'BALANCED';

  const effectiveDmg = Math.round(b.weapon.baseDamage * b.toothGeom.biteMul * (b.weightClass.id === 'heavyweight' ? 1.12 : b.weightClass.id === 'featherweight' ? 0.9 : 1.0));

  return {
    weight,
    capKg: b.weightClass.capKg,
    overWeight: weight > b.weightClass.capKg,
    topSpeed: Number(topSpeed.toFixed(1)),
    turnRate: Number(turnRate.toFixed(2)),
    spinUpTime: Number(spinUpTime.toFixed(2)),
    maxHp,
    fuelMax,
    fuelRegen,
    batteryCap,
    powerBalance: bal,
    frontDeflect,
    sideDeflect,
    rearDeflect,
    contactBonus: b.armor.contactBonus,
    ramBonus: b.utility.ramBonus,
    traction: b.chassis.traction * b.wheelStyle.gripMul,
    impulseScale: b.weightClass.impulseScale,
    effectiveDamage: effectiveDmg,
    sparkMaterial: b.weapon.sparkMaterial,
    armorMaterial: b.armor.sparkMaterial,
    ferrous: b.armor.ferrous,
    canStrafe: b.wheelStyle.canStrafe,
    shredVuln: b.wheelStyle.shredVuln,
    invertible: b.srimech.invertible,
    srimechTime: b.srimech.recoveryTime,
    gyroMul: b.toothGeom.gyroMul * (b.weapon.id === 'verticalDisc' ? 1.0 : b.weapon.id === 'drumSpinner' ? 0.55 : 0.12),
    sparkMul: b.toothGeom.sparkMul,
    com: { x: 0, y: Number(comY.toFixed(2)), z: Number(comZ.toFixed(2)), label: comLabel },
    ...b,
    ratings: {
      weight: Math.round(Math.min(100, Math.max(12, (weight / Math.max(1, b.weightClass.capKg)) * 100))),
      speed: Math.round(Math.min(100, Math.max(15, ((topSpeed - 8.0) / 10.0) * 100))),
      spinUp: Math.round(Math.min(100, Math.max(18, ((2.8 - spinUpTime) / 2.3) * 100))),
      armor: Math.round(Math.min(100, Math.max(18, ((maxHp - 175) / 265) * 100))),
      fuel: Math.round(Math.min(100, Math.max(20, (fuelMax / 150) * 100))),
      firepower: Math.round(Math.min(100, Math.max(20, (effectiveDmg / 40) * 100))),
    },
  };
}

function isValidHex(str) {
  return typeof str === 'string' && /^#[0-9a-fA-F]{6}$/.test(str);
}

export function sanitizeConfig(raw, fallback = DEFAULT_CONFIGS.p1) {
  if (!raw || typeof raw !== 'object') return structuredClone(fallback);
  const t = raw.armorThickness || {};
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 18).toUpperCase() : fallback.name,
    weightClass: WEIGHT_CLASSES.some((o) => o.id === raw.weightClass) ? raw.weightClass : (fallback.weightClass || 'middleweight'),
    chassis: CHASSIS_OPTIONS.some((o) => o.id === raw.chassis) ? raw.chassis : fallback.chassis,
    armor: ARMOR_OPTIONS.some((o) => o.id === raw.armor) ? raw.armor : fallback.armor,
    weapon: WEAPON_OPTIONS.some((o) => o.id === raw.weapon) ? raw.weapon : fallback.weapon,
    utility: UTILITY_OPTIONS.some((o) => o.id === raw.utility) ? raw.utility : fallback.utility,
    srimech: SRIMECH_OPTIONS.some((o) => o.id === raw.srimech) ? raw.srimech : (fallback.srimech || 'rearHoop'),
    wheelStyle: WHEEL_STYLE_OPTIONS.some((o) => o.id === raw.wheelStyle) ? raw.wheelStyle : (fallback.wheelStyle || 'foamFilled'),
    toothGeom: TOOTH_OPTIONS.some((o) => o.id === raw.toothGeom) ? raw.toothGeom : (fallback.toothGeom || 'doubleTooth'),
    armorThickness: {
      front: Math.max(1, Math.min(10, Math.round(Number(t.front ?? fallback.armorThickness?.front ?? 5)))),
      side: Math.max(1, Math.min(10, Math.round(Number(t.side ?? fallback.armorThickness?.side ?? 5)))),
      rear: Math.max(1, Math.min(10, Math.round(Number(t.rear ?? fallback.armorThickness?.rear ?? 5)))),
    },
    powerBalance: Number.isFinite(Number(raw.powerBalance))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.powerBalance))))
      : (fallback.powerBalance ?? 50),
    decal: DECAL_OPTIONS.some((o) => o.id === raw.decal) ? raw.decal : (fallback.decal || 'hazard'),
    decalNumber: typeof raw.decalNumber === 'string' ? raw.decalNumber.replace(/[^0-9A-Z]/gi, '').slice(0, 3).toUpperCase() : (fallback.decalNumber || '01'),
    decalText: typeof raw.decalText === 'string' ? raw.decalText.slice(0, 10).toUpperCase() : (fallback.decalText || ''),
    chassisColor: isValidHex(raw.chassisColor) ? raw.chassisColor : fallback.chassisColor,
    accentColor: isValidHex(raw.accentColor) ? raw.accentColor : fallback.accentColor,
    weathering: Number.isFinite(Number(raw.weathering))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.weathering))))
      : fallback.weathering,
  };
}

function sanitizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const mix = s.audioMix && typeof s.audioMix === 'object' ? s.audioMix : {};
  return {
    graphicsTier: ['LOW', 'MEDIUM', 'HIGH', 'ULTRA'].includes(s.graphicsTier) ? s.graphicsTier : DEFAULT_SETTINGS.graphicsTier,
    splitScreen: ['shared', 'splitV', 'splitH'].includes(s.splitScreen) ? s.splitScreen : DEFAULT_SETTINGS.splitScreen,
    slowMoFinisher: typeof s.slowMoFinisher === 'boolean' ? s.slowMoFinisher : DEFAULT_SETTINGS.slowMoFinisher,
    colorblindPalette: ['standard', 'protanopia', 'deuteranopia', 'highContrast'].includes(s.colorblindPalette)
      ? s.colorblindPalette
      : DEFAULT_SETTINGS.colorblindPalette,
    drsEnabled: typeof s.drsEnabled === 'boolean' ? s.drsEnabled : DEFAULT_SETTINGS.drsEnabled,
    workerPhysics: typeof s.workerPhysics === 'boolean' ? s.workerPhysics : DEFAULT_SETTINGS.workerPhysics,
    keyboardAssist: typeof s.keyboardAssist === 'boolean' ? s.keyboardAssist : DEFAULT_SETTINGS.keyboardAssist,
    analogCurve: Number.isFinite(Number(s.analogCurve)) ? Math.max(1.0, Math.min(2.6, Number(s.analogCurve))) : DEFAULT_SETTINGS.analogCurve,
    debugHud: typeof s.debugHud === 'boolean' ? s.debugHud : DEFAULT_SETTINGS.debugHud,
    broadcastHud: typeof s.broadcastHud === 'boolean' ? s.broadcastHud : DEFAULT_SETTINGS.broadcastHud,
    announcerEnabled: typeof s.announcerEnabled === 'boolean' ? s.announcerEnabled : DEFAULT_SETTINGS.announcerEnabled,
    lowStimulus: typeof s.lowStimulus === 'boolean' ? s.lowStimulus : DEFAULT_SETTINGS.lowStimulus,
    touchControls: ['auto', 'on', 'off'].includes(s.touchControls) ? s.touchControls : DEFAULT_SETTINGS.touchControls,
    audioMix: {
      master: Number.isFinite(Number(mix.master)) ? Math.max(0, Math.min(1, Number(mix.master))) : DEFAULT_SETTINGS.audioMix.master,
      weapons: Number.isFinite(Number(mix.weapons)) ? Math.max(0, Math.min(1, Number(mix.weapons))) : DEFAULT_SETTINGS.audioMix.weapons,
      flames: Number.isFinite(Number(mix.flames)) ? Math.max(0, Math.min(1, Number(mix.flames))) : DEFAULT_SETTINGS.audioMix.flames,
      uiCrowd: Number.isFinite(Number(mix.uiCrowd)) ? Math.max(0, Math.min(1, Number(mix.uiCrowd))) : DEFAULT_SETTINGS.audioMix.uiCrowd,
    },
  };
}

export function loadSavedConfigs() {
  const fallback = {
    p1: structuredClone(DEFAULT_CONFIGS.p1),
    p2: structuredClone(DEFAULT_CONFIGS.p2),
    p1b: structuredClone(DEFAULT_CONFIGS.p1),
    p2b: structuredClone(DEFAULT_CONFIGS.p2),
    mode: '1P_AI',
    arenaTheme: 'industrial',
    aiDifficulty: 'VETERAN',
    settings: sanitizeSettings(null),
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      p1: sanitizeConfig(parsed?.p1, DEFAULT_CONFIGS.p1),
      p2: sanitizeConfig(parsed?.p2, DEFAULT_CONFIGS.p2),
      p1b: sanitizeConfig(parsed?.p1b, { ...DEFAULT_CONFIGS.p1, name: 'VIPER MK-II', weapon: 'drumSpinner', chassisColor: '#d48814' }),
      p2b: sanitizeConfig(parsed?.p2b, { ...DEFAULT_CONFIGS.p2, name: 'TITAN CRUSH', weapon: 'flipper', chassisColor: '#4d6b3b' }),
      mode: GAME_MODES.some((m) => m.id === parsed?.mode) ? parsed.mode : '1P_AI',
      arenaTheme: ARENA_THEMES.some((t) => t.id === parsed?.arenaTheme) ? parsed.arenaTheme : 'industrial',
      aiDifficulty: ['ROOKIE', 'VETERAN', 'APEX'].includes(parsed?.aiDifficulty) ? parsed.aiDifficulty : 'VETERAN',
      settings: sanitizeSettings(parsed?.settings),
    };
  } catch {
    return fallback;
  }
}

export function saveConfigs(configs) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        p1: sanitizeConfig(configs.p1, DEFAULT_CONFIGS.p1),
        p2: sanitizeConfig(configs.p2, DEFAULT_CONFIGS.p2),
        p1b: sanitizeConfig(configs.p1b, DEFAULT_CONFIGS.p1),
        p2b: sanitizeConfig(configs.p2b, DEFAULT_CONFIGS.p2),
        mode: GAME_MODES.some((m) => m.id === configs.mode) ? configs.mode : '1P_AI',
        arenaTheme: ARENA_THEMES.some((t) => t.id === configs.arenaTheme) ? configs.arenaTheme : 'industrial',
        aiDifficulty: ['ROOKIE', 'VETERAN', 'APEX'].includes(configs.aiDifficulty) ? configs.aiDifficulty : 'VETERAN',
        settings: sanitizeSettings(configs.settings),
      }),
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function randomizeConfig(current) {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  return {
    ...current,
    chassis: pick(CHASSIS_OPTIONS).id,
    armor: pick(ARMOR_OPTIONS).id,
    weapon: pick(WEAPON_OPTIONS).id,
    utility: pick(UTILITY_OPTIONS).id,
    srimech: pick(SRIMECH_OPTIONS).id,
    wheelStyle: pick(WHEEL_STYLE_OPTIONS).id,
    toothGeom: pick(TOOTH_OPTIONS).id,
    armorThickness: {
      front: 3 + Math.floor(Math.random() * 7),
      side: 2 + Math.floor(Math.random() * 7),
      rear: 2 + Math.floor(Math.random() * 6),
    },
    powerBalance: Math.floor(Math.random() * 11) * 10,
    decal: pick(DECAL_OPTIONS).id,
    decalNumber: String(1 + Math.floor(Math.random() * 98)).padStart(2, '0'),
    chassisColor: pick(CHASSIS_SWATCHES).hex,
    accentColor: pick(ACCENT_SWATCHES).hex,
    weathering: Math.floor(Math.random() * 11) * 10,
  };
}
