import { fragment } from "./shader.js";

// As in upstream createEngine, share one WebGL2 context and copy frames to 2D canvases.
function createRenderer() {
  const surface = document.createElement("canvas");
  const gl = surface.getContext("webgl2", { antialias: false, depth: false });
  const program = gl?.createProgram();
  if (!gl || !program) return null;

  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) return;

    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };

  attach(
    gl.VERTEX_SHADER,
    `#version 300 es
    void main() {
      vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
      gl_Position = vec4(p, 0.0, 1.0);
    }`,
  );
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  gl.useProgram(program);
  const half = gl.getUniformLocation(program, "uHalf");
  const devicePx = gl.getUniformLocation(program, "uDevicePx");
  const tint = gl.getUniformLocation(program, "uColor");
  const pointer = gl.getUniformLocation(program, "uPointer");
  const press = gl.getUniformLocation(program, "uPress");

  surface.addEventListener("webglcontextlost", () => {
    shared = null;
  });

  return {
    surface,
    draw(
      ctx: CanvasRenderingContext2D,
      color: Uint8ClampedArray,
      x: number,
      y: number,
      down: number,
    ) {
      const { width, height } = ctx.canvas;
      if (surface.width !== width) surface.width = width;
      if (surface.height !== height) surface.height = height;

      const unit = height / 120;

      gl.viewport(0, 0, width, height);
      gl.uniform2f(half, width / (2 * unit), 60);
      gl.uniform1f(devicePx, 1 / unit);
      gl.uniform3f(tint, color[0]! / 255, color[1]! / 255, color[2]! / 255);
      gl.uniform2f(pointer, x, y);
      gl.uniform1f(press, down);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(surface, 0, 0);
    },
  };
}

let shared: ReturnType<typeof createRenderer> | undefined;

export function getRenderer() {
  if (shared === undefined) shared = createRenderer();

  return shared;
}
