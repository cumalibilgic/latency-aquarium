import type { Target } from './types';

/** Stable stand-in for a target's name, used on every shared picture and file. */
export const anonymousName = (index: number) => `Target ${index + 1}`;

/**
 * Remove everything that could identify a network: names are replaced too,
 * because people tend to name targets after hosts. The port stays, as it only
 * describes the kind of service.
 */
export function anonymizeTargets(targets: readonly Target[]): Target[] {
  return targets.map((target, index) => ({
    ...target,
    id: `t${index + 1}`,
    name: anonymousName(index),
    host: `host-${index + 1}.invalid`,
  }));
}
