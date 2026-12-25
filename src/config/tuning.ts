/**
 * Every number that shapes how the game drives. The dev tuning panel edits this
 * object live, so read values at use time and do not cache them at module load.
 * Units are in the names or comments; speeds shown to players are km/h.
 */
export const TUNING = {
  speed: {
    openingKmh: 110,
    softCapKmh: 240,
    nitroCapKmh: 310,
    /** Braking never drops below this, so a run cannot stall. */
    brakeFloorKmh: 60,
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
  },
  scoring: {
    nearGap: 0.9, // m
    insaneGap: 0.35,
    minClosingKmh: 30,
    nearPoints: 100,
    insanePoints: 250,
    pointsPerMetre: 1,
    oncomingMultiplier: 2,
    comboMax: 10,
    comboWindowStart: 3.0,
    comboWindowEnd: 1.8,
  },
  collision: {
    hitboxScale: 0.88,
    /** Front contact that overlaps less than this is a clip, not a crash. */
    clipOverlap: 0.34,
    clipOverlapOncoming: 0.22,
    /** Front contact slower than this is a nudge, not a crash. */
    bumpKmh: 24,
    scrapeSpeedLoss: 0.05,
    barrierSpeedLoss: 0.035,
    barrierDragPerSec: 9,
    bounce: 4.2, // m/s away from the car we touched
  },
  traffic: {
    spawnAhead: 640,
    firstCarAt: 170,
    despawnBehind: 70,
    outerLaneKmh: 86,
    innerLaneKmh: 100,
    oncomingKmh: 92,
    speedJitterKmh: 7,
    /** Seconds the player gets to weave between staggered cars. */
    weaveTimeEasy: 1.35,
    weaveTimeHard: 0.86,
    /** Spacing is weave distance × random(1, spread). */
    spreadEasy: 2.3,
    spreadHard: 1.35,
    sameLaneChance: 0.34,
    oncomingWeaveEasy: 1.35,
    oncomingWeaveHard: 0.8,
    rampSeconds: 100,
    laneChangePerSec: 0.035,
    signalTime: 1.5,
    laneChangeTime: 1.9,
    /** A lane change must finish at least this long before the player arrives. */
    reactionWindow: 1.1,
    wander: 0.1,
  },
  env: {
    grip: 1,
  },
  crash: {
    slowMo: 0.32,
    duration: 1.25, // real seconds before results
    skipAfter: 0.3,
  },
  camera: {
    fovMin: 62,
    fovMax: 82,
    nitroFov: 5,
    height: 2.95,
    distance: 7.5,
    dollyIn: 0.75, // m closer at top speed, so the car keeps its size
    lookAhead: 24,
    lateralFollow: 0.8, // share of the car's lane offset the camera takes
    lateralLag: 7.5, // per second
    bank: 0.3, // share of body roll passed to the horizon
    shakeStartKmh: 180,
    shake: 0.035,
    portraitHeight: 1.7,
    portraitDistance: 2.9,
    portraitFov: 8,
  },
};

export type Tuning = typeof TUNING;

export const KMH = 1 / 3.6;
