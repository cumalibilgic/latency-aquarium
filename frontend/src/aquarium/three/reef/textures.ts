import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { clamp } from '../../math';
import { fbm, noise3, ridged } from '../noise';

const SIZE = 320;

/** Seamless surface detail: slope in red and green, height in blue, grain in alpha. */
function detail(height: (u: number, v: number) => number, strength: number, seed: number): DataTexture {
  const heights = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) heights[j * SIZE + i] = height(i / SIZE, j / SIZE);
  const at = (i: number, j: number) => heights[((j + SIZE) % SIZE) * SIZE + ((i + SIZE) % SIZE)]!;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0, k = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++, k += 4) {
      const dx = (at(i + 1, j) - at(i - 1, j)) * SIZE * strength;
      const dy = (at(i, j + 1) - at(i, j - 1)) * SIZE * strength;
      const n = Math.hypot(dx, dy, 1);
      data[k] = clamp((-dx / n) * 127.5 + 127.5, 0, 255);
      data[k + 1] = clamp((-dy / n) * 127.5 + 127.5, 0, 255);
      data[k + 2] = clamp(at(i, j) * 255, 0, 255);
      data[k + 3] = noise3(i / 1.6, j / 1.6, 0, seed, SIZE / 1.6) * 255;
    }
  }
  const texture = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export const rockDetail = () =>
  detail((u, v) => 0.6 * ridged(u * 5, v * 5, 0, 4, 11, 5) + 0.4 * fbm(u * 9, v * 9, 0, 4, 5, 9), 0.05, 3);

/** Ripples left by slow currents, with loose grains on top. */
export const sandDetail = () =>
  detail((u, v) => {
    const bend = fbm(u * 3, v * 3, 0, 3, 21, 3);
    const wave = Math.sin((v * 9 + bend * 2.4) * Math.PI * 2) * 0.5 + 0.5;
    return 0.42 * wave ** 1.5 + 0.38 * fbm(u * 6, v * 6, 0, 4, 9, 6) + 0.2 * noise3(u * 90, v * 90, 0, 4, 90);
  }, 0.028, 8);
