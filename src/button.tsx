import { useEffect, useRef, type ComponentPropsWithRef } from "react";
import { mountGlass } from "./glass.js";
import "./button.css";

// Adapted from Liquid Glass UI's GlassButton and GlassLayer. See LICENSE.liquid-glass.
export function Button({
  children,
  className = "",
  type = "button",
  ...rest
}: Omit<ComponentPropsWithRef<"button">, "dangerouslySetInnerHTML">) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (canvas.current) return mountGlass(canvas.current);
  }, []);

  return (
    <button type={type} className={`mcp-glass-button ${className}`} {...rest}>
      <canvas aria-hidden="true" ref={canvas} />
      {children}
    </button>
  );
}
