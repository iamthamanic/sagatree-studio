/**
 * AibertoDotFace — compatibility facade over the animated SVG mascot.
 * Location: src/app/ai-assistant/AibertoDotFace.tsx
 *
 * Keeps the previous public import path; chrome defaults to sidebar tile.
 */
import { AibertoMascot } from './mascot/AibertoMascot';

export type AibertoDotFaceProps = {
  open?: boolean;
  busy?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  chrome?: 'tile' | 'bare';
};

export function AibertoDotFace({
  open = false,
  size = 'lg',
  className = '',
  chrome = 'tile',
}: AibertoDotFaceProps) {
  return <AibertoMascot open={open} size={size} chrome={chrome} className={className} />;
}
