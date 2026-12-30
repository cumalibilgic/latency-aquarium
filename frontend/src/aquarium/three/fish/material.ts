import {
  Color,
  DoubleSide,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RGBADepthPacking,
  Vector2,
  Vector4,
  type IUniform,
} from 'three';
import { underwater, type WaterUniforms } from '../water';
import type { Skin } from './skin';
import type { Species3D } from './species';

/** Changed every frame. Everything else about a fish stays on the GPU. */
export interface FishUniforms {
  /** Phase of the body wave, its amplitude, bend of the spine, and how far the fins are raised. */
  uSwim: IUniform<Vector4>;
  /** Phase and strength of the pectoral stroke, turn direction, and resting angle. */
  uStroke: IUniform<Vector4>;
  uWave: IUniform<number>;
  uVitality: IUniform<number>;
  uGhost: IUniform<number>;
  uGlow: IUniform<number>;
}

/**
 * The spine is a curve: a wave that grows from head to tail, plus the arc of a
 * turn. Every cross-section is moved onto it and rotated with it, so the tail
 * continues the body instead of swinging like a hinge.
 */
const SWIM_GLSL = /* glsl */ `
  attribute vec3 aHinge;
  attribute float aFlex;
  attribute float aPart;
  uniform vec4 uSwim;
  uniform vec4 uStroke;
  uniform float uWave;

  /** Sideways offset of the spine in x, its slope in y. */
  vec2 spine(float s, float lag) {
    // Quietest just behind the head, which swings a little against the tail.
    float reach = 0.019 - 0.045 * s + 0.13 * s * s;
    float grow = -0.045 + 0.26 * s;
    float a = uSwim.x - s * uWave - lag;
    float q = s - 0.36;
    return vec2(
      uSwim.y * reach * sin(a) - uSwim.z * q * q,
      uSwim.y * (grow * sin(a) - reach * uWave * cos(a)) - 2.0 * uSwim.z * q
    );
  }

  void swim(inout vec3 p, inout vec3 n) {
    float lag = 0.0;
    if (aPart > 1.5) {
      vec3 arm = p - aHinge;
      if (aPart < 2.5) {
        arm.y *= uSwim.w;
        arm.x -= abs(arm.y) * (1.0 - uSwim.w) * 0.7;
        lag = aFlex * 0.55;
        arm.z += aFlex * aFlex * 0.018 * sin(uStroke.x * 0.7 + p.x * 17.0);
      } else if (aPart < 3.5) {
        arm.y *= 0.72 + 0.28 * uSwim.w;
        lag = aFlex * 0.5;
      } else if (aPart < 4.5) {
        float side = sign(aHinge.z);
        float beat = uStroke.x - aFlex * 1.25 + (side > 0.0 ? 0.0 : 0.35);
        // A quick push back, then a slower return.
        float stroke = sin(beat + 0.4 * sin(beat));
        float open = uStroke.w + uStroke.y * stroke + max(0.0, uStroke.z * side) * 0.55;
        // Rows back and forth, with the blade tilting through each stroke.
        float c = cos(open), d = sin(open);
        arm = vec3(arm.x * c, arm.y, -arm.x * d * side);
        float tilt = 0.42 * uStroke.y * cos(uStroke.x - aFlex * 0.8);
        arm.x += arm.y * tilt * d;
        n = normalize(vec3(d * 0.8, 0.25, side * c));
      } else {
        arm.y *= 0.55 + 0.45 * uSwim.w;
        arm.z += aFlex * aFlex * 0.03 * sin(uStroke.x * 0.6 + aHinge.z * 40.0);
        lag = aFlex * 0.7;
      }
      p = aHinge + arm;
    }
    float s = 0.5 - p.x;
    vec2 curve = spine(s, lag);
    float c = inversesqrt(1.0 + curve.y * curve.y);
    float d = curve.y * c;
    p = vec3(p.x + p.z * d, p.y, curve.x + p.z * c);
    n = vec3(n.x * c + n.z * d, n.y, n.z * c - n.x * d);
  }
`;

const VERTEX_NORMAL = /* glsl */ `
  vec3 swimPosition = position;
  swim(swimPosition, objectNormal);
  vPart = aPart;
  vFin = uv;
`;

const HEAD = /* glsl */ `
  varying float vPart;
  varying vec2 vFin;
`;

const STATE_GLSL = /* glsl */ `
  ${HEAD}
  uniform float uVitality;
  uniform float uGhost;
  uniform float uGlow;
  vec3 fade(vec3 c) {
    float grey = dot(c, vec3(0.3, 0.55, 0.15));
    // Water takes some colour even from a healthy fish.
    c = mix(vec3(grey), c, 0.84);
    return mix(vec3(0.5, 0.58, 0.64) * (grey * 0.72 + 0.045), c, uVitality);
  }
`;

/** Shared ending: selection rim, and the see-through outline that means "no data". */
const STATE_LIGHT = /* glsl */ `
  float rim = pow(1.0 - clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0), 2.4);
  outgoingLight += vec3(0.16, 0.72, 0.74) * rim * (0.05 + uGlow * 0.42);
  float veil = pow(1.0 - clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0), 1.3);
  outgoingLight = mix(outgoingLight, vec3(0.62, 0.9, 1.0) * (0.42 + 0.7 * veil), uGhost);
`;

export interface FishMaterials {
  body: MeshPhysicalMaterial;
  fins: MeshStandardMaterial;
  bodyDepth: MeshDepthMaterial;
  finDepth: MeshDepthMaterial;
  uniforms: FishUniforms;
}

