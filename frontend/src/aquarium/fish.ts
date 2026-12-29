import { seededRandom } from '../domain/demo';
import type { Condition } from '../domain/types';
import type { FishPose } from './fishArt';
import { clamp, damp, lerp, TAU } from './math';
import { speciesFor, type Species } from './species';

/** How a condition looks. Everything the viewer can notice is decided here. */
export interface Behaviour {
  /** Cruising speed in body lengths per second. */
  speed: number;
  /** Tail beats per second. */
  beat: number;
  bend: number;
  vitality: number;
  alpha: number;
  /** 0 = stays in its own lane, 1 = rests just above the sand. */
  sink: number;
  tilt: number;
  lid: number;
}

export const BEHAVIOUR: Record<Condition, Behaviour> = {
  steady: { speed: 0.42, beat: 1.15, bend: 1, vitality: 1, alpha: 1, sink: 0, tilt: 0, lid: 0 },
  elevated: { speed: 0.2, beat: 0.68, bend: 0.85, vitality: 0.8, alpha: 1, sink: 0.35, tilt: 0.05, lid: 0.3 },
  high: { speed: 0.075, beat: 0.36, bend: 0.65, vitality: 0.56, alpha: 0.96, sink: 0.72, tilt: 0.13, lid: 0.58 },
  offline: { speed: 0.012, beat: 0.12, bend: 0.22, vitality: 0, alpha: 0.42, sink: 1, tilt: 0.2, lid: 1 },
  recovering: { speed: 0.72, beat: 2, bend: 1.2, vitality: 0.92, alpha: 1, sink: 0, tilt: -0.12, lid: 0 },
  waiting: { speed: 0.06, beat: 0.3, bend: 0.4, vitality: 0.35, alpha: 0.6, sink: 0.1, tilt: 0, lid: 0 },
  nodata: { speed: 0.02, beat: 0.15, bend: 0.25, vitality: 0, alpha: 0.7, sink: 0.15, tilt: 0, lid: 0 },
};

export interface Tank {
  width: number;
  height: number;
  floorY: number;
  fishLength: number;
}

/** One swimming target. Position is presentation only; it never affects data. */
export class Fish {
  readonly species: Species;
  condition: Condition = 'waiting';
  private readonly lane: number;
  private readonly slot: number;
  private direction: 1 | -1;
  private readonly bobPhase: number;
  private readonly pace: number;
  private current: Behaviour = { ...BEHAVIOUR.waiting };
  private placed = false;
  readonly pose: FishPose;

  constructor(
    readonly targetId: string,
    index: number,
    count: number,
  ) {
    const random = seededRandom(31 * (index + 1));
    this.species = speciesFor(index);
    // Spread neighbours across lanes: 0, 3, 1, 4, 2, 5 rather than top to bottom.
    const half = Math.ceil(count / 2);
    const order = index % 2 ? (index - 1) / 2 + half : index / 2;
    this.lane = (order + 0.5) / count;
    this.slot = (((index * 0.618034) % 1) * count + 0.5) / count;
    this.direction = random() > 0.5 ? 1 : -1;
    this.bobPhase = random() * TAU;
    this.pace = 0.85 + random() * 0.3;
    this.pose = {
      x: 0,
      y: 0,
      length: 1,
      heading: this.direction,
      tilt: 0,
      phase: random() * TAU,
      bend: 1,
      vitality: 1,
      alpha: 1,
      depth: 0.55 + 0.45 * random(),
      lid: 0,
      ghost: 0,
    };
  }

  private laneY(tank: Tank, sink: number): number {
    const top = tank.height * 0.14;
    const bottom = tank.floorY - tank.height * 0.17;
    const floor = tank.floorY - tank.fishLength * 0.24 - 14;
    return lerp(lerp(top, bottom, this.lane), floor, sink);
  }

  place(tank: Tank): void {
    this.pose.length = tank.fishLength * this.species.size * lerp(0.84, 1.08, this.pose.depth);
    const margin = this.pose.length * 0.6;
    if (!this.placed) {
      this.pose.x = lerp(margin, tank.width - margin, clamp(this.slot, 0, 1));
      this.pose.y = this.laneY(tank, this.current.sink);
      this.placed = true;
    } else {
      this.pose.x = clamp(this.pose.x, margin, tank.width - margin);
      this.pose.y = Math.min(this.pose.y, tank.floorY);
    }
  }

  /** Jump straight to the look of the current condition, e.g. after a paused seek. */
  settle(tank: Tank): void {
    this.current = { ...BEHAVIOUR[this.condition] };
    this.pose.y = this.laneY(tank, this.current.sink);
    this.applyLook(0);
  }

  /** Fixed resting place used when motion is reduced. */
  rest(tank: Tank): void {
    const margin = this.pose.length * 0.6;
    this.pose.x = lerp(margin, tank.width - margin, clamp(this.slot, 0, 1));
    this.pose.heading = this.direction;
    this.pose.phase = 0.9;
    this.settle(tank);
  }

  nudge(dx: number, dy: number): void {
    this.pose.x += dx;
    this.pose.y += dy;
  }

  update(tank: Tank, dt: number, time: number): void {
    const goal = BEHAVIOUR[this.condition];
    const c = this.current;
    for (const key of Object.keys(c) as (keyof Behaviour)[]) c[key] = damp(c[key], goal[key], 2.1, dt);

    const p = this.pose;
    const margin = p.length * 0.6;
    if (p.x < margin) this.direction = 1;
    else if (p.x > tank.width - margin) this.direction = -1;

    p.heading = clamp(p.heading + (this.direction - p.heading) * Math.min(1, dt * 3.2), -1, 1);
    // Fish surge a little with every tail beat instead of gliding at constant speed.
    const surge = 1 + 0.14 * Math.sin(p.phase * 2);
    p.x += p.heading * c.speed * this.pace * surge * p.length * dt;

    const bob = Math.sin(time * 0.55 + this.bobPhase) * tank.height * 0.022 * (1 - c.sink * 0.8);
    const goalY = this.laneY(tank, c.sink) + bob;
    const before = p.y;
    p.y = damp(p.y, goalY, 1.1, dt);
    const climb = dt > 0 ? (p.y - before) / dt / p.length : 0;
    p.phase = (p.phase + TAU * c.beat * this.pace * dt) % (TAU * 1000);
    this.applyLook(clamp(climb * 0.7, -0.35, 0.35));
  }

  private applyLook(climbTilt: number): void {
    const c = this.current;
    const p = this.pose;
    p.bend = c.bend;
    p.vitality = c.vitality;
    p.alpha = c.alpha;
    p.lid = c.lid;
    p.tilt = c.tilt + climbTilt;
    p.ghost = this.condition === 'nodata' ? 1 : 0;
  }

  /** Bounding box half-extents used for hit testing and label placement. */
  get halfHeight(): number {
    return Math.max(...this.species.bottom) * this.pose.length;
  }
}
