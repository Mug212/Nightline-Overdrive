import { CanvasTexture, Color, type DirectionalLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, type WebGLRenderer } from 'three';
import { type Look } from '../config/style';
import type { PlayerCar } from '../config/vehicles';
import type { Cars } from './Cars';
import { ambient } from './light';
import { mirrored, world } from './uniforms';
import { output } from './output';

/** Size of one picture in pixels. */
export const PHOTO = { w: 320, h: 168 } as const;
/** The studio's back wall, exactly as it appears on the screen. */
const WALL = [0.078, 0.11, 0.17] as const;

interface Order {
  car: PlayerCar;
  look: Look;
  into: HTMLCanvasElement;
}

/** A pool of light on the floor with the car's shadow in it. */
const floorTexture = (): CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const wall = (k: number, a: number): string => `rgba(${WALL.map((v) => Math.min(255, Math.round(v * 255 * k))).join()},${a})`;
  g.fillStyle = wall(1, 1);
  g.fillRect(0, 0, 128, 128);
  const pool = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  pool.addColorStop(0, wall(2.6, 1));
  pool.addColorStop(0.55, wall(1.9, 1));
  pool.addColorStop(1, wall(1, 1));
  g.fillStyle = pool;
  g.fillRect(0, 0, 128, 128);
  // The car covers about 1.9 by 4.6 of the 13 m wide floor.
  g.filter = 'blur(3px)';
  g.fillStyle = 'rgba(3,5,10,0.92)';
  g.fillRect(55, 42, 18, 44);
  return new CanvasTexture(c);
};

/**
 * Takes a picture of one car at a time for the garage buttons. It is drawn into a corner of the game's own
 * canvas just before the real picture covers it, so nobody sees it and nothing has to be read back.
 */
export class Studio {
  private queue: Order[] = [];
  private scene = new Scene();
  private cam = new PerspectiveCamera(10.4, PHOTO.w / PHOTO.h, 1, 60);
  private wall = new Color().setRGB(...WALL);
  private was = new Color();
  private floor: Mesh | null = null;

  order(car: PlayerCar, look: Look, into: HTMLCanvasElement): void {
    this.queue = this.queue.filter((o) => o.into !== into);
    this.queue.push({ car, look: { ...look }, into });
  }

  clear(): void {
    this.queue.length = 0;
  }

  /** Takes the next picture, if one was ordered. Always follow it with a normal frame. */
  next(gl: WebGLRenderer, street: Scene, sun: DirectionalLight, cars: Cars): void {
    const o = this.queue.shift();
    if (!o) return;
    const { scene, cam } = this;
    if (!this.floor) {
      this.floor = new Mesh(new PlaneGeometry(13, 13), new MeshBasicMaterial({ map: floorTexture(), depthWrite: false, toneMapped: false }));
      this.floor.rotation.x = -Math.PI / 2;
      this.floor.renderOrder = -100;
    }
    const model = cars.pose(o.car, o.look);
    // The same kind of light as outside, or every shader would be built a second time.
    scene.environment = street.environment;
    scene.environmentIntensity = 1.5;
    scene.children.length = 0;
    scene.children.push(sun, sun.target, this.floor, model);

    const u = world;
    const kept = [u.uFogD, u.uNight, u.uWet, u.uSnow, u.uFlash, u.uRain, u.uChop, u.uPulse, mirrored.uRefl, output.uScreen, output.uExposure, output.uOver].map((v) => [v, v.value] as const);
    const lamp = u.uLampCol.value.clone(), tube = u.uTunnel.value.clone(), dir = u.uSunDir.value.clone(), car = u.uCar.value.clone();
    const top = ambient.uAmbTop.value.clone(), low = ambient.uAmbLow.value.clone();
    const light = { color: sun.color.clone(), power: sun.intensity, at: sun.position.clone(), aim: sun.target.position.clone(), shade: sun.shadow.intensity };
    for (const [v] of kept) v.value = 0;
    u.uPulse.value = output.uScreen.value = 1;
    output.uExposure.value = 1;
    u.uLampCol.value.set(0);
    u.uTunnel.value.set(-1e5, 1e5);
    u.uSunDir.value.set(-0.5, 0.75, -0.45).normalize();
    u.uCar.value.set(0, 0, 0, 0);
    ambient.uAmbTop.value.setRGB(0.75, 0.85, 1);
    ambient.uAmbLow.value.setRGB(0.26, 0.28, 0.33);
    sun.color.setRGB(1, 0.96, 0.9);
    sun.intensity = 2.6;
    sun.position.copy(u.uSunDir.value).multiplyScalar(50);
    sun.target.position.set(0, 0, 0);
    sun.shadow.intensity = 0;

    // Seen from the front corner. The longest car just fills the picture, so sizes can be compared.
    const far = 16.4;
    cam.position.set(-Math.sin(0.72) * far, 3.5, -Math.cos(0.72) * far);
    cam.lookAt(0, 0.66, 0);
    const k = 1 / gl.getPixelRatio();
    gl.getClearColor(this.was);
    gl.setClearColor(this.wall);
    gl.setRenderTarget(null);
    gl.setViewport(0, 0, PHOTO.w * k, PHOTO.h * k);
    gl.setScissor(0, 0, PHOTO.w * k, PHOTO.h * k);
    gl.setScissorTest(true);
    gl.shadowMap.needsUpdate = false;
    gl.render(scene, cam);
    const { domElement } = gl;
    if (o.into.width !== PHOTO.w) Object.assign(o.into, { width: PHOTO.w, height: PHOTO.h });
    o.into.getContext('2d')?.drawImage(domElement, 0, domElement.height - PHOTO.h, PHOTO.w, PHOTO.h, 0, 0, PHOTO.w, PHOTO.h);
    o.into.classList.add('taken');

    gl.setScissorTest(false);
    gl.setViewport(0, 0, domElement.width * k, domElement.height * k);
    gl.setClearColor(this.was);
    for (const [v, value] of kept) v.value = value;
    u.uLampCol.value.copy(lamp);
    u.uTunnel.value.copy(tube);
    u.uSunDir.value.copy(dir);
    u.uCar.value.copy(car);
    ambient.uAmbTop.value.copy(top);
    ambient.uAmbLow.value.copy(low);
    sun.color.copy(light.color);
    sun.intensity = light.power;
    sun.position.copy(light.at);
    sun.target.position.copy(light.aim);
    sun.shadow.intensity = light.shade;
    cars.unpose();
  }
}
