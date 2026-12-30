import { expect, it } from 'vitest';

const sources = import.meta.glob<string>('../src/aquarium/three/**/*.ts', { query: '?raw', import: 'default', eager: true });

/** GLSL leaves both undefined. Some drivers return the expected value, others garbage. */
it('shaders avoid reversed smoothstep edges and squares written as pow()', () => {
  const problems: string[] = [];
  let checked = 0;
  for (const [file, source] of Object.entries(sources)) {
    for (const [call, low, high] of source.matchAll(/\bsmoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)) {
      checked++;
      if (Number(low) >= Number(high)) problems.push(`${file}: ${call}`);
    }
    // A square needs no pow(), which is undefined for negative numbers.
    for (const [call] of source.matchAll(/\bpow\([^;\n]*,\s*2\.0\)/g)) problems.push(`${file}: ${call}`);
  }
  expect(checked).toBeGreaterThan(40);
  expect(problems).toEqual([]);
});
