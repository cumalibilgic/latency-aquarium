import { seededRandom } from '../../../domain/demo';
import type { Condition } from '../../../domain/types';
import { clamp, damp, lerp, TAU } from '../../math';
import type { Species3D } from './species';

/** How a condition looks in 3D. Everything the viewer can notice is decided here. */
export interface Look {
  /** Cruising speed in body lengths per second. */
  speed: number;
  /** Tail beats per second. */
  beat: number;
  amplitude: number;
  /** Strength of the pectoral fins. */
  flap: number;
  /** How far the fins are raised, 0-1. */
  spread: number;
  /** Colour, 0 = grey. */
  vitality: number;
  /** See-through outline; reserved for missing data. */
  ghost: number;
  /** 0 = own lane near the light, 1 = just above the sand. */
  sink: number;
  /** Leaning to the side, in radians. */
  list: number;
  /** Restless changes of course, in radians. */
  waver: number;
}

export const LOOK: Record<Condition, Look> = {
  steady: { speed: 0.36, beat: 1.25, amplitude: 1, flap: 0.3, spread: 0.92, vitality: 1, ghost: 0, sink: 0, list: 0, waver: 0.05 },
  elevated: { speed: 0.22, beat: 0.85, amplitude: 0.85, flap: 0.42, spread: 0.78, vitality: 0.86, ghost: 0, sink: 0.3, list: 0.04, waver: 0.34 },
  high: { speed: 0.1, beat: 0.5, amplitude: 0.62, flap: 0.4, spread: 0.6, vitality: 0.6, ghost: 0, sink: 0.66, list: 0.1, waver: 0.2 },
  offline: { speed: 0.014, beat: 0.2, amplitude: 0.2, flap: 0.12, spread: 0.4, vitality: 0.04, ghost: 0, sink: 1, list: 0.3, waver: 0 },
  recovering: { speed: 0.56, beat: 2, amplitude: 1.2, flap: 0.34, spread: 1, vitality: 0.95, ghost: 0, sink: 0, list: 0, waver: 0 },
  waiting: { speed: 0.07, beat: 0.45, amplitude: 0.4, flap: 0.36, spread: 0.7, vitality: 0.45, ghost: 0, sink: 0.12, list: 0, waver: 0 },
  nodata: { speed: 0.03, beat: 0.25, amplitude: 0.3, flap: 0.2, spread: 0.7, vitality: 0.3, ghost: 1, sink: 0.18, list: 0, waver: 0 },
};

/** The part of the tank fish may use, in world units. */
export interface Volume {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  /** Height of sand and rocks. */
  floorAt(x: number, z: number): number;
}

const angleTo = (from: number, to: number) => {
  const d = (to - from) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
};

/** One swimming target. Movement is presentation only; it never affects data. */
export class Swimmer {
  x = 0;
  y = 0;
  z = 0;
  /** Direction of travel: 0 is right, a quarter turn is away from the viewer. */
  yaw: number;
  pitch = 0;
  roll = 0;
  yawRate = 0;
  /** Body wave and pectoral stroke. */
  phase: number;
  stroke: number;
  length = 1;
  condition: Condition = 'waiting';
  /** The fish the camera follows swims in front, where nothing hides it. */
  featured = false;
  look: Look = { ...LOOK.waiting };
  /** Reaches from the centre to the lower edge, fins included. */
  readonly drop: number;
  private readonly girth: number;
  private readonly lane: number;
  private readonly slot: number;
  private readonly depth: number;
  private readonly tempo: number;
  private readonly bobPhase: number;
  private readonly random: () => number;
  private goalX = 0;
  private goalZ = 0;
  private patience = 0;
  private pushX = 0;
  private pushY = 0;
  private pushZ = 0;
  private climb = 0;

