/**
 * Every number that shapes how the game drives. The dev tuning panel edits this
 * object live, so read values at use time and do not cache them at module load.
 * Units are in the names or comments; speeds shown to players are km/h.
 */
export const TUNING = {
  speed: {
    openingKmh: 120,
    softCapKmh: 240,
    nitroCapKmh: 310,
    /** Braking never drops below this, so a run cannot stall. */
    brakeFloorKmh: 60,
    /** With a pedal of your own you may go slower, but never stand in the road. */
    pedalFloorKmh: 30,
    /** Letting go of the accelerator in a gear of your own holds back more. */
    engineBrake: 5,
    accel: 9.6, // m/s² at standstill, fades toward the cap
    accelCurve: 2, // higher holds the pull for longer
    nitroAccel: 17,
    nitroKick: 2.2, // m/s added the moment nitro fires
    overCapDrag: 0.32, // per second, how fast excess speed bleeds after nitro
    brakeDecel: 17,
    coastDecel: 3,
    shiftCut: 0.09, // s of torque dip on an upshift
    shiftCutDepth: 0.75,
  },
  steer: {
    attack: 0.09, // s from centre to full lock
    release: 0.13, // s from full lock to centre
    lateralMax: 8.6, // m/s sideways at full lock
    lateralFullKmh: 105, // below this, sideways speed scales down
    highSpeedTaper: 0.12, // fraction of authority lost at the nitro cap
    response: 0.095, // s, how quickly the car takes the new line
    gripAccel: 74, // m/s², the most the tyres can change sideways speed
    analogExpo: 1.35, // softens the centre of sticks, tilt and thumb slide
    brakeBoost: 1.08, // braking tucks the nose in slightly
    /** How hard bends push the car outward, as a share of the real force. */
    curvePull: 0.3,
    /** The most a bend may push, m/s. A hairpin has to be hard work and still be held on snow. */
    pullMax: 3.4,
    /** Sideways push of a full gust in a storm, m/s. */
    windPush: 1.5,
  },
  /** Hairpins of a mountain pass. The car brakes for them by itself, whoever holds the pedals. */
  hairpin: {
    kmh: 104,
    brake: 10, // m/s²
    /** Nitro in a hairpin: a little more, not a flight into the valley. */
    nitro: 1.12,
    /** How far the nose points into the bend, rad per 1/m of curvature. */
    slide: 4.6,
    /** Behind a hairpin traffic is still bunched up. Nothing may block a lane for so many metres. */
    clear: 300,
    trafficKmh: 66,
    trafficBrake: 3,
  },
  drift: {
    minKmh: 95,
    minSteer: 0.4,
    maxAngle: 0.46, // rad
    slideBoost: 1.22, // extra sideways authority while sliding
    brakeScale: 0.34, // sliding costs less speed than braking straight
    stiffness: 70,
    damping: 11,
    nitroPerSec: 0.085,
  },
  body: {
    yawGain: 1.35,
    /** The nose turns in before the car has moved sideways. */
    yawLead: 0.03,
    curveLean: 0.011, // rad per m/s² of cornering
    rollPerLateral: 0.0085, // rad per m/s of sideways speed
    rollPerAccel: 0.0011, // rad per m/s² of sideways acceleration
    pitchPerAccel: 0.0024,
    rollStiffness: 150,
    rollDamping: 13,
    pitchStiffness: 120,
    pitchDamping: 11,
    heave: 0.006,
  },
  nitro: {
    start: 0.35,
    burnPerSec: 0.27,
    minToFire: 0.08,
    nearMiss: 0.11,
    insane: 0.24,
    /** Tucked behind a vehicle, per second. */
    draft: 0.13,
  },
  draft: {
    near: 3,
    far: 24,
    width: 1.15, // m off its centre line
    build: 0.9, // s to reach full effect
    pull: 3.4, // m/s² of extra acceleration
    /** Slingshot: this much slipstream, and out from behind with no more road than this left. */
    slingDraft: 0.38,
    slingRoom: 15, // m
    slingKick: 3.2, // m/s at once
    slingTime: 1.1, // s of extra pull
    slingAccel: 9,
    slingNitro: 0.14,
  },
  scoring: {
    nearGap: 0.9, // m
    insaneGap: 0.35,
    minClosingKmh: 30,
    nearPoints: 100,
    insanePoints: 250,
    /** Named passes. Counted before the combo and the double for the wrong side. */
    threadPoints: 400,
    kissPoints: 300,
    ghostPoints: 350,
    lastPoints: 450,
    slingPoints: 200,
    piecePoints: 500,
    /** Two cars within this time, one on each side, are one gap. */
    threadTime: 0.3, // s
    /** Out of the way with less than this left before the impact. */
    lastSecond: 0.25, // s
    lastGap: 2, // m
    pointsPerMetre: 1,
    oncomingMultiplier: 2,
    comboMax: 10,
    comboWindowStart: 3.0,
    comboWindowEnd: 1.8,
  },
  overdrive: {
    seconds: 8,
    /** Each near miss buys this much more, never beyond the full time. */
    extend: 1.6, // s
    multiplier: 2,
    /** Afterwards the combo falls back to this, so the next one has to be earned. */
    comboAfter: 6,
  },
  economy: {
    /** Night Credits. Prices in vehicles.ts and style.ts are set against these by the test of a typical player. */
    perKm: 60,
    perNear: 12,
    perInsane: 30,
    perOverdrive: 150,
    /** Each named pass, and each slingshot. */
    perNamed: 30,
    perPiece: 45,
  },
  collision: {
    hitboxScale: 0.88,
    /** Front contact that overlaps less than this is a clip, not a crash. */
    clipOverlap: 0.26,
    clipOverlapOncoming: 0.16,
    /** Front contact slower than this is a nudge, not a crash. */
    bumpKmh: 20,
    scrapeSpeedLoss: 0.05,
    barrierSpeedLoss: 0.035,
    barrierDragPerSec: 9,
    bounce: 4.2, // m/s away from the car we touched
    /** Damage out of 1. A wrecked body ends the run. */
    damageScrape: 0.24,
    damageHard: 0.4,
    damageBump: 0.22,
    damageBarrier: 0.16,
    damageGrindPerSec: 0.18,
    repairAfter: 5, // s without a touch
    repairPerSec: 0.035,
  },
  traffic: {
    spawnAhead: 640,
    firstCarAt: 170,
    despawnBehind: 130,
    outerLaneKmh: 86,
    innerLaneKmh: 100,
    oncomingKmh: 92,
    speedJitterKmh: 7,
    /** Seconds the player gets to weave between staggered cars. */
    weaveTimeEasy: 1.35,
    weaveTimeHard: 0.75,
    /** Spacing is weave distance × random(1, spread). */
    spreadEasy: 2.1,
    spreadHard: 1.3,
    sameLaneChance: 0.34,
    oncomingWeaveEasy: 1.35,
    oncomingWeaveHard: 0.68,
    /** Difficulty at the start of a run, and how long it takes to reach 1. */
    startDifficulty: 0.25,
    rampSeconds: 80,
    laneChangePerSec: 0.06,
    signalTime: 1.5,
    laneChangeTime: 1.9,
    /** A lane change must finish at least this long before the player arrives. */
    reactionWindow: 1.1,
    wander: 0.1,
  },
  /** Waves of traffic, and the set pieces between them. */
  director: {
    firstBuild: 10, // s
    build: 9,
    buildFrom: 0.72,
    calm: 0.55,
    warnSeconds: 5.5,
    giveUp: 60,
    /** Room for the cars in front to be caught up with before a standing obstacle. */
    clearRun: 170, // m
    worksTaper: 75,
    worksLength: 190,
    /** The open lane keeps this much beyond its line. */
    worksGrace: 0.35,
    convoy: 5,
    convoyKmh: 78,
    seaPairs: 6,
    seaKmh: 66,
    /** How far each row moves over, and how long before the player arrives. */
    seaPart: 0.78, // m
    seaPartAt: 3.6, // s
    tunnelChunks: 2,
  },
  crash: {
    slowMo: 0.32,
    duration: 1.25, // real seconds before results
    skipAfter: 0.3,
  },
  camera: {
    fovMin: 60,
    fovMax: 84,
    nitroFov: 7,
    overFov: 5,
    height: 2.35,
    distance: 6.5,
    dollyIn: 0.7, // m closer at top speed, so the car keeps its size
    surge: 0.075, // m the car pulls away per m/s² of acceleration
    lookAhead: 24,
    lateralFollow: 0.86, // share of the car's lane offset the camera takes
    lateralLag: 8.5, // per second
    swing: 0.32, // share of a slide that swings the camera round
    bank: 0.42, // share of body roll passed to the horizon
    shakeStartKmh: 150,
    shake: 0.03,
    hoodShake: 0.016,
    portraitHeight: 1.5,
    portraitDistance: 2.6,
    portraitFov: 8,
  },
};

/** The paint of a detailed car (assets/cars) in the finish it leaves the factory with: metallic under clear lacquer. */
export const LACQUER = { metalness: 0.6, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 };

export type Tuning = typeof TUNING;

export const KMH = 1 / 3.6;
