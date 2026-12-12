import { getRenderer } from "./renderer.js";

// Underdamped branch of engine.ts stepSpring, with GlassLayer's press spring.
function spring() {
  let x = 0;
  let v = 0;

  return (target: number, dt: number) => {
    const d = x - target;
    const omega = 16;
    const zeta = 0.6;
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const b = (v + zeta * omega * d) / wd;
    const e = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const offset = (d * cos + b * sin) * e;

    x = target + offset;
    v = e * wd * (b * cos - d * sin) - zeta * omega * offset;
    if (Math.abs(offset) < 0.0005 && Math.abs(v) < 0.005) {
      x = target;
      v = 0;
    }

    return x;
  };
}

export function mountGlass(canvas: HTMLCanvasElement) {
  if (typeof WebGL2RenderingContext === "undefined") return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let stop: (() => void) | undefined;

  const sync = () => {
    stop?.();
    stop = reduced.matches ? undefined : animate(canvas);
  };

  reduced.addEventListener("change", sync);
  sync();

  return () => {
    reduced.removeEventListener("change", sync);
    stop?.();
  };
}

function animate(canvas: HTMLCanvasElement) {
  const renderer = getRenderer();
  if (!renderer) return;
  const host = canvas.parentElement;
  const ctx = canvas.getContext("2d");
  const dark = matchMedia("(prefers-color-scheme: dark)");
  if (!host || !ctx) return;

  const events = new AbortController();
  const { signal } = events;
  const swell = spring();
  const press = spring();
  let frame = 0;
  let last = 0;
  let x = 0;
  let y = 0;
  let color: Uint8ClampedArray | undefined;

  const draw = (time: number) => {
    frame = 0;

    if (!color) {
      const ratio = Math.min(devicePixelRatio, 2);

      canvas.width = Math.round(host.clientWidth * ratio);
      canvas.height = Math.round(host.clientHeight * ratio);
      if (!canvas.width || !canvas.height) return;

      // Resolve host CSS colors, including color-mix(), without sampling page content.
      ctx.fillStyle = getComputedStyle(host).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      color = ctx.getImageData(0, 0, 1, 1).data;
    }

    const dt = Math.min((time - last) / 1000, 1 / 30);
    const down = Number(host.matches(":enabled:active:is(:hover, :focus-visible)"));
    const target = Math.min(
      down ? 0.08 : host.matches(":enabled:hover") ? 0.04 : 0,
      12 / host.clientWidth,
    );
    const growth = swell(target, dt);
    const light = press(down, dt);

    last = time;
    host.style.setProperty("--mcp-glass-scale", String(1 + growth));
    // Ignore our own scale write while still observing caller style changes.
    theme.takeRecords();
    renderer.draw(ctx, color, x, y, light);
    if (growth !== target || light !== down) wake();
  };

  const wake = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };
  const refresh = () => {
    color = undefined;
    wake();
  };

  host.addEventListener(
    "pointermove",
    (event) => {
      const bounds = host.getBoundingClientRect();

      x = (2 * (event.clientX - bounds.left)) / bounds.width - 1;
      y = (2 * (event.clientY - bounds.top)) / bounds.height - 1;
      wake();
    },
    { signal },
  );
  host.addEventListener(
    "pointerleave",
    () => {
      x = y = 0;
      wake();
    },
    { signal },
  );
  for (const event of [
    "pointerenter",
    "pointerdown",
    "pointerup",
    "pointercancel",
    "keydown",
    "keyup",
    "blur",
  ]) {
    host.addEventListener(event, wake, { signal });
  }

  const size = new ResizeObserver(refresh);
  const theme = new MutationObserver(refresh);

  size.observe(host);
  for (let node: HTMLElement | null = host; node; node = node.parentElement) {
    theme.observe(node, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "disabled", "aria-expanded"],
    });
  }
  dark.addEventListener("change", refresh, { signal });
  refresh();

  const stop = () => {
    events.abort();
    size.disconnect();
    theme.disconnect();
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    host.style.removeProperty("--mcp-glass-scale");
  };

  renderer.surface.addEventListener("webglcontextlost", stop, { signal });

  return stop;
}
