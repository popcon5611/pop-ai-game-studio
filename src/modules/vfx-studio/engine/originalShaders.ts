/**
 * Original WebGL2 GLSL 300 es Shader Library authored for POP VFX STUDIO (CP02).
 * Includes:
 *  - Instanced particle shader (6 original shader modes, chroma-preserving glow)
 *  - Smooth ribbon trail shader
 *  - Post-process Heat Haze distortion + Soft Bloom bright-pass / Gaussian blur / composite
 */

export const PARTICLE_VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 a_quadPos;
in vec4 a_instPosRot;    // x, y, rotationRad, aspectY
in vec3 a_instSizeGlowP; // sizePx, glow, progress (0..1)
in vec4 a_instColor;     // r, g, b, alpha

uniform vec2 u_resolution;

out vec2 v_uv;
out vec4 v_color;
out float v_glow;
out float v_progress;

void main() {
  v_uv = a_quadPos + 0.5;
  v_color = a_instColor;
  v_glow = a_instSizeGlowP.y;
  v_progress = a_instSizeGlowP.z;

  float s = a_instSizeGlowP.x;
  float aspectY = a_instPosRot.w;
  vec2 local = vec2(a_quadPos.x * s, a_quadPos.y * s * aspectY);

  float c = cos(a_instPosRot.z);
  float sn = sin(a_instPosRot.z);
  vec2 rotated = vec2(
    local.x * c - local.y * sn,
    local.x * sn + local.y * c
  );

  vec2 worldPx = a_instPosRot.xy + rotated;
  vec2 clip = (worldPx / (u_resolution * 0.5));
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

export const PARTICLE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec4 v_color;
in float v_glow;
in float v_progress;

uniform sampler2D u_texture;
uniform float u_isAdditive;
uniform float u_time;
uniform int u_shaderId;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = v_uv;
  float mask = 1.0;

  // Shader 1: flame_dissolve (animated noise erosion upward)
  if (u_shaderId == 1) {
    float n = vnoise(uv * 5.0 + vec2(0.0, u_time * 3.8));
    uv.x += (n - 0.5) * 0.08 * (1.0 - uv.y);
    float dissolveEdge = smoothstep(v_progress * 0.72 - 0.14, v_progress * 0.72 + 0.16, n + (uv.y * 0.55));
    mask *= dissolveEdge;
  }

  vec4 tex = texture(u_texture, uv);
  float alpha = clamp(tex.a * v_color.a * mask, 0.0, 1.0);

  vec3 baseRgb = tex.rgb * v_color.rgb;

  // Shader 2: slash_wipe (progressive angular crescent sweep preserving vivid cyan/violet chroma)
  if (u_shaderId == 2) {
    vec2 centered = uv - 0.5;
    float ang = atan(centered.y, centered.x); // -pi..pi
    float normA = clamp((ang + 2.15) / 4.3, 0.0, 1.0);
    float head = smoothstep(0.0, 0.85, v_progress * 1.35 + 0.25);
    float tail = max(0.0, v_progress * 1.15 - 0.52);
    float wipe = smoothstep(tail - 0.08, tail + 0.14, normA) * (1.0 - smoothstep(head - 0.06, head + 0.12, normA));
    float edgeHighlight = exp(-pow((normA - head) * 14.0, 2.0));
    alpha *= clamp(wipe + edgeHighlight * 0.45, 0.0, 1.0);
    baseRgb = mix(baseRgb, vec3(0.92, 0.98, 1.0), edgeHighlight * 0.28);
  }

  // Shader 3: rune_glow (rotating shimmer wave along sacred geometry)
  if (u_shaderId == 3) {
    vec2 centered = uv - 0.5;
    float ang = atan(centered.y, centered.x);
    float shimmer = 0.72 + 0.28 * sin(ang * 4.0 - u_time * 3.5);
    baseRgb *= shimmer;
  }

  // Shader 4: lightning_flicker (crisp electric plasma pulse + animated UV crackle)
  if (u_shaderId == 4) {
    float crackle = sin(uv.y * 22.0 + u_time * 38.0 + v_progress * 11.0) * 0.018;
    float flick = 0.68 + 0.32 * sin(u_time * 52.0 + v_progress * 19.0);
    vec4 jitterTex = texture(u_texture, vec2(clamp(uv.x + crackle, 0.0, 1.0), uv.y));
    alpha = clamp(max(alpha, jitterTex.a * v_color.a * mask * 0.85), 0.0, 1.0);
    baseRgb = mix(baseRgb, jitterTex.rgb * v_color.rgb * 1.15, 0.45) * flick;
    alpha *= clamp(0.76 + 0.24 * flick, 0.0, 1.0);
  }

  // Shader 5: fresnel_haze (animated sweeping energy wave + force-field rim shimmer)
  if (u_shaderId == 5) {
    vec2 centered = uv - 0.5;
    float r = length(centered) * 2.0;
    float ang = atan(centered.y, centered.x);
    float rim = smoothstep(0.38, 0.96, r);
    float scan = 0.78 + 0.42 * pow(0.5 + 0.5 * sin(uv.y * 10.0 - u_time * 4.8), 3.0);
    float swirl = 0.84 + 0.24 * sin(ang * 3.0 + u_time * 3.6 - r * 5.0);
    float pulse = 0.86 + 0.14 * sin(u_time * 5.5 - r * 7.0);
    baseRgb *= mix(0.85, 1.32, rim) * scan * swirl * pulse;
  }

  if (alpha < 0.004) discard;

  // Chroma-preserving glow boost (prevents additive RGB clipping into flat #FFFFFF!)
  float boost = 1.0 + v_glow * (0.28 + 0.22 * u_isAdditive);
  vec3 litRgb = baseRgb * boost;
  litRgb = litRgb / (1.0 + max(vec3(0.0), litRgb - 0.85) * 0.65);

  // Premultiplied alpha preserves transparency in PNG flipbooks
  fragColor = vec4(litRgb * alpha, alpha);
}
`;

export const TRAIL_VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 a_pos;
in vec4 a_color;

uniform vec2 u_resolution;

out vec4 v_color;

void main() {
  v_color = a_color;
  vec2 clip = (a_pos / (u_resolution * 0.5));
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

export const TRAIL_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec4 v_color;
out vec4 fragColor;

void main() {
  float a = clamp(v_color.a, 0.0, 1.0);
  if (a < 0.004) discard;
  fragColor = vec4(v_color.rgb * a, a);
}
`;

