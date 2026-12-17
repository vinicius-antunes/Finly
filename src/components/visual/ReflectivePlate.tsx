// Finly-specific reduction of React Bits Reflective Card (David Haz).
// Keeps the plate shader (studio room, softbox, bevel, brushed grain, pointer glare)
// and the spring tilt. Drops webcam, video, the capture/blur passes, Hugeicons and
// the sample content. MIT + Commons Clause, docs/licenses/react-bits.txt.
import { useEffect, useRef } from 'react';

const VIEW = 900;

const VERTEX = `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const PLATE = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uSize;
uniform float uRadius;
uniform float uScale;
uniform mat3 uRotate;
uniform float uBlur;
uniform float uRough;
uniform float uMetal;
uniform vec3 uTint;
uniform float uWarp;
uniform float uShine;
uniform float uBevel;
uniform float uGlare;
uniform vec2 uPointer;
const float VIEW = ${VIEW.toFixed(1)};

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}
vec3 gradientNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = hash2(i);
  vec2 gb = hash2(i + vec2(1.0, 0.0));
  vec2 gc = hash2(i + vec2(0.0, 1.0));
  vec2 gd = hash2(i + vec2(1.0, 1.0));
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  float k = va - vb - vc + vd;
  float value = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k;
  vec2 slope = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2(vb, vc) - va);
  return vec3(value, slope);
}
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float erf(float x) {
  float x2 = x * x;
  return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2)));
}
float band(float x, float halfWidth, float sigma) {
  float s = 1.4142136 * max(sigma, 0.0001);
  return 0.5 * (erf((x + halfWidth) / s) - erf((x - halfWidth) / s));
}
float strip(vec2 q, vec2 center, vec2 dir, float halfWidth, vec2 sigma) {
  vec2 normal = vec2(-dir.y, dir.x);
  return band(dot(q - center, normal), halfWidth, length(sigma * normal));
}
const vec2 SWEEP = vec2(0.5, 0.86);
float softbox(vec2 q, vec2 sigma) {
  float key = strip(q, vec2(-0.1, -0.16), normalize(SWEEP), 0.022, sigma + 0.018);
  float top = band(q.y + 0.6, 0.12, sigma.y + 0.05);
  float side = band(q.x - 0.46, 0.05, sigma.x + 0.05);
  return key + top * 0.8 + side * 0.35;
}
float room(vec2 q, vec2 sigma) {
  float fall = smoothstep(-0.55, 0.5, q.y);
  float flag = strip(q, vec2(0.24, -0.02), normalize(SWEEP), 0.09, sigma + 0.08);
  return mix(0.85, 0.12, fall) * (1.0 - 0.6 * flag);
}
void main() {
  vec2 p = vec2(vUv.x - 0.5, 0.5 - vUv.y) * uSize;
  vec2 halfSize = uSize * 0.5;
  float r = min(uRadius, min(halfSize.x, halfSize.y));
  vec2 corner = abs(p) - halfSize + r;
  vec2 side = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
  float d;
  vec2 outward;
  if (corner.x > 0.0 && corner.y > 0.0) {
    d = length(corner) - r;
    outward = normalize(corner) * side;
  } else if (corner.x > corner.y) {
    d = corner.x - r;
    outward = vec2(side.x, 0.0);
  } else {
    d = corner.y - r;
    outward = vec2(0.0, side.y);
  }
  float coverage = clamp(0.5 - d * uScale, 0.0, 1.0);
  float chamferWidth = min(uBevel, max(r, 1.0));
  float chamfer = chamferWidth > 0.01 ? 1.0 - smoothstep(0.0, chamferWidth, -d) : 0.0;
  vec2 slope = outward * chamfer;
  vec2 wp = p / 220.0;
  vec3 w1 = gradientNoise(wp);
  vec3 w2 = gradientNoise(wp * 2.07 + 13.7);
  vec2 ripple = (w1.yz + w2.yz * 0.5) * uWarp;
  slope += ripple * 0.008;
  float grain = valueNoise(vec2(p.x * 0.008, p.y * 0.55)) * 0.45 + valueNoise(vec2(p.x * 0.019 + 3.7, p.y * 0.23)) * 0.35 + valueNoise(vec2(p.x * 0.004 + 9.2, p.y * 0.09)) * 0.2;
  float brush = uRough * uRough;
  slope.y += (grain - 0.5) * brush * 0.004;
  vec3 normal = uRotate * normalize(vec3(slope, 1.0));
  vec3 position = uRotate * vec3(p, 0.0);
  vec3 view = normalize(position - vec3(0.0, 0.0, VIEW));
  vec3 bounce = reflect(view, normal);
  vec2 q = bounce.xy / max(bounce.z, 0.2);
  vec2 footprint = fwidth(q);
  vec2 sigma = sqrt(vec2(uBlur / VIEW) * vec2(uBlur / VIEW) + footprint * footprint * 0.5);
  sigma += vec2(0.004, 0.05) * uRough;
  float scene = room(q, sigma) * (1.0 + (grain - 0.5) * brush * 0.3);
  vec2 toPointer = (uPointer - p) / (120.0 + uBlur * 4.0);
  vec2 spread = toPointer * vec2(1.0, 1.0 / (1.0 + 2.5 * uRough));
  float reach = dot(spread, spread);
  float glint = max(1.0 + 3.0 * dot(slope, toPointer), 0.0);
  float glare = (exp(-reach * 1.6) + exp(-reach * 0.35) * 0.15) * glint * uGlare * (1.0 + 0.8 * (grain - 0.5) * brush);
  float highlight = (softbox(q, sigma) * uShine + glare) * mix(0.4, 1.0, uMetal);
  vec3 color = uTint * (vec3(0.83, 0.83, 0.85) * (1.0 - 0.45 * uMetal * (1.0 - clamp(scene, 0.0, 1.0))) + highlight * 0.35);
  color = min(color, 0.7) + 0.3 * (1.0 - exp(-max(color - 0.7, 0.0) / 0.3));
  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  color = clamp(color, 0.0, 1.0);
  fragColor = vec4(color * coverage, coverage);
}`;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function hexToLinear(hex: string) {
  const full = hex.replace('#', '');
  return [0, 2, 4].map(i => Math.pow(parseInt(full.slice(i, i + 2), 16) / 255, 2.2));
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
  });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, PLATE);
  const program = vertex && fragment ? gl.createProgram() : null;
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, 0, 'aPosition');
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
  const u = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = Object.fromEntries(['uSize', 'uRadius', 'uScale', 'uRotate', 'uBlur', 'uRough', 'uMetal', 'uTint',
    'uWarp', 'uShine', 'uBevel', 'uGlare', 'uPointer'].map(name => [name, u(name)]));
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  const rotation = new Float32Array(9);
  return {
    draw(f: { width: number; height: number; radius: number; rx: number; ry: number; glare: number; px: number; py: number; tint: number[] }) {
      const cx = Math.cos(f.rx), sx = Math.sin(f.rx), cy = Math.cos(f.ry), sy = Math.sin(f.ry);
      rotation.set([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniforms.uSize, f.width, f.height);
      gl.uniform1f(uniforms.uRadius, f.radius);
      gl.uniform1f(uniforms.uScale, canvas.width / Math.max(1, f.width));
      gl.uniformMatrix3fv(uniforms.uRotate, false, rotation);
      gl.uniform1f(uniforms.uBlur, 6);
      gl.uniform1f(uniforms.uRough, 0.3);
      gl.uniform1f(uniforms.uMetal, 1);
      gl.uniform3fv(uniforms.uTint, f.tint);
      gl.uniform1f(uniforms.uWarp, 0.6);
      gl.uniform1f(uniforms.uShine, 1.3);
      gl.uniform1f(uniforms.uBevel, 3);
      gl.uniform1f(uniforms.uGlare, f.glare);
      gl.uniform2f(uniforms.uPointer, f.px, f.py);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      if (gl.isContextLost()) return;
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

/**
 * Canvas that paints the selected card as brushed metal and tilts it toward the pointer.
 * Draws only while something moves, the card is on screen and the page is visible.
 * Calls onFail when WebGL2 is missing or the context is lost, so the CSS card stays.
 */
export default function ReflectivePlate({ tint, radius = 20, tilt = 10, onFail }: {
  tint: string; radius?: number; tilt?: number; onFail: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;
  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const renderer = createRenderer(canvas);
    if (!renderer) { failRef.current(); return; }
    host.dataset.reflective = 'on';
    const color = hexToLinear(tint).map(c => Math.min(1, c * 1.35 + 0.01));
    const x = { p: 0, v: 0, target: 0 }, y = { p: 0, v: 0, target: 0 }, light = { p: 0, target: 0 };
    const pointer = { x: 0, y: 0 };
    const size = { width: 1, height: 1 };
    let raf = 0, last = 0, visible = true, pageVisible = document.visibilityState !== 'hidden', lost = false, dirty = true;
    const write = () => {
      host.style.setProperty('--rc-rotate-x', `${(y.p * tilt).toFixed(3)}deg`);
      host.style.setProperty('--rc-rotate-y', `${(-x.p * tilt).toFixed(3)}deg`);
    };
    const resize = () => {
      size.width = host.offsetWidth;
      size.height = host.offsetHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(size.width * scale));
      canvas.height = Math.max(1, Math.round(size.height * scale));
      dirty = true;
    };
    const frame = (now: number) => {
      raf = 0;
      if (lost) return;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
      for (let i = 0; i < steps; i++)
        for (const axis of [x, y]) {
          axis.v += (120 * (axis.target - axis.p) - 16 * axis.v) * h;
          axis.p += axis.v * h;
        }
      light.p += (light.target - light.p) * (1 - Math.exp(-dt / (light.target > light.p ? 0.18 : 0.45)));
      const moving = Math.abs(x.target - x.p) > 0.0005 || Math.abs(y.target - y.p) > 0.0005 ||
        Math.abs(x.v) > 0.0005 || Math.abs(y.v) > 0.0005 || Math.abs(light.target - light.p) > 0.002;
      if (!moving) { x.p = x.target; y.p = y.target; x.v = y.v = 0; light.p = light.target; }
      write();
      const angle = tilt * (Math.PI / 180);
      renderer.draw({ width: size.width, height: size.height, radius, rx: y.p * angle, ry: -x.p * angle,
        glare: 0.8 * light.p, px: pointer.x, py: pointer.y, tint: color });
      dirty = false;
      if (moving && visible && pageVisible) raf = requestAnimationFrame(frame);
    };
    const wake = () => {
      if (raf || lost || !visible || !pageVisible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const aim = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      pointer.x = nx * size.width * 0.5;
      pointer.y = ny * size.height * 0.5;
      x.target = clamp(nx, -1, 1); y.target = clamp(ny, -1, 1); light.target = 1;
      wake();
    };
    const release = () => { x.target = 0; y.target = 0; light.target = 0; wake(); };
    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      cancelAnimationFrame(raf);
      delete host.dataset.reflective;
      failRef.current();
    };
    host.addEventListener('pointermove', aim);
    host.addEventListener('pointerenter', aim);
    host.addEventListener('pointerleave', release);
    canvas.addEventListener('webglcontextlost', onLost);
    const resizeObserver = new ResizeObserver(() => { resize(); wake(); });
    resizeObserver.observe(host);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible && dirty) wake();
    });
    intersection.observe(host);
    const onVisibility = () => { pageVisible = document.visibilityState !== 'hidden'; wake(); };
    document.addEventListener('visibilitychange', onVisibility);
    resize();
    wake();
    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      host.removeEventListener('pointermove', aim);
      host.removeEventListener('pointerenter', aim);
      host.removeEventListener('pointerleave', release);
      canvas.removeEventListener('webglcontextlost', onLost);
      host.style.removeProperty('--rc-rotate-x');
      host.style.removeProperty('--rc-rotate-y');
      delete host.dataset.reflective;
      renderer.dispose();
    };
  }, [tint, radius, tilt]);
  return <canvas ref={canvasRef} className="finly-card-plate" aria-hidden="true" />;
}
