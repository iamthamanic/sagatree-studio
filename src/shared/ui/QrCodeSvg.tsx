/**
 * QrCodeSvg — Crisp, deterministic inline SVG QR code with guaranteed white quiet zone.
 * Location: src/shared/ui/QrCodeSvg.tsx
 *
 * Uses `#FFFFFF` 4-module quiet zone and `#030508` modules in BOTH Dark (Tief-Obsidian)
 * and Light (Warmes Papier) themes so phone cameras scan reliably. Zero external APIs.
 */
import { useMemo } from 'react';
import { cn } from './utils';
import { encodeQrMatrix } from './qr-encoder';

const QUIET_ZONE_MODULES = 4;

export interface QrCodeSvgProps {
  readonly value: string;
  readonly size?: number;
  readonly label?: string;
  readonly className?: string;
}

export function QrCodeSvg({
  value,
  size = 168,
  label = 'QR code',
  className,
}: QrCodeSvgProps) {
  const { viewBoxSize, pathData, version } = useMemo(() => {
    const matrix = encodeQrMatrix(value);
    const total = matrix.size + QUIET_ZONE_MODULES * 2;
    const segments: string[] = [];
    for (let row = 0; row < matrix.size; row += 1) {
      const line = matrix.modules[row];
      if (!line) continue;
      for (let col = 0; col < matrix.size; col += 1) {
        if (!line[col]) continue;
        const x = col + QUIET_ZONE_MODULES;
        const y = row + QUIET_ZONE_MODULES;
        segments.push(`M${x},${y}h1v1h-1z`);
      }
    }
    return {
      viewBoxSize: total,
      pathData: segments.join(''),
      version: matrix.version,
    };
  }, [value]);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-qr-code-svg=""
      data-qr-version={version}
      data-qr-quiet-zone={QUIET_ZONE_MODULES}
      className={cn('block shrink-0 rounded-md border border-border bg-white', className)}
    >
      <rect
        x={0}
        y={0}
        width={viewBoxSize}
        height={viewBoxSize}
        fill="#FFFFFF"
        data-qr-quiet-rect=""
      />
      <path d={pathData} fill="#030508" />
    </svg>
  );
}
