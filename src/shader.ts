// Liquid Glass UI, engine.ts FRAGMENT, specialized to a single tinted pill.
// The shared renderer supplies sizes in upstream's 120-unit design space.
export const fragment = `#version 300 es
precision highp float;
uniform vec2 uHalf, uPointer;
uniform float uDevicePx, uPress;
uniform vec3 uColor;
out vec4 outColor;

float shape(vec2 p) {
  float r = min(uHalf.x, uHalf.y);
  vec2 q = abs(p) - uHalf + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// The reference darkens linear colour; on sRGB values the same factor is k^(1/2.2).
float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }
vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }
float height(vec2 p, float bevel) {
  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t));
}

void main() {
  vec2 local = (gl_FragCoord.xy * uDevicePx - uHalf) * vec2(1.0, -1.0);
  float dist = shape(local);
  float aa = max(fwidth(dist), 1e-4);
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  float bevel = mix(50.4, 62.0, uPress);
  float nx = local.x / uHalf.x;
  float ny = local.y / uHalf.y;
  float ly = local.y;
  const float scale = 1.0;
  const float edgeBand = 0.35;
  // Surface normal from the bevel height field.
  float e = 1.25 * scale;
  float h = height(local, bevel);
  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;
  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));
  float depth = clamp(1.0 - h, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);
  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);

  // Tinted glass over a neutral surface. The rim thins by 20%.
  vec3 glass = mix(vec3(0.5), uColor, 1.0 - edge * 0.2);
  float top = (1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * 0.18 + 0.02;
  glass *= dim(1.0 - vec3(1.0, 1.0, 0.72) * top);

  vec2 lightDir = normalize(uPointer + 1e-6);
  float lean = 0.4 * min(length(uPointer), 1.0);
  // Inner shading: just inside the rim, a wide band on the left, a deep ring.
  float up = clamp(-dir.y, 0.0, 1.0);
  float right = clamp(dir.x, 0.0, 1.0);
  float left = clamp(-dir.x, 0.0, 1.0);
  float down = clamp(dir.y, 0.0, 1.0);
  float inner = 0.1;
  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);
  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);
  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);
  glass *= dim(1.0 - deepBand * left * inner * 2.0);
  float hx = (dist + bevel * 0.45) / (bevel * 0.26);
  float ring = exp(-hx * hx);
  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);

  // Rim light + fresnel; leans a little towards the cursor when there is one.
  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);
  float rimW = max(uDevicePx * 1.1, scale);
  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));
  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));
  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;
  float lightCos = dot(dir, lightDir);
  float facing = clamp(lightCos, 0.0, 1.0);
  float away = clamp(-lightCos, 0.0, 1.0);
  float aimed = facing * facing * 0.9 + away * away * 0.55;
  float rimDir = mix(studio, aimed, lean);
  float front = mix(right, facing, lean);
  glass += rimLine * rimDir * 0.55 + fresnel * front * 0.02;

  // Press light and the warm caustic along the bottom edge.
  float white = uPress * 0.15 * max(1.0 - length(local - uPointer * uHalf) / 120.0, 0.0);
  glass = mix(glass, vec3(1.0), white);
  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * 0.08;
  outColor = vec4(clamp(glass, 0.0, 1.0), 1.0) * mask;
}
`;
