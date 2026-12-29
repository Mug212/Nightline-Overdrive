import { isHills, type Land } from '../config/places';
import { Color, Vector3 } from 'three';
import { WEATHER, type WeatherKind, type WeatherLook } from '../config/weather';
import { clamp, lerp, smoothstep } from '../core/math';
import { world } from './uniforms';

const rgb = (hex: string): Color => new Color(hex);
const mix3 = (out: Color, a: Color, b: Color, t: number): Color => out.copy(a).lerp(b, clamp(t, 0, 1));

const SKY = {
  day: { top: rgb('#3564a0'), low: rgb('#b2cbdd'), sun: rgb('#fff2dd') },
  gold: { top: rgb('#4a6684'), low: rgb('#f2aa62'), sun: rgb('#ff9a4a') },
  dusk: { top: rgb('#101c3d'), low: rgb('#6a4a5c'), sun: rgb('#c04a3a') },
  night: { top: rgb('#02050c'), low: rgb('#0c1729'), sun: rgb('#8fb0e6') },
  overDay: { top: rgb('#7f8b98'), low: rgb('#b4bec8') },
  overNight: { top: rgb('#070b15'), low: rgb('#131c2e') },
  /** Low cloud and white ground throw the light back and forth, so a snowy night is never black. */
  snowNight: { top: rgb('#141d31'), low: rgb('#2c3b57') },
  city: rgb('#33231c'),
};

/**
 * Turns weather and the height of the sun into colours and light. Everything that glows, fades or
 * reflects reads its numbers from here, and changes cross-fade.
 */
export class Atmosphere {
  readonly top = new Color();
  readonly low = new Color();
  readonly glow = new Color();
  readonly sunCol = new Color();
  /** Street lamps, before the music gets to them. */
  readonly lamp = new Color();
  readonly sunDir = new Vector3();
  /** The same when the road points forward. */
  private sunHome = new Vector3();
  private turned = 0;
  /** Snow that lies all winter, and mist in the valleys. */
  private drift = 0;
  private misty = 0;
  readonly look: WeatherLook = { ...WEATHER.rain };
  /** 0 to 1. */
  night = 1;
  sunPower = 0;
  exposure = 1;
  moonPhase = 0.3;
  sunDeg = -40;
  private from: WeatherLook = { ...WEATHER.rain };
  private to: WeatherLook = { ...WEATHER.rain };
  private fromDeg = -40;
  private toDeg = -40;
  private azimuth = 0.6;
  /** On the menu the sun stands behind the camera, so the parked car is lit instead of a silhouette. */
  private behind = false;
  private t = 1;
  private seconds = 8;
  private tmp = new Color();

  /** Sun height in degrees, and its side: negative is left of the road. Zero seconds changes the sky at once. */
  set(kind: WeatherKind, sunDeg: number, azimuth: number, seconds: number): void {
    const next = WEATHER[kind];
    this.azimuth = azimuth;
    Object.assign(this.from, this.look);
    this.fromDeg = this.sunDeg;
    this.to = next;
    this.toDeg = sunDeg;
    this.seconds = seconds;
    this.t = seconds > 0 ? 0 : 1;
    this.solve(1);
    if (seconds > 0) this.solve(0);
  }

  get portrait(): boolean {
    return this.behind;
  }

  set portrait(on: boolean) {
    if (on === this.behind) return;
    this.behind = on;
    this.solve(this.t);
  }

  get changing(): boolean {
    return this.t < 1;
  }