  constructor(
    readonly targetId: string,
    index: number,
    count: number,
    readonly species: Species3D,
  ) {
    this.random = seededRandom(97 * (index + 1));
    // Spread neighbours across lanes: 0, 3, 1, 4, 2, 5 rather than top to bottom.
    const half = Math.ceil(count / 2);
    const order = index % 2 ? (index - 1) / 2 + half : index / 2;
    this.lane = count > 1 ? order / (count - 1) : 0.6;
    this.slot = (((index * 0.618034 + 0.12) % 1) * count + 0.5) / (count + 0.6);
    this.depth = (index * 0.381966 + 0.35) % 1;
    this.tempo = 0.86 + this.random() * 0.28;
    this.bobPhase = this.random() * TAU;
    this.phase = this.random() * TAU;
    this.stroke = this.random() * TAU;
    this.yaw = this.random() > 0.5 ? 0 : Math.PI;
    const body = Math.max(...species.top, ...species.bottom);
    this.girth = body * 0.96;
    this.drop = Math.max(...species.bottom) + species.anal.height * 0.45;
  }

  /** How hard the tail works: fish beat a few times, then glide. */
  effort = 1;

  /** Head, middle and tail spheres stand in for the body when keeping distance. */
  get radius(): number {
    return this.girth * this.length + 0.1;
  }

  private heightGoal(volume: Volume, time: number): number {
    const { look, length } = this;
    const reach = Math.max(...this.species.top) * length;
    const top = volume.maxY - reach;
    const lane = lerp(top, Math.min(top, 2.5 + this.drop * length * 0.6), this.lane);
    const floor = volume.floorAt(this.x, this.z) + this.drop * length * 0.92 + 0.1;
    const bob = Math.sin(time * 0.42 * this.tempo + this.bobPhase) * 0.24 * this.species.swim.bob;
    return Math.max(floor, lerp(lane + bob, floor, look.sink));
  }

  /** Take the resting place and the final look of the current condition at once. */
  settle(volume: Volume): void {
    this.look = { ...LOOK[this.condition] };
    this.x = lerp(volume.minX, volume.maxX, clamp(this.slot, 0, 1));
    this.z = lerp(volume.minZ, volume.maxZ, this.depth);
    this.y = this.heightGoal(volume, 0);
    this.yaw = Math.cos(this.yaw) >= 0 ? 0.12 : Math.PI - 0.12;
    this.pitch = 0;
    this.roll = this.look.list;
    this.yawRate = this.climb = 0;
    this.pushX = this.pushY = this.pushZ = 0;
    this.patience = 0;
    this.effort = 1;
  }

  /** Stay inside a volume that changed size, without a visible jump inside it. */
  confine(volume: Volume): void {
    this.x = clamp(this.x, volume.minX, volume.maxX);
    this.z = clamp(this.z, volume.minZ, volume.maxZ);
    this.patience = 0;
  }

  /** Something is too close. Direction points away from it. */
  push(x: number, y: number, z: number): void {
    this.pushX += x;
    this.pushY += y;
    this.pushZ += z;
  }

  private chooseCourse(volume: Volume, others: readonly Swimmer[]): void {
    const middle = (volume.minX + volume.maxX) / 2;
    const half = (volume.maxX - volume.minX) / 2;
    // Mostly across the view, so the fish show their sides, and towards open water.
    let best = -Infinity;
    for (let i = 0; i < 5; i++) {
      const x = middle + half * (this.random() * 2 - 1);
      let room = Math.min(Math.abs(x - this.x), half) * 0.6;
      for (const other of others) {
        if (other !== this) room -= Math.max(0, half * 0.7 - Math.abs((other.look.speed > 0.06 ? other.goalX : other.x) - x));
      }
      if (room <= best) continue;
      best = room;
      this.goalX = x;
    }
    this.goalZ = this.featured ? volume.maxZ : clamp(this.z + (this.random() - 0.5) * 3.4, volume.minZ, volume.maxZ);
    this.patience = 14 + this.random() * 10;
  }

