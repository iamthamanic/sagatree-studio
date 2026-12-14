/**
 * WizardHatIcon — pointed wizard hat glyph for Aiberto color settings.
 * Location: src/app/ai-assistant/mascot/WizardHatIcon.tsx
 */
import type { SVGProps } from 'react';

export type WizardHatIconProps = SVGProps<SVGSVGElement> & {
  size?: number | string;
  weight?: 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone';
};

function strokeForWeight(weight: WizardHatIconProps['weight']): number {
  switch (weight) {
    case 'thin':
      return 8;
    case 'light':
      return 10;
    case 'bold':
      return 16;
    case 'fill':
      return 0;
    default:
      return 12;
  }
}

export function WizardHatIcon({
  size = 24,
  weight = 'regular',
  className,
  ...rest
}: WizardHatIconProps) {
  const filled = weight === 'fill';
  const stroke = strokeForWeight(weight);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={filled ? undefined : stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      {...rest}
    >
      {/* Tall bent cone + wide brim — unmistakable wizard hat. */}
      <path d="M 156 18 C 142 70 118 118 88 156 L 196 164 C 170 120 160 72 156 18 Z" />
      <path d="M 40 176 C 40 176 88 152 136 152 C 184 152 232 176 232 176 C 232 176 184 204 136 204 C 88 204 40 176 40 176 Z" />
      {/* Band */}
      <path d="M 100 148 H 184" />
      {/* Buckle */}
      <rect x="124" y="136" width="28" height="20" rx="4" />
      {/* Tip star */}
      <path d="M156 28 L160 40 L172 40 L162 48 L166 60 L156 52 L146 60 L150 48 L140 40 L152 40 Z" />
    </svg>
  );
}
