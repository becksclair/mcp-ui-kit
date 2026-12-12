import { useCallback, useEffect, useRef } from 'react';
import { getGlassRuntime } from './runtime.js';
/**
 * Registers a canvas with the shared glass renderer. The spec is read fresh every
 * frame, so callers keep animation state in refs and simply return a new spec.
 */
export function useGlassCanvas(spec) {
    const canvasRef = useRef(null);
    const specRef = useRef(spec);
    specRef.current = spec;
    const handle = useRef(null);
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        let disposed = false;
        if (typeof WebGL2RenderingContext === 'undefined')
            return;
        getGlassRuntime().then(runtime => runtime.createView(canvas, () => specRef.current))
            .then((view) => {
            if (disposed)
                view.dispose();
            else
                handle.current = view;
        })
            .catch(() => canvas.removeAttribute('data-painted'));
        return () => {
            disposed = true;
            handle.current?.dispose();
            handle.current = null;
        };
    }, []);
    // Any React render (new props, theme, size) repaints once.
    useEffect(() => {
        handle.current?.invalidate();
    });
    const invalidate = useCallback(() => handle.current?.invalidate(), []);
    /** Running totals of GPU passes for this canvas (zero until the renderer is up). */
    const stats = useCallback(() => handle.current?.stats() ?? { renders: 0, ms: 0 }, []);
    return { canvasRef, invalidate, stats };
}