  /** `ease` is how quickly a new condition shows, in 1/seconds. */
  update(volume: Volume, dt: number, time: number, ease: number, others: readonly Swimmer[] = []): void {
    const goal = LOOK[this.condition];
    const { look, species, length } = this;
    for (const key of Object.keys(look) as (keyof Look)[]) look[key] = damp(look[key], goal[key], ease, dt);

    this.patience -= dt * (0.25 + look.speed * 2);
    if (this.patience <= 0 || Math.abs(this.goalX - this.x) < length * 0.4) this.chooseCourse(volume, others);

    // Steering. A tired fish keeps showing its side instead of finishing a turn.
    let desired = Math.atan2(-(this.goalZ - this.z), this.goalX - this.x);
    if (look.speed < 0.06) desired = Math.cos(this.yaw) >= 0 ? 0.14 : Math.PI - 0.14;
    desired += look.waver * Math.sin(time * 0.9 * this.tempo + this.bobPhase * 2);
    const crowding = Math.hypot(this.pushX, this.pushZ);
    if (crowding > 0.05 && look.speed > 0.06) {
      const away = Math.atan2(-this.pushZ, this.pushX);
      desired += clamp(angleTo(desired, away), -0.9, 0.9) * Math.min(1, crowding);
    }
    const agility = 0.3 + look.speed * 2.3;
    const wanted = clamp(angleTo(this.yaw, desired) * 1.5, -agility, agility);
    this.yawRate = damp(this.yawRate, wanted, 2.6, dt);
    this.yaw = (this.yaw + this.yawRate * dt) % TAU;

    // Height comes from swimming up or down, and from slow buoyancy when there is little speed.
    const rise = this.heightGoal(volume, time) - this.y;
    const climb = clamp(rise * 0.85, -0.62, 0.95) * (0.55 + look.speed * 1.1);
    this.climb = damp(this.climb, climb, 1.8, dt);
    const speed = look.speed * species.swim.pace * this.tempo * length;
    const pitch = clamp(Math.atan2(this.climb * 0.8, speed + 0.55), -0.5, 0.62);
    this.pitch = damp(this.pitch, pitch, 2.4, dt);
    this.roll = damp(this.roll, clamp(-this.yawRate * 0.3, -0.4, 0.4) + look.list, 2, dt);

    // Fish surge a little with every tail beat, and brake while turning.
    const bout = 0.5 + 0.5 * Math.sin(time * 0.62 * this.tempo + this.bobPhase * 3);
    const work = 0.72 + 0.36 * bout * bout * (3 - 2 * bout)
      + 0.3 * clamp(Math.abs(this.yawRate), 0, 1) + 0.35 * clamp(this.climb, 0, 1);
    this.effort = damp(this.effort, work, 1.6, dt);
    const surge = (0.86 + 0.15 * this.effort) * (1 + 0.1 * Math.sin(this.phase * 2));
    const forward = speed * surge * (1 - 0.35 * clamp(Math.abs(this.yawRate), 0, 1));
    this.x += (Math.cos(this.yaw) * forward + this.pushX) * dt;
    this.z += (-Math.sin(this.yaw) * forward + this.pushZ) * dt;
    this.y += (this.climb + this.pushY) * dt;
    const settle = Math.exp(-4 * dt);
    this.pushX *= settle;
    this.pushY *= settle;
    this.pushZ *= settle;
    this.contain(volume);

    const pace = 0.55 + 0.5 * this.effort;
    this.phase = (this.phase + TAU * look.beat * species.swim.beat * this.tempo * pace * dt) % (TAU * 500);
    this.stroke = (this.stroke + TAU * (0.55 + look.beat * 0.5) * species.swim.beat * this.tempo * dt) % (TAU * 500);
  }

  contain(volume: Volume): void {
    this.x = clamp(this.x, volume.minX, volume.maxX);
    this.z = clamp(this.z, volume.minZ, volume.maxZ);
    const floor = volume.floorAt(this.x, this.z) + this.drop * this.length * 0.82;
    this.y = clamp(this.y, floor, volume.maxY - this.girth * this.length * 0.6);
  }

  /** Centre of the head, middle or tail sphere. */
  sphere(i: -1 | 0 | 1): [number, number, number] {
    const reach = i * this.length * (i < 0 ? 0.46 : 0.3);
    const flat = Math.cos(this.pitch) * reach;
    return [this.x + Math.cos(this.yaw) * flat, this.y + Math.sin(this.pitch) * reach, this.z - Math.sin(this.yaw) * flat];
  }
}

const SPHERES = [-1, 0, 1] as const;

