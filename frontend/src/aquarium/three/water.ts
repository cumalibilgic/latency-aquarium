import { Color, Vector3, type IUniform, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';

/** Height of the water surface. The sand lies around 0. */
export const SURFACE_Y = 11;
/** Size in world units of one repeat of the caustics texture. */
export const CAUSTIC_TILE = 8.5;

export interface WaterUniforms {
  uTime: IUniform<number>;
  uSun: IUniform<Vector3>;
  uCaustics: IUniform<Texture | null>;
  uCausticStrength: IUniform<number>;
  uClear: IUniform<number>;
  uDeep: IUniform<Color>;
  uMid: IUniform<Color>;
  uLight: IUniform<Color>;
}

/** One set of uniforms, shared by reference with every material in the tank. */
export function createWaterUniforms(): WaterUniforms {
  return {
    uTime: { value: 0 },
    uSun: { value: new Vector3(-0.36, 1, 0.4).normalize() },
    uCaustics: { value: null },
    uCausticStrength: { value: 1 },
    // Water close to the camera is treated as clear, like looking through the glass.
    uClear: { value: 11.5 },
    uDeep: { value: new Color(0.0012, 0.009, 0.026) },
    uMid: { value: new Color(0.002, 0.03, 0.066) },
    uLight: { value: new Color(0.022, 0.18, 0.255) },
  };
}

/**
 * Colour of the water itself, and what it does to light on the way to the eye:
 * red disappears first, and distance fades into the tint behind it.
 */
export const WATER_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSun;
  uniform sampler2D uCaustics;
  uniform float uCausticStrength;
  uniform float uClear;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uLight;
  const float SURFACE_Y = ${SURFACE_Y.toFixed(1)};

  vec3 waterTint(vec3 dir) {
    vec3 c = mix(uMid, uDeep, 1.0 - smoothstep(-0.5, 0.08, dir.y));
    c = mix(c, uLight, smoothstep(-0.02, 0.62, dir.y) * 0.85);
    // Brighter towards the place where the sun enters the water.
    vec3 glow = normalize(vec3(-0.34, 0.5, -1.0));
    float g = max(dot(dir, glow), 0.0);
    return c + uLight * (0.34 * pow(g, 5.0) + 0.5 * pow(g, 28.0));
  }

  vec3 throughWater(vec3 color, vec3 world) {
    vec3 ray = world - cameraPosition;
    float d = length(ray);
    vec3 dir = ray / d;
    d = max(0.0, d - uClear);
    float haze = 1.0 - exp(-d * 0.058);
    return color * exp(-d * vec3(0.062, 0.018, 0.012)) * (1.0 - haze) + waterTint(dir) * haze;
  }

  /** Sunlight arriving at a point: focused by the waves above, weaker with depth. */
  float sunAt(vec3 world) {
    float depth = max(0.0, SURFACE_Y - world.y);
    vec2 q = (world.xz + uSun.xz * (depth / uSun.y)) / ${CAUSTIC_TILE.toFixed(1)};
    float a = texture2D(uCaustics, q).r;
    float b = texture2D(uCaustics, q.yx * 0.61 + 0.37).r;
    float pattern = 0.62 * a + 0.38 * b;
    return mix(1.0, 0.42 + 0.72 * pattern, uCausticStrength) * exp(-depth * 0.078) * 1.42;
  }
`;

export interface Patch {
  /** Distinguishes the compiled program from other patches of the same material type. */
  key: string;
  uniforms?: Record<string, IUniform>;
  vertexHead?: string;
  /** Runs before normals are computed; may change `position`-derived locals. */
  vertexNormal?: string;
  /** Runs after `transformed` exists. */
  vertexPosition?: string;
  fragmentHead?: string;
  /** Adjust `diffuseColor` here. */
  fragmentColor?: string;
  /** Adjust `normal` (view space) and `roughnessFactor` here. */
  fragmentNormal?: string;
  /** Adjust `outgoingLight` here. */
  fragmentLight?: string;
}

const WORLD_VARYINGS = /* glsl */ `
  varying vec3 vWaterPos;
  varying vec3 vWaterNormal;
`;

/** Put a standard Three.js material under water: caustics, depth and distance. */
export function underwater<T extends Material>(material: T, water: WaterUniforms, patch: Patch): T {
  material.customProgramCacheKey = () => `water:${patch.key}`;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, water, patch.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WORLD_VARYINGS}\nuniform float uTime;\n${patch.vertexHead ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${patch.vertexNormal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${patch.vertexPosition ?? ''}`)
      .replace(
        '#include <fog_vertex>',
        /* glsl */ `
        vec4 waterPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          waterPos = instanceMatrix * waterPos;
        #endif
        vWaterPos = (modelMatrix * waterPos).xyz;
        vWaterNormal = inverseTransformDirection(transformedNormal, viewMatrix);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WORLD_VARYINGS}\n${WATER_GLSL}\n${patch.fragmentHead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patch.fragmentColor ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${patch.fragmentNormal ?? ''}`)
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        float sunlight = sunAt(vWaterPos);
        reflectedLight.directDiffuse *= sunlight;
        reflectedLight.directSpecular *= sunlight;
        reflectedLight.indirectDiffuse *= 0.55 + 0.45 * smoothstep(0.0, 9.0, vWaterPos.y);`,
      )
      .replace('#include <opaque_fragment>', `${patch.fragmentLight ?? ''}\n#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = throughWater(gl_FragColor.rgb, vWaterPos);');
  };
  return material;
}
