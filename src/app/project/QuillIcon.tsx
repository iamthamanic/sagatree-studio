/**
 * QuillIcon — Lorekeeper tab mark. Federkiel with ink stroke, tinted by currentColor.
 * Location: src/app/project/QuillIcon.tsx
 */
import quillMask from './lorekeeper-quill.png';

export function QuillIcon({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block bg-current ${className ?? 'size-4 shrink-0'}`}
      style={{
        maskImage: `url(${quillMask})`,
        WebkitMaskImage: `url(${quillMask})`,
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
      }}
    />
  );
}