/** Deepest overlap between two fish: how far, and which way `b` has to go. */
export function overlap(a: Swimmer, b: Swimmer): { depth: number; x: number; y: number; z: number } | null {
  const reach = a.radius + b.radius;
  const far = reach + (a.length + b.length) * 0.5;
  if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 > far * far) return null;
  let best: { depth: number; x: number; y: number; z: number } | null = null;
  for (const i of SPHERES) {
    const p = a.sphere(i);
    for (const j of SPHERES) {
      const q = b.sphere(j);
      const x = q[0] - p[0];
      const y = q[1] - p[1];
      const z = q[2] - p[2];
      const distance = Math.hypot(x, y, z);
      const depth = reach - distance;
      if (depth > 0 && depth > (best?.depth ?? 0)) {
        // Two fish in exactly the same place still need a way out.
        best = distance > 1e-4
          ? { depth, x: x / distance, y: y / distance, z: z / distance }
          : { depth, x: 0, y: 1, z: 0 };
      }
    }
  }
  return best;
}

/** Keep every pair apart: gently while there is room, firmly once they would touch. */
export function separate(fish: readonly Swimmer[], volume: Volume, dt: number): void {
  for (let i = 0; i < fish.length; i++) {
    for (let j = i + 1; j < fish.length; j++) {
      const a = fish[i]!;
      const b = fish[j]!;
      const hit = overlap(a, b);
      if (!hit) continue;
      const force = Math.min(hit.depth, 0.8) * 7 * dt;
      a.push(-hit.x * force, -hit.y * force, -hit.z * force);
      b.push(hit.x * force, hit.y * force, hit.z * force);
      const firm = Math.max(0, hit.depth - (a.radius + b.radius) * 0.2) * Math.min(1, dt * 5);
      if (firm > 0) {
        for (const [f, sign] of [[a, -1], [b, 1]] as const) {
          f.x += sign * hit.x * firm;
          f.y += sign * hit.y * firm;
          f.z += sign * hit.z * firm;
          f.contain(volume);
        }
      }
    }
  }
}

/**
 * Fish at different depths never touch, yet can hide each other from the
 * viewer. Ease them apart across the view, and clear the space in front of a
 * featured fish.
 */
export function compose(fish: readonly Swimmer[], volume: Volume, dt: number): void {
  for (let i = 0; i < fish.length; i++) {
    for (let j = i + 1; j < fish.length; j++) {
      const a = fish[i]!;
      const b = fish[j]!;
      const lead = a.featured ? a : b.featured ? b : null;
      const x = b.x - a.x;
      const y = b.y - a.y;
      const wide = (a.length + b.length) * (lead ? 0.75 : 0.56);
      // Leaves room for the name between two fish.
      const tall = (a.radius + b.radius) * (lead ? 1.5 : 1.15) + (lead ? 0 : 0.45);
      const distance = Math.hypot(x / wide, y / tall);
      if (distance >= 1) continue;
      const force = (1 - distance) * (lead ? 4.6 : 4) * dt;
      const flat = Math.hypot(x, y) || 1;
      // Fish that rest on the sand can only make room sideways.
      const resting = Math.min(1, a.look.sink + b.look.sink);
      const sideways = (x / flat || (i % 2 ? 1 : -1)) * force * (0.55 + 0.75 * resting);
      const upward = (y / flat || 1) * force * (1 - 0.8 * resting);
      if (a !== lead) a.push(-sideways, -upward, 0);
      if (b !== lead) b.push(sideways, upward, 0);
    }
  }
  const lead = fish.find((f) => f.featured);
  if (!lead) return;
  lead.push(0, 0, clamp(volume.maxZ - lead.z, 0, 1) * 5 * dt);
  for (const f of fish) {
    if (f !== lead) f.push(0, 0, clamp(lead.z - 1.6 - f.z, -1, 0) * 5 * dt);
  }
}

const MAX_STEP = 1 / 30;

export function stepSchool(fish: readonly Swimmer[], volume: Volume, dt: number, time: number, ease: number): void {
  const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    for (const f of fish) f.update(volume, h, time - dt + h * (i + 1), ease, fish);
    compose(fish, volume, h);
    separate(fish, volume, h);
  }
}

/** Resting places without overlaps, for a tank that does not move. */
export function settleSchool(fish: readonly Swimmer[], volume: Volume): void {
  for (const f of fish) f.settle(volume);
  for (let i = 0; i < 80; i++) separate(fish, volume, MAX_STEP);
}
