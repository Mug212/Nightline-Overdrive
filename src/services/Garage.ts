import { cleanPlate, FACTORY, type Look, option, PLATE_FIRST, PLATE_PRICE, STYLE, STYLE_KINDS, type StyleKind } from '../config/style';
import { CAR_IDS, CARS, type CarId } from '../config/vehicles';

/** What the player has. Part of the save. */
export interface Owned {
  /** Night Credits. Earned by driving only. */
  credits: number;
  car: CarId;
  cars: CarId[];
  /** Bought looks as "kind:id". They fit every car. */
  styles: string[];
  looks: Record<CarId, Look>;
}

export const newOwned = (): Owned => ({ credits: 0, car: 'coupe', cars: CAR_IDS.filter((id) => CARS[id].price === 0), styles: [], looks: structuredClone(FACTORY) });

const MAX_CREDITS = 1e9;
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Turns anything found in storage into a valid garage. What cannot be read falls back one by one. */
export const parseOwned = (raw: unknown): Owned => {
  const o = newOwned(), d = record(raw);
  if (typeof d.credits === 'number' && Number.isFinite(d.credits)) o.credits = Math.min(MAX_CREDITS, Math.max(0, Math.floor(d.credits)));
  const cars: unknown[] = Array.isArray(d.cars) ? d.cars : [];
  o.cars = CAR_IDS.filter((id) => CARS[id].price === 0 || cars.includes(id));
  if (o.cars.includes(d.car as CarId)) o.car = d.car as CarId;
  const styles: unknown[] = Array.isArray(d.styles) ? d.styles : [];
  o.styles = STYLE_KINDS.flatMap((k) => STYLE[k].filter((s) => s.price > 0 && styles.includes(`${k}:${s.id}`)).map((s) => `${k}:${s.id}`));
  if (styles.includes('plate')) o.styles.push('plate');
  const looks = record(d.looks);
  for (const id of CAR_IDS) {
    const look = record(looks[id]);
    for (const k of STYLE_KINDS) if (typeof look[k] === 'string' && hasStyle(o, id, k, look[k])) o.looks[id][k] = look[k];
    if (o.styles.includes('plate') && typeof look.plate === 'string') o.looks[id].plate = cleanPlate(look.plate);
  }
  return o;
};

/** Free, bought, or the way this car came from the factory. */
const hasStyle = (o: Owned, car: CarId, kind: StyleKind, id: string): boolean => {
  const s = STYLE[kind].find((x) => x.id === id);
  return !!s && (s.price === 0 || FACTORY[car][kind] === id || o.styles.includes(`${kind}:${id}`));
};

/** The only place where credits are spent. Each call either does all of it or nothing. */
export class Garage {
  constructor(
    readonly own: Owned,
    private save: () => void,
  ) {}

  get look(): Look {
    return this.own.looks[this.own.car];
  }

  earn(credits: number): void {
    if (!(credits > 0)) return;
    this.own.credits = Math.min(MAX_CREDITS, this.own.credits + Math.floor(credits));
  }

  hasCar(id: CarId): boolean {
    return this.own.cars.includes(id);
  }

  has(kind: StyleKind, id: string, car = this.own.car): boolean {
    return hasStyle(this.own, car, kind, id);
  }

  get hasPlate(): boolean {
    return this.own.styles.includes('plate');
  }

  private pay(price: number): boolean {
    if (this.own.credits < price) return false;
    this.own.credits -= price;
    return true;
  }

  /** Buys the car and takes its seat. */
  buyCar(id: CarId): boolean {
    if (this.hasCar(id) || !this.pay(CARS[id].price)) return false;
    this.own.cars = CAR_IDS.filter((c) => c === id || this.own.cars.includes(c));
    this.own.car = id;
    this.save();
    return true;
  }

  chooseCar(id: CarId): boolean {
    if (!this.hasCar(id)) return false;
    this.own.car = id;
    this.save();
    return true;
  }

  /** Buys a look and puts it on the car that is standing there. */
  buyStyle(kind: StyleKind, id: string): boolean {
    const s = option(kind, id);
    if (s.id !== id || this.has(kind, id) || !this.pay(s.price)) return false;
    this.own.styles.push(`${kind}:${id}`);
    this.look[kind] = id;
    this.save();
    return true;
  }

  wear(kind: StyleKind, id: string): boolean {
    if (!this.has(kind, id)) return false;
    this.look[kind] = id;
    this.save();
    return true;
  }

  buyPlate(text: string): boolean {
    if (this.hasPlate || !this.pay(PLATE_PRICE)) return false;
    this.own.styles.push('plate');
    this.setPlate(text);
    return true;
  }

  setPlate(text: string): boolean {
    if (!this.hasPlate) return false;
    this.look.plate = cleanPlate(text).trim() || PLATE_FIRST;
    this.save();
    return true;
  }

  /** The cheapest car still missing, and how near it is. Null when all of them are in the garage. */
  goal(): { car: CarId; price: number; missing: number } | null {
    const next = CAR_IDS.filter((id) => !this.hasCar(id)).sort((a, b) => CARS[a].price - CARS[b].price)[0];
    return next ? { car: next, price: CARS[next].price, missing: Math.max(0, CARS[next].price - this.own.credits) } : null;
  }
}
