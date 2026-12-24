export const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

/**
 * Slate lit from above the pointer, and metal wherever the mask says it was rubbed on. Metal only
 * catches on the stone's high points, so the grain of one shows through the other.
 * mask: alpha is how much metal, blue is 1 for dull metal. text: 1 words on the left, 2 on top of a phone, 3 in the top half.
 */
export const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float scale;
uniform vec2 light;
uniform float text;
uniform sampler2D mask;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float layers(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
float slate(vec2 p) { return layers(p * vec2(0.006, 0.011)) * 2.2 + layers(p * vec2(0.09, 0.14)) * 0.55 + noise(p * 0.8) * 0.16; }

void main() {
  vec2 p = gl_FragCoord.xy / scale;
  float h = slate(p);
  vec3 n = normalize(vec3((h - slate(p + vec2(1.5, 0))) * 1.1, (h - slate(p + vec2(0, 1.5))) * 1.1, 1.0));
  vec3 toLight = vec3(light - p, 240.0);
  float reach = 1.0 / (1.0 + dot(toLight.xy, toLight.xy) / (560.0 * 560.0));
  vec3 l = normalize(toLight);
  float lit = max(dot(n, l), 0.0);
  vec3 above = normalize(vec3(-0.35, 0.75, 0.8));
  vec3 stone = vec3(0.060, 0.132, 0.124) * (0.62 + 0.42 * max(dot(n, above), 0.0));
  stone += vec3(0.085, 0.140, 0.130) * lit * reach * 0.85;
  stone += vec3(0.42, 0.52, 0.48) * pow(max(dot(n, normalize(l + vec3(0, 0, 1))), 0.0), 60.0) * reach * 0.07;

  vec4 rub = texture2D(mask, p / size);
  vec2 along = mat2(0.986, 0.167, -0.167, 0.986) * p;
  float grain = layers(along * vec2(0.012, 0.42));
  float fine = noise(along * vec2(0.05, 1.7));
  float cover = smoothstep(0.02, 0.3, rub.a * 1.05 - grain * 0.72 - fine * 0.16 - (0.5 - noise(p * 0.55)) * 0.16);
  vec3 m = normalize(vec3(0.0, (grain - layers((along + vec2(0, 1.2)) * vec2(0.012, 0.42))) * 5.0 + (fine - 0.5) * 0.5, 1.0) + n * 0.4);
  float shine = max(dot(m, l), 0.0);
  float glint = pow(max(dot(m, normalize(l + vec3(0, 0, 1))), 0.0), 26.0) * reach;
  float roll = 0.5 + 0.5 * sin(along.x * 0.006 + light.x * 0.004);
  vec3 gold = mix(vec3(0.44, 0.29, 0.085), vec3(0.9, 0.7, 0.32), clamp(0.18 + shine * (0.45 + 0.4 * reach) + roll * 0.16, 0.0, 1.0));
  gold += vec3(1.0, 0.9, 0.66) * glint * 0.55;
  vec3 dull = mix(vec3(0.185, 0.225, 0.215), vec3(0.43, 0.48, 0.46), clamp(shine * 0.5 + roll * 0.12, 0.0, 1.0)) + glint * 0.07;

  vec2 at = p / size;
  float quiet = text > 2.5 ? smoothstep(0.6, 0.54, at.y) : text > 1.5 ? smoothstep(0.42, 0.34, at.y) : text > 0.5 ? smoothstep(0.48, 0.6, at.x) : 1.0;
  vec3 color = mix(stone, mix(gold, dull, step(0.5, rub.b)), cover * mix(0.13, 1.0, quiet));
  color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(color, 1.0);
}`;