  update(dt: number): void {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.seconds);
    this.solve(this.t);
  }

  setLand(land: Land): void {
    this.drift = land === 'alpine' ? 0.85 : 0;
    this.misty = isHills(land) ? 1 : 0;
    this.solve(this.t);
  }

  /** The car has turned this far from forward, so the sun stands elsewhere for it. */
  face(heading: number): void {
    if (heading === this.turned) return;
    this.turned = heading;
    this.aim();
  }

  private aim(): void {
    const { x, y, z } = this.sunHome, c = Math.cos(this.turned), s = Math.sin(this.turned);
    this.sunDir.set(x * c + z * s, y, z * c - x * s);
    world.uSunDir.value.copy(this.sunDir);
  }

  private solve(t: number): void {
    const k = smoothstep(t);
    for (const key in this.look) {
      const f = key as keyof WeatherLook;
      this.look[f] = lerp(this.from[f], this.to[f], k);
    }
    const deg = (this.sunDeg = lerp(this.fromDeg, this.toDeg, k));
    const L = this.look;
    const day = smoothstep((deg + 4) / 14);
    const gold = Math.exp(-(((deg - 3) / 6) ** 2));
    const dusk = Math.exp(-(((deg + 6) / 4.5) ** 2));
    this.night = 1 - smoothstep((deg + 7) / 9);
    // Under a closed sky the lamps come on earlier.
    const lamps = Math.max(this.night, (1 - smoothstep((deg - 2) / 12)) * smoothstep((L.cloud - 0.5) * 2) * 0.8, L.thunder * 0.85);

    mix3(this.top, SKY.night.top, SKY.day.top, day).lerp(SKY.gold.top, gold * 0.6).lerp(SKY.dusk.top, dusk * 0.7);
    mix3(this.low, SKY.night.low, SKY.day.low, day).lerp(SKY.gold.low, gold * 0.85).lerp(SKY.dusk.low, dusk * 0.7);
    const cover = smoothstep((L.cloud - 0.35) / 0.55);
    this.top.lerp(mix3(this.tmp, SKY.overNight.top, SKY.snowNight.top, L.snow).lerp(SKY.overDay.top, day), cover * 0.94);
    this.low.lerp(mix3(this.tmp, SKY.overNight.low, SKY.snowNight.low, L.snow).lerp(SKY.overDay.low, day), cover * (0.9 - gold * 0.25));
    this.top.multiplyScalar(L.dim);
    this.low.multiplyScalar(lerp(1, L.dim, 0.8));
    // The city lights the bottom of a night sky, more so with cloud to catch it.
    this.tmp.copy(SKY.city).multiplyScalar(this.night * (0.25 + 0.4 * cover) * (1 - 0.8 * L.snow));
    this.low.add(this.tmp);

    mix3(this.sunCol, SKY.night.sun, SKY.day.sun, day).lerp(SKY.gold.sun, gold * 0.9);
    this.sunPower = lerp(0.22 * (1 - cover * 0.8), 3.6 * L.sun, smoothstep((deg + 1) / 8));
    // By night the key light is the moon, high on one side.
    const h = (Math.max(deg, 1.5) * Math.PI) / 180;
    if (this.night > 0.6) this.sunHome.set(-0.45, 0.75, -0.48).normalize();
    else {
      const a = this.behind ? Math.PI + 0.62 : this.azimuth;
      this.sunHome.set(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
    }
    // The eye opens up for a low sun, which leaves whole streets in the shade.
    this.exposure = lerp(0.96, 1.3, this.night) * lerp(1, 1.12, cover * day) * (1 + 0.55 * gold * (1 - cover));

    this.glow.copy(this.sunCol).multiplyScalar((1 - this.night) * L.sun * (0.12 + gold * 0.9));
    world.uFogCol.value.copy(this.low).multiplyScalar(lerp(0.94, 0.85, this.night));
    world.uFogGlow.value.copy(this.glow);
    world.uFogD.value = lerp(L.fogDay, L.fogNight, this.night);
    this.aim();
    world.uNight.value = lamps;
    world.uWet.value = L.wet;
    world.uSnow.value = Math.max(L.snow, this.drift);
    // The pass is ploughed, so by fair weather only thin patches are left on the lanes.
    world.uRoadSnow.value = Math.max(L.snow, this.drift * 0.2);
    // Mist rises from wet fields when the sun is low and the air is still.
    world.uMist.value = this.misty * (0.10 + 0.5 * gold) * (1 - L.rain) * (1 - 0.7 * cover);
    world.uRain.value = L.rain;
    world.uSunHard.value = smoothstep((L.sun - 0.12) / 0.5);
    // The eye takes the brightest thing for white, and under snow that is the ground.
    this.lamp.setRGB(1, lerp(0.6, 0.77, L.snow), lerp(0.28, 0.55, L.snow));
  }
}
