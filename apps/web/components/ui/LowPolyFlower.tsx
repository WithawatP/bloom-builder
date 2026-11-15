import { sceneColors, seedPalette } from '@bloom-builder/shared';

// Temporary low-poly SVG flowers (DESIGN.md §7 "Thumbnail": SVG until real models exist).
// Facets are flat-shaded by darkening one half of each petal, like the 3D scene's flatShading.

/** Darkens (`factor` < 1) or lightens (> 1) a #rrggbb colour — used only for facet shading. */
export function shade(hex: string, factor: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const value = (n >> shift) & 0xff;
    const out = factor < 1 ? value * factor : value + (255 - value) * (factor - 1);
    return Math.round(Math.min(255, Math.max(0, out)));
  };
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, '0')).join('')}`;
}

function point(cx: number, cy: number, radius: number, degrees: number): string {
  const rad = (degrees * Math.PI) / 180;
  return `${(cx + radius * Math.cos(rad)).toFixed(2)},${(cy + radius * Math.sin(rad)).toFixed(2)}`;
}

export interface FlowerHeadProps {
  cx: number;
  cy: number;
  /** Petal tip radius. */
  r: number;
  color: string;
  center?: string;
  petals?: number;
  rotate?: number;
}

/** A faceted flower head as an SVG group. */
export function FlowerHead({ cx, cy, r, color, center, petals = 6, rotate = 0 }: FlowerHeadProps) {
  const step = 360 / petals;
  const dark = shade(color, 0.86);
  const centerColor = center ?? shade(color, 0.78);
  return (
    <g>
      {Array.from({ length: petals }, (_, i) => {
        const a = rotate + i * step - 90;
        const c = `${cx},${cy}`;
        const left = point(cx, cy, r * 0.48, a - step * 0.42);
        const tip = point(cx, cy, r, a);
        const right = point(cx, cy, r * 0.48, a + step * 0.42);
        return (
          <g key={i}>
            <polygon points={`${c} ${left} ${tip}`} fill={color} />
            <polygon points={`${c} ${tip} ${right}`} fill={dark} />
          </g>
        );
      })}
      <polygon
        points={Array.from({ length: 6 }, (_, i) => point(cx, cy, r * 0.3, rotate + i * 60)).join(
          ' ',
        )}
        fill={centerColor}
      />
    </g>
  );
}

/** One flower with stem and two leaves, for empty states. */
export function LowPolyFlower({
  color = seedPalette.flowers.rosePink,
  className,
}: {
  color?: string;
  className?: string;
}) {
  const leaf = sceneColors.foliage;
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={className}>
      <ellipse cx="60" cy="112" rx="30" ry="5" fill={sceneColors.pedestalBottom} />
      <polygon points="58.5,58 61.5,58 61,111 59,111" fill={sceneColors.foliageShadow} />
      <polygon points="60,92 38,78 50,90" fill={sceneColors.foliageLight} />
      <polygon points="60,92 50,90 44,84" fill={leaf} />
      <polygon points="60,80 84,68 72,80" fill={leaf} />
      <polygon points="60,80 72,80 78,74" fill={sceneColors.foliageShadow} />
      <FlowerHead cx={60} cy={42} r={30} color={color} />
    </svg>
  );
}
