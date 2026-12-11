/**
 * AibertoOpenUiRenderer — lazy OpenUI Lang renderer (isolated from app boot).
 * Location: src/app/ai-assistant/openui/AibertoOpenUiRenderer.tsx
 *
 * Keep this module out of the critical path: OpenUI injects :root CSS and must
 * share the same React instance as the app (Vite dedupe).
 */
import { Renderer } from '@openuidev/react-lang';
import { aibertoOpenUiLibrary, ThemeProvider } from './aiberto-openui-library';

export type AibertoOpenUiRendererProps = {
  readonly text: string;
  readonly streaming?: boolean;
};

export default function AibertoOpenUiRenderer({
  text,
  streaming = false,
}: AibertoOpenUiRendererProps) {
  return (
    <div
      className="aiberto-openui relative isolate min-w-0 w-full max-w-full overflow-x-auto overflow-y-visible rounded-xl border border-border/40 bg-card/40 p-2 text-foreground [contain:layout_paint] [&_*]:max-w-full"
      data-aiberto-openui="true"
    >
      <ThemeProvider mode="dark">
        <Renderer response={text} library={aibertoOpenUiLibrary} isStreaming={streaming} />
      </ThemeProvider>
    </div>
  );
}
