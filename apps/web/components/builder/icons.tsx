// Line icons from the Figma builder frames (Icon/flower, paper, ribbon, bookmark, rotate, reset,
// undo, cart), redrawn with `currentColor` so they follow the selected / muted states.
// Stroke widths keep Figma's 1.8px at 24px (DESIGN.md §5). Other icons come from lucide-react.
import type { SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'viewBox'>;

function Svg({ viewBox, children, ...props }: IconProps & { viewBox: string }) {
  return (
    <svg
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

export function FlowerIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 26 26" strokeWidth={1.95} {...props}>
      <circle cx="13" cy="9.75" r="3.25" />
      <path d="M13 13a3.25 3.25 0 1 0 3.25-3.25A3.25 3.25 0 1 0 13 6.5a3.25 3.25 0 1 0-3.25 3.25A3.25 3.25 0 1 0 13 13Zm0 0v9.75m0-4.333c-2.167-2.167-4.333-2.167-6.5-1.084m6.5 3.25c2.167-2.166 4.333-2.166 6.5-1.083" />
    </Svg>
  );
}

export function PaperIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 26 26" strokeWidth={1.95} {...props}>
      <path d="M4.333 7.583 13 3.25l8.667 4.333L13 11.917 4.333 7.583Z" />
      <path d="M4.333 13 13 17.333 21.667 13M4.333 18.417 13 22.75l8.667-4.333" />
    </Svg>
  );
}

export function RibbonIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 26 26" strokeWidth={1.95} {...props}>
      <path d="M13 13 4.333 7.583v10.834L13 13Zm0 0 8.667-5.417v10.834L13 13Zm-1.083 1.083L8.667 22.75m5.416-8.667 3.25 8.667" />
    </Svg>
  );
}

export function BookmarkIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 26 26" strokeWidth={1.95} {...props}>
      <path d="M6.5 3.25h13v19.5L13 18.417 6.5 22.75V3.25Z" />
    </Svg>
  );
}

export function RotateIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 21 21" strokeWidth={1.575} {...props}>
      <path d="M17.5 10.5a7 7 0 1 1-2.013-4.988M17.5 3.5v4.375h-4.375" />
    </Svg>
  );
}

export function ResetViewIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 21 21" strokeWidth={1.575} {...props}>
      <path d="M2.625 10.5h3.5m8.75 0h3.5M10.5 2.625v3.5m0 8.75v3.5" />
      <circle cx="10.5" cy="10.5" r="3.5" />
    </Svg>
  );
}

export function UndoIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 21 21" strokeWidth={1.575} {...props}>
      <path d="M7.875 14.875 3.5 10.5l4.375-4.375M3.5 10.5h9.625a4.375 4.375 0 0 1 0 8.75h-1.75" />
    </Svg>
  );
}

export function CartIcon(props: IconProps) {
  return (
    <Svg viewBox="0 0 32 32" strokeWidth={2.4} {...props}>
      <path d="M4 5.333h2.667L10 20h14.667L28 10.667H9.333" />
      <circle cx="12" cy="25.333" r="2" />
      <circle cx="22.667" cy="25.333" r="2" />
    </Svg>
  );
}