export const FULLSCREEN_VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 a_quadPos;
out vec2 v_uv;
void main() {
  v_uv = a_quadPos * 0.5 + 0.5;
  gl_Position = vec4(a_quadPos, 0.0, 1.0);
}
`;

export const BRIGHT_PASS_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_threshold;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float soft = smoothstep(u_threshold - 0.15, u_threshold + 0.25, lum);
  fragColor = vec4(c.rgb * soft, c.a * soft);
}
`;

export const BLUR_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_dir;
out vec4 fragColor;
void main() {
  vec4 sum = texture(u_tex, v_uv) * 0.227027;
  sum += texture(u_tex, v_uv + u_dir * 1.384615) * 0.316216;
  sum += texture(u_tex, v_uv - u_dir * 1.384615) * 0.316216;
  sum += texture(u_tex, v_uv + u_dir * 3.230769) * 0.070270;
  sum += texture(u_tex, v_uv - u_dir * 3.230769) * 0.070270;
  fragColor = sum;
}
`;

export const COMPOSITE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_bloom;
uniform float u_bloomIntensity;
uniform float u_distortion;
uniform float u_time;
out vec4 fragColor;

void main() {
  vec2 uv = v_uv;
  if (u_distortion > 0.001) {
    float waveX = sin(uv.y * 28.0 - u_time * 7.5) * cos(uv.x * 18.0 + u_time * 4.2);
    float waveY = cos(uv.x * 24.0 - u_time * 6.0) * sin(uv.y * 20.0 + u_time * 5.0);
    float centerMask = exp(-dot(uv - 0.5, uv - 0.5) * 10.0);
    uv += vec2(waveX, waveY) * (u_distortion * 0.0085 * centerMask);
  }
  vec4 scene = texture(u_scene, uv);
  vec4 bloom = texture(u_bloom, uv) * u_bloomIntensity;
  vec3 rgb = scene.rgb + bloom.rgb * 0.85;
  float alpha = clamp(max(scene.a, bloom.a * 0.65), 0.0, 1.0);
  // Soft knee rolloff keeps bright hues saturated rather than flat white
  rgb = rgb / (1.0 + max(vec3(0.0), rgb - 0.92) * 0.45);
  fragColor = vec4(rgb, alpha);
}
`;
