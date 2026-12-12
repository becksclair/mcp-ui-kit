import './styles.css';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// GlassTabs — a segmented control whose selection slides as a liquid glass lens.
//
//   const [view, setView] = useState('week')
//   <GlassTabs
//     aria-label="Range"
//     value={view}
//     onValueChange={setView}
//     options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]}
//   />
//
// Behaviour comes from UI SDK's segmented control: a radiogroup with one tab stop, arrow
// keys that move the selection, and a hidden radio per option so `name` submits with a
// form. Needs @ui-sdk/core and @ui-sdk/react. Colours come from the classes below:
// change `highlightClassName` to recolour the lens. COPY VERBATIM. MIT.
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { GlassLens } from './glass-lens.js';
const sizes = {
    sm: 'h-7 px-3 text-xs gap-1.5 [&_svg]:size-3.5',
    md: 'h-8 px-3.5 text-[13px] gap-1.5 [&_svg]:size-4',
    lg: 'h-10 px-4 text-sm gap-2 [&_svg]:size-4',
};
// Outer corners concentric with the pill items (`item half-height + p-1`).
const stacked = {
    sm: 'rounded-[18px]',
    md: 'rounded-[20px]',
    lg: 'rounded-[24px]',
};
export function GlassTabs({ options, value, onValueChange, orientation = 'horizontal', name, size = 'md', highlightClassName = 'bg-white dark:bg-neutral-700', className = '', ...aria }) {
    const vertical = orientation === 'vertical';
    const corners = /(^|\s)!?rounded-/.test(className) ? '' : vertical ? stacked[size] : 'rounded-full';
    return (_jsxs(SegmentedControl, { "aria-label": aria['aria-label'], value: value, onValueChange: (next) => {
            if (next !== null)
                onValueChange(next);
        }, orientation: orientation, name: name, "data-glass-host": "", "data-mcp-glass": "", className: `relative isolate inline-flex ${vertical ? 'flex-col items-stretch' : 'items-center'} gap-1 ${corners} bg-black/[0.05] p-1 dark:bg-white/[0.08] ${className}`, children: [_jsx(GlassLens, { value: value, orientation: orientation }), options.map((o) => {
                const selected = o.value === value;
                return (_jsxs(SegmentedControlItem, { value: o.value, "aria-label": o['aria-label'], "data-mcp-glass": "", className: `relative inline-flex cursor-pointer items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors duration-200 outline-none [[data-glass-moving]_&]:transition-none select-none focus-visible:ring-2 focus-visible:ring-[#3291FF] [&_svg]:shrink-0 ${sizes[size]} ${selected
                        ? 'text-neutral-900 dark:text-white [[data-glass-traveling]_&]:text-neutral-500 dark:[[data-glass-traveling]_&]:text-neutral-400'
                        : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'}`, children: [selected && (_jsx("span", { "aria-hidden": true, "data-glass-highlight": "", "data-mcp-glass": "", className: `absolute inset-0 rounded-full [[data-glass-moving]_&]:opacity-0 ${highlightClassName}` })), o.icon && _jsx("span", { "data-mcp-glass": "", className: "relative z-20 flex", children: o.icon }), o.label !== undefined && o.label !== null && o.label !== '' && _jsx("span", { "data-mcp-glass": "", className: "relative z-20", children: o.label })] }, o.value));
            })] }));
}
export default GlassTabs;
