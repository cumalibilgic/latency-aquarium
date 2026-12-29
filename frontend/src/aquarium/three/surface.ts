import { BackSide, Group, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry } from 'three';
import { SURFACE_Y, WATER_GLSL, type WaterUniforms } from './water';

/** Open water in every direction, in exactly the tint that distance fades into. */
function backdrop(water: WaterUniforms): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...water },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: `${WATER_GLSL}\nvarying vec3 vDir;\nvoid main() { gl_FragColor = vec4(waterTint(normalize(vDir)), 1.0); }`,
  });
  const mesh = new Mesh(new SphereGeometry(10, 32, 24), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** The surface from below: mostly a mirror, with sky breaking through steep waves. */
function surface(water: WaterUniforms): Mesh {
  const geometry = new PlaneGeometry(90, 60, 1, 1).rotateX(Math.PI / 2).translate(0, SURFACE_Y, -16);
  const material = new ShaderMaterial({
    side: 2,
    uniforms: { ...water },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${WATER_GLSL}
      varying vec3 vWorld;

      vec2 ripple(vec2 p, vec2 k, float height, float speed) {
        return height * k * cos(dot(k, p) + uTime * speed);
      }
      void main() {
        vec2 p = vWorld.xz;
        vec2 bend = vec2(sin(p.y * 0.31 + uTime * 0.23), cos(p.x * 0.27 - uTime * 0.19)) * 0.9;
        p += bend;
        vec2 g = ripple(p, vec2(0.55, 0.32), 0.16, 0.8) + ripple(p, vec2(-0.41, 0.88), 0.12, 1.0)
               + ripple(p, vec2(1.32, -0.74), 0.055, 1.35) + ripple(p, vec2(0.62, 1.93), 0.042, 1.6)
               + ripple(p, vec2(-2.4, 1.1), 0.026, 1.9) + ripple(p, vec2(2.9, 2.7), 0.015, 2.4)
               + ripple(p, vec2(-1.7, -4.6), 0.011, 2.8) + ripple(p, vec2(5.8, -1.9), 0.008, 3.1);
        vec3 v = normalize(vWorld - cameraPosition);
        float far = length(vWorld - cameraPosition);
        g *= 1.0 / (1.0 + far * 0.018);
        vec3 up = normalize(vec3(-g.x, 1.0, -g.y));
        float c = max(dot(v, up), 0.0);
        // Beyond the critical angle the surface reflects the water below it.
        float window = smoothstep(0.2, 0.74, c + 0.12);
        vec3 mirror = waterTint(reflect(v, -up)) * 1.35 + uLight * 0.05;
        vec3 sky = vec3(0.5, 0.92, 0.98) * 1.25;
        vec3 bent = normalize(v + up * 0.55);
        float sun = pow(max(dot(bent, normalize(vec3(uSun.x, uSun.y, -0.35))), 0.0), 42.0);
        vec3 color = mix(mirror, sky, window) + vec3(1.0, 0.96, 0.82) * sun * 2.6 * window;
        gl_FragColor = vec4(throughWater(color, vWorld), 1.0);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

export function createWaterBody(water: WaterUniforms): Group {
  return new Group().add(backdrop(water), surface(water));
}
