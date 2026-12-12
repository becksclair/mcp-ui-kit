import { useEffect, useRef, useState } from 'react';
// Mirrors a prop into local state so a component stays interactive on the
// canvas without a handler, yet still follows the prop when it changes.
export function useSyncedState(value, onChange) {
    const [state, setState] = useState(value);
    useEffect(() => setState(value), [value]);
    const update = (next) => {
        setState(next);
        onChange?.(next);
    };
    return [state, update];
}
export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF]';
// Tracks an element's border-box size (0 × 0 until mounted).
export function useElementSize() {
    const ref = useRef(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    useEffect(() => {
        const el = ref.current;
        if (!el)
            return;
        const update = () => setSize({ width: el.offsetWidth, height: el.offsetHeight });
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return [ref, size];
}
