import { describe, expect, test } from 'vitest';
import { PlaybackClock } from '../src/domain/playback';

describe('replay clock', () => {
  test.each([
    [0.5, 500],
    [1, 1000],
    [2, 2000],
    [4, 4000],
  ] as const)('advances at %sx', (speed, expected) => {
    const clock = new PlaybackClock(10_000);
    clock.speed = speed;
    clock.play();
    clock.tick(1000);
    expect(clock.position).toBe(expected);
  });

  test('pause holds the position and resume continues from it', () => {
    const clock = new PlaybackClock(10_000);
    clock.play();
    clock.tick(1500);
    clock.pause();
    clock.tick(5000);
    expect(clock.position).toBe(1500);
    clock.play();
    clock.tick(500);
    expect(clock.position).toBe(2000);
  });

  test('seek is clamped and reset returns to the start', () => {
    const clock = new PlaybackClock(10_000);
    clock.seek(99_999);
    expect(clock.position).toBe(10_000);
    clock.seek(-5);
    expect(clock.position).toBe(0);
    clock.seek(4000);
    clock.play();
    clock.reset();
    expect([clock.position, clock.playing]).toEqual([0, false]);
  });

  test('stops at the end and restarts from the beginning', () => {
    const clock = new PlaybackClock(1000);
    clock.play();
    clock.tick(5000);
    expect([clock.position, clock.playing]).toEqual([1000, false]);
    clock.play();
    expect(clock.position).toBe(0);
  });

  test('looping clocks wrap around', () => {
    const clock = new PlaybackClock(1000, { loop: true });
    clock.play();
    clock.tick(1200);
    expect(clock.position).toBe(200);
    expect(clock.playing).toBe(true);
  });
});

describe('live clock', () => {
  test('follows the growing end until the user looks back', () => {
    const clock = new PlaybackClock(1000, { live: true });
    clock.duration = 3000;
    clock.tick(16);
    expect(clock.position).toBe(3000);
    clock.seek(500);
    clock.duration = 4000;
    clock.tick(100);
    expect(clock.position).toBe(600);
    clock.goLive();
    expect([clock.position, clock.followingLive]).toEqual([4000, true]);
  });

  test('pausing falls behind; catching up rejoins live at 1x', () => {
    const clock = new PlaybackClock(1000, { live: true });
    clock.pause();
    clock.duration = 2000;
    clock.tick(1000);
    expect(clock.position).toBe(1000);
    clock.speed = 4;
    clock.play();
    clock.tick(300);
    expect([clock.position, clock.followingLive, clock.speed]).toEqual([2000, true, 1]);
  });
});
