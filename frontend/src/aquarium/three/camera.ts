import { PerspectiveCamera, Vector3 } from 'three';
import type { Insets } from '../view';
import { clamp, lerp } from '../math';

/** Vertical angle of the free area between the panels, in degrees. */
const VIEW_ANGLE = 38;
const HOME = { x: 0, y: 4.75, z: 0, yaw: 0, pitch: 0.012, distance: 15 };
/** Below this shape the camera steps back, so a phone still shows the whole tank. */
const ROOMY_ASPECT = 1.5;
const LIMITS = { yaw: 0.42, down: -0.1, up: 0.36, near: 4.2, far: 22 };
const FOLLOW_DISTANCE = 6.4;

/** Critically damped: starts and stops softly, even when the goal changes midway. */
class Spring {
  velocity = 0;
  constructor(public value: number) {}

  step(goal: number, smoothTime: number, dt: number): void {
    const omega = 2 / smoothTime;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.value - goal;
    const temp = (this.velocity + omega * change) * dt;
    this.velocity = (this.velocity - omega * temp) * decay;
    this.value = goal + (change + temp) * decay;
  }

  jump(goal: number): void {
    this.value = goal;
    this.velocity = 0;
  }
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Orbit within limits, soft flights to a fish and back, and an optional slow drift. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(VIEW_ANGLE, 1, 0.1, 120);
  drift = true;
  private width = 1;
  private height = 1;
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** What the picture uses: follows `insets` softly, so panels can come and go without a cut. */
  private readonly shown: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private yaw = HOME.yaw;
  private pitch = HOME.pitch;
  /** Zoom chosen by the viewer; 1 is the default distance. */
  private scale = 1;
  private subject: (() => Point3) | null = null;
  private time = 0;
  private sway = 0;
  private readonly now = {
    x: new Spring(HOME.x),
    y: new Spring(HOME.y),
    z: new Spring(HOME.z),
    yaw: new Spring(HOME.yaw),
    pitch: new Spring(HOME.pitch),
    distance: new Spring(HOME.distance),
  };

  get following(): boolean {
    return this.subject !== null;
  }

  /** The area not covered by panels, in CSS pixels. */
  get free(): { x: number; y: number; width: number; height: number } {
    const { top, right, bottom, left } = this.insets;
    return {
      x: left,
      y: top,
      width: Math.max(1, this.width - left - right),
      height: Math.max(1, this.height - top - bottom),
    };
  }

  get aspect(): number {
    return this.free.width / this.free.height;
  }

  /** Distance that shows the whole tank. */
  get homeDistance(): number {
    return clamp(HOME.distance * Math.max(1, ROOMY_ASPECT / this.aspect), HOME.distance, LIMITS.far);
  }

  resize(width: number, height: number, insets: Insets): void {
    this.width = width;
    this.height = height;
    this.insets = insets;
    this.project();
  }

  /** Take the current layout at once, before the first picture. */
  place(): void {
    this.settleInsets(0, true);
  }

  private settleInsets(dt: number, still: boolean): void {
    let moved = false;
    for (const side of Object.keys(this.shown) as (keyof Insets)[]) {
      const rest = this.insets[side] - this.shown[side];
      if (rest === 0) continue;
      moved = true;
      if (still || Math.abs(rest) < 0.25) this.shown[side] = this.insets[side];
      else this.shown[side] += rest * (1 - Math.exp(-dt * 5));
    }
    if (moved) this.project();
  }

  /** Centre the tank in the free area while still drawing behind the panels. */
  private project(): void {
    const { camera, width, height, shown: insets } = this;
    const free = Math.max(1, height - insets.top - insets.bottom);
    const half = Math.tan((VIEW_ANGLE * Math.PI) / 360) * (height / free);
    camera.fov = (Math.atan(half) * 360) / Math.PI;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, (insets.right - insets.left) / 2, (insets.bottom - insets.top) / 2, width, height);
    camera.updateProjectionMatrix();
  }

  /** Half the visible width at a depth, seen from the default position. */
  halfWidthAt(z: number): number {
    return Math.tan((VIEW_ANGLE * Math.PI) / 360) * (this.homeDistance - z) * this.aspect;
  }

  follow(subject: (() => Point3) | null): void {
    if (subject && !this.subject) this.scale = 1;
    if (!subject && this.subject) this.scale = 1;
    this.subject = subject;
  }

  orbit(dx: number, dy: number): void {
    this.yaw = clamp(this.yaw - dx * 0.0032, -LIMITS.yaw, LIMITS.yaw);
    this.pitch = clamp(this.pitch + dy * 0.0026, LIMITS.down, LIMITS.up);
  }

  zoom(factor: number): void {
    const base = this.subject ? FOLLOW_DISTANCE : this.homeDistance;
    this.scale = clamp(this.scale * factor, LIMITS.near / base, Math.min(1.35, LIMITS.far / base));
  }

  reset(): void {
    this.yaw = HOME.yaw;
    this.pitch = HOME.pitch;
    this.scale = 1;
    this.subject = null;
  }

  private goal() {
    const subject = this.subject?.();
    const base = subject ? FOLLOW_DISTANCE * Math.max(1, 1.1 / this.aspect) : this.homeDistance;
    const distance = clamp(base * this.scale, LIMITS.near, LIMITS.far);
    // Closer views may look around more of the tank without leaving it.
    return {
      x: subject?.x ?? HOME.x,
      y: subject ? lerp(subject.y, HOME.y, 0.06) : HOME.y,
      z: subject?.z ?? HOME.z,
      yaw: this.yaw + Math.sin(this.time * 0.075) * 0.075 * this.sway,
      pitch: this.pitch + Math.sin(this.time * 0.053 + 1) * 0.012 * this.sway,
      distance: distance * (1 + Math.sin(this.time * 0.041 + 2) * 0.022 * this.sway),
    };
  }

  /** `still` jumps instead of flying, for people who are sensitive to motion. */
  update(dt: number, still: boolean): void {
    this.settleInsets(dt, still);
    this.sway = still ? 0 : this.sway + ((this.drift ? 1 : 0) - this.sway) * Math.min(1, dt * 0.8);
    this.time += dt * this.sway;
    const goal = this.goal();
    const { now } = this;
    for (const key of Object.keys(now) as (keyof typeof now)[]) {
      if (still) now[key].jump(goal[key]);
      else now[key].step(goal[key], key === 'yaw' || key === 'pitch' ? 0.42 : 0.85, Math.min(dt, 0.1));
    }
    const flat = Math.cos(now.pitch.value) * now.distance.value;
    const { camera } = this;
    camera.position.set(
      now.x.value + Math.sin(now.yaw.value) * flat,
      clamp(now.y.value + Math.sin(now.pitch.value) * now.distance.value, 0.9, 10),
      now.z.value + Math.cos(now.yaw.value) * flat,
    );
    camera.lookAt(new Vector3(now.x.value, now.y.value, now.z.value));
    camera.updateMatrixWorld();
  }
}
