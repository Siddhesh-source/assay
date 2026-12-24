import { FRAGMENT, VERTEX } from "./stone-shader";

type Options = { text: "left" | "top" | "none"; reduced: boolean };
type Point = { x: number; y: number };
type Rub = { from: Point; to: Point; width: number; dull: boolean; delay: number; seed: number };

/** Streaks lean the way a right hand rubs. The shader cuts its grain along the same angle. */
const SLOPE = -0.17;
const RUB_MS = 850;
const WEAR_MS = 5000;

/** Fractions of the canvas; widths in CSS pixels. The third one is the metal that needs work. */
const MARKS = [
  { x: 0.61, y: 0.27, length: 0.4, width: 50, dull: false },
  { x: 0.57, y: 0.4, length: 0.52, width: 62, dull: false },
  { x: 0.63, y: 0.53, length: 0.3, width: 46, dull: true },
  { x: 0.59, y: 0.66, length: 0.45, width: 58, dull: false },
  { x: 0.66, y: 0.78, length: 0.42, width: 40, dull: false },
];

const random = (seed: number) => {
  const x = Math.sin(seed * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function program(gl: WebGLRenderingContext): WebGLProgram | null {
  const p = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/** Bristles side by side, each with its own pressure and reach, from `t0` to `t1` along the rub. */
function draw(ctx: CanvasRenderingContext2D, rub: Rub, t0: number, t1: number) {
  const [dx, dy] = [rub.to.x - rub.from.x, rub.to.y - rub.from.y];
  const length = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / length, dx / length];
  const count = Math.max(Math.round(rub.width / 1.6), 4);
  ctx.lineWidth = 2;
  for (let i = 0; i < count; i++) {
    const across = i / (count - 1) - 0.5;
    const start = random(rub.seed + i) * 0.05;
    const end = 1 - random(rub.seed + i * 3.7) * 0.2 - Math.abs(across) * 0.12;
    const [a, b] = [Math.max(t0, start), Math.min(t1, end)];
    if (a >= b) continue;
    const bow = Math.sin(((a + b) / 2) * Math.PI) * rub.width * 0.12;
    const [ox, oy] = [nx * (across * rub.width - bow), ny * (across * rub.width - bow)];
    const pressure = (0.55 + random(rub.seed + i * 9.1) * 0.45) * (1 - Math.abs(across) * 0.55);
    ctx.strokeStyle = `rgb(255 0 ${rub.dull ? 255 : 0} / ${pressure.toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(rub.from.x + dx * a + ox, rub.from.y + dy * a + oy);
    ctx.lineTo(rub.from.x + dx * b + ox, rub.from.y + dy * b + oy);
    ctx.stroke();
  }
}

/** Draws only while something moves. Returns the clean-up. */
export function createStone(canvas: HTMLCanvasElement, { text, reduced }: Options): (() => void) | undefined {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  const host = canvas.parentElement;
  const [marks, trail, both] = [0, 1, 2].map(() => document.createElement("canvas").getContext("2d"));
  const p = gl ? program(gl) : null;
  if (!gl || !host || !p || !marks || !trail || !both) return undefined;

  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(p, "at"));
  gl.vertexAttribPointer(gl.getAttribLocation(p, "at"), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [key, value] of [
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D, key, value);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const uniform = (name: string) => gl.getUniformLocation(p, name);
  const [uSize, uScale, uLight, uText] = [uniform("size"), uniform("scale"), uniform("light"), uniform("text")];

  let [width, height, frame, began, lastMove, lastWear] = [0, 0, 0, 0, -Infinity, 0];
  let rubs: Rub[] = [];
  let progress: number[] = [];
  let light: Point = { x: 0, y: 0 };
  let aim: Point = { x: 0, y: 0 };
  let last: Point | null = null;

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (box.width === 0 || (Math.round(box.width) === width && Math.round(box.height) === height)) return;
    [width, height] = [Math.round(box.width), Math.round(box.height)];
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    [canvas.width, canvas.height] = [Math.round(width * scale), Math.round(height * scale)];
    for (const c of [marks, trail, both]) {
      if (c) [c.canvas.width, c.canvas.height] = [width, height];
    }
    gl!.viewport(0, 0, canvas.width, canvas.height);
    const narrow = width < 900 && text === "left";
    gl!.uniform2f(uSize, width, height);
    gl!.uniform1f(uScale, scale);
    gl!.uniform1f(uText, text === "none" ? 0 : text === "top" ? 3 : narrow ? 2 : 1);
    rubs = MARKS.map((m, i) => {
      const from = narrow || text !== "left" ? { x: (m.x - 0.53) * width, y: (0.62 + (m.y - 0.27) * 0.72) * height } : { x: m.x * width, y: m.y * height + 40 };
      const reach = (narrow || text !== "left" ? m.length * 1.7 : m.length) * width;
      return { from, to: { x: from.x + reach, y: from.y + reach * SLOPE }, width: m.width * (narrow ? 0.7 : 1), dull: m.dull, delay: 250 + i * 170, seed: i * 31 + 5 };
    });
    progress = rubs.map(() => 0);
    light = aim = { x: width * 0.72, y: height * 0.3 };
    began = performance.now() - (reduced || began ? 1e6 : 0);
    wake();
  }

  function render(now: number) {
    frame = 0;
    rubs.forEach((rub, i) => {
      const done = progress[i] ?? 0;
      const t = easeOut(Math.min(Math.max((now - began - rub.delay) / RUB_MS, 0), 1));
      if (t > done) draw(marks!, rub, done, t);
      progress[i] = t;
    });
    const wearing = now - lastMove < WEAR_MS;
    if (wearing && now - lastWear > 90) {
      lastWear = now;
      trail!.globalCompositeOperation = "destination-out";
      trail!.fillStyle = "rgb(0 0 0 / 0.07)";
      trail!.fillRect(0, 0, width, height);
      trail!.globalCompositeOperation = "source-over";
    }
    light = { x: light.x + (aim.x - light.x) * 0.09, y: light.y + (aim.y - light.y) * 0.09 };
    both!.clearRect(0, 0, width, height);
    both!.drawImage(marks!.canvas, 0, 0);
    both!.drawImage(trail!.canvas, 0, 0);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, both!.canvas);
    gl!.uniform2f(uLight, light.x, height - light.y);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    if (wearing || progress.some((t) => t < 1) || Math.hypot(aim.x - light.x, aim.y - light.y) > 1) wake();
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function move(event: PointerEvent) {
    if (event.pointerType !== "mouse" || reduced) return;
    const box = canvas.getBoundingClientRect();
    const here = { x: event.clientX - box.left, y: event.clientY - box.top };
    if (here.y > height) {
      last = null;
      return;
    }
    if (last && Math.hypot(here.x - last.x, here.y - last.y) > 3) {
      draw(trail!, { from: last, to: here, width: 24, dull: false, delay: 0, seed: 7 }, 0.03, 0.97);
      lastMove = performance.now();
      last = here;
    }
    last ??= here;
    aim = here;
    wake();
  }
  const leave = () => {
    last = null;
  };

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerleave", leave);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
  };
}