export function createFishMaterials(species: Species3D, skin: Skin, water: WaterUniforms): FishMaterials {
  const uniforms: FishUniforms = {
    uSwim: { value: new Vector4(0, 1, 0, 1) },
    uStroke: { value: new Vector4(0, 0.3, 0, 0.5) },
    uWave: { value: species.swim.wave },
    uVitality: { value: 1 },
    uGhost: { value: 0 },
    uGlow: { value: 0 },
  };
  const vertex = {
    vertexHead: HEAD + SWIM_GLSL,
    vertexNormal: VERTEX_NORMAL,
    vertexPosition: 'transformed = swimPosition;',
  };

  const body = underwater(
    new MeshPhysicalMaterial({
      map: skin.color.texture,
      normalMap: skin.relief.texture,
      normalScale: new Vector2(1.1, 1.1),
      roughness: 0.44,
      clearcoat: 0.42,
      clearcoatRoughness: 0.3,
      transparent: true,
    }),
    water,
    {
      key: 'fish-body',
      uniforms: { ...uniforms, uIris: { value: new Color(species.eye.iris) } },
      ...vertex,
      fragmentHead: `${STATE_GLSL}\nuniform vec3 uIris;`,
      fragmentColor: /* glsl */ `
        bool isEye = vPart > 0.5;
        if (isEye) {
          float r = length(vFin);
          vec3 iris = uIris * (0.55 + 0.9 * smoothstep(0.42, 0.72, r));
          float fibre = 0.86 + 0.14 * sin(atan(vFin.y, vFin.x) * 26.0);
          vec3 eye = mix(vec3(0.004), iris * fibre, smoothstep(0.47, 0.5, r));
          eye = mix(eye, vec3(0.82, 0.76, 0.58), (1.0 - smoothstep(0.02, 0.045, abs(r - 0.52))) * 0.55);
          diffuseColor.rgb = mix(eye, vec3(0.012), smoothstep(0.82, 0.93, r));
        }
        diffuseColor.rgb = fade(diffuseColor.rgb);`,
      fragmentNormal: /* glsl */ `
        if (isEye) { normal = nonPerturbedNormal; roughnessFactor = 0.06; }`,
      fragmentLight: /* glsl */ `
        ${STATE_LIGHT}
        // Scales shimmer where the flank turns away from the viewer.
        float facing = clamp(abs(dot(normal, geometryViewDir)), 0.0, 1.0);
        vec3 pearl = 0.6 + 0.4 * cos(6.2832 * (facing * 1.2 + vec3(0.0, 0.33, 0.67)));
        if (!isEye) outgoingLight += pearl * sunlight * uVitality * (1.0 - uGhost) * 0.07 * (1.0 - facing) * (0.4 + facing);
        // Hatched like the gaps in the timeline.
        float hatch = sin((vMapUv.x * 1.4 + vMapUv.y) * 95.0);
        float soft = max(fwidth(hatch), 1e-3);
        hatch = smoothstep(-soft, soft, hatch);
        diffuseColor.a = mix(1.0, 0.14 + 0.24 * hatch + 0.62 * veil, uGhost);`,
    },
  );

  const fins = underwater(
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: DoubleSide, transparent: true }),
    water,
    {
      key: 'fish-fins',
      uniforms: {
        ...uniforms,
        uEdge: { value: new Color(species.fin.edge) },
        uFin: { value: new Vector2(species.fin.edgeWidth, species.fin.opacity) },
      },
      ...vertex,
      fragmentHead: `${STATE_GLSL}\nuniform vec3 uEdge;\nuniform vec2 uFin;\nbool thin = false;`,
      fragmentColor: /* glsl */ `
        // Rays branch towards the edge, with thin membrane between them.
        float branch = vFin.x * (vFin.y > 0.52 ? 2.0 : 1.0);
        float across = abs(fract(branch) - 0.5) * 2.0;
        float ray = smoothstep(0.35, 0.95, across);
        float detail = 1.0 - smoothstep(0.25, 0.7, fwidth(branch));
        ray = mix(0.45, ray, detail);
        float ragged = 0.012 * sin(vFin.x * 6.2831) * detail;
        float edge = smoothstep(1.0 - uFin.x - 0.03, 1.0 - uFin.x + 0.03, vFin.y + ragged);
        diffuseColor.rgb *= 0.72 + 0.42 * ray;
        diffuseColor.rgb = fade(mix(diffuseColor.rgb, uEdge, edge));
        diffuseColor.a = uFin.y * mix(1.0, 0.62 + 0.38 * ray, smoothstep(0.1, 0.7, vFin.y));
        diffuseColor.a *= 1.0 - smoothstep(0.97, 1.0, vFin.y + ragged);
        // Pectoral fins are the thinnest: mostly clear membrane between fine rays.
        thin = vPart > 3.5 && vPart < 4.5;
        if (thin) diffuseColor.a *= mix(0.8, 0.12 + 0.6 * ray, smoothstep(0.0, 0.55, vFin.y));`,
      fragmentLight: /* glsl */ `
        ${STATE_LIGHT}
        // Light shines through the membrane.
        outgoingLight += diffuseColor.rgb * sunlight * (thin ? 0.12 : 0.3) * (1.0 - uGhost);
        diffuseColor.a *= mix(1.0, 0.55, uGhost);`,
    },
  );

  const depth = (side: typeof DoubleSide | undefined) => {
    const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, ...(side && { side }) });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${SWIM_GLSL}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvec3 swimNormal = vec3(0.0, 0.0, 1.0);\nswim(transformed, swimNormal);`,
        );
    };
    material.customProgramCacheKey = () => 'water:fish-depth';
    return material;
  };
  return { body, fins, bodyDepth: depth(undefined), finDepth: depth(DoubleSide), uniforms };
}
