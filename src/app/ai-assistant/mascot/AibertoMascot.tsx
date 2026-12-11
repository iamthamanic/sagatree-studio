/**
 * AibertoMascot — animated SVG wizard-ghost companion (product mount).
 * Location: src/app/ai-assistant/mascot/AibertoMascot.tsx
 *
 * Registers with the singleton rAF engine; SVG geometry is built imperatively.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { readAibertoPrefs, subscribeAibertoPrefs } from '../aiberto-prefs';
import { resolveAibertoPalette } from './aiberto-palette';
import { registerAibertoMascot } from './aiberto-mascot-engine';
import {
  getAibertoMcpShieldVisible,
  getAibertoMotionMode,
  subscribeAibertoRuntime,
} from './aiberto-runtime';
import './aiberto-mascot.css';

export type AibertoMascotProps = {
  open?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** `tile` = 56×56 sidebar box; `bare` = header/dock without chrome. */
  chrome?: 'tile' | 'bare';
  className?: string;
  title?: string;
};

export function AibertoMascot({
  open = false,
  size = 'sm',
  chrome = 'tile',
  className = '',
  title,
}: AibertoMascotProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const uid = useId().replace(/:/g, '');
  const [tileBoost, setTileBoost] = useState(() => {
    const prefs = readAibertoPrefs();
    return resolveAibertoPalette(prefs.colorVariant, prefs.customHex, {
      hatHex: prefs.hatHex,
      bandHex: prefs.bandHex,
      starHex: prefs.starHex,
      eyeHex: prefs.eyeHex,
    }).tileBoost;
  });

  useEffect(() => {
    const sync = () => {
      const prefs = readAibertoPrefs();
      setTileBoost(
        resolveAibertoPalette(prefs.colorVariant, prefs.customHex, {
          hatHex: prefs.hatHex,
          bandHex: prefs.bandHex,
          starHex: prefs.starHex,
          eyeHex: prefs.eyeHex,
        }).tileBoost,
      );
    };
    return subscribeAibertoPrefs(sync);
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    return registerAibertoMascot(svg, uid);
  }, [uid]);

  const motionMode = useSyncExternalStore(
    subscribeAibertoRuntime,
    getAibertoMotionMode,
    getAibertoMotionMode,
  );
  const mcpShield = useSyncExternalStore(
    subscribeAibertoRuntime,
    getAibertoMcpShieldVisible,
    getAibertoMcpShieldVisible,
  );
  const showMcpShield = mcpShield && motionMode === 'mcp-active';
  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  return (
    <span
      className={`aiberto-mascot ${className}`.trim()}
      data-aiberto-face={open ? 'open' : 'idle'}
      data-open={open ? 'true' : 'false'}
      data-size={size}
      data-chrome={chrome}
      data-tile-boost={tileBoost ? 'true' : 'false'}
      data-mcp-shield={showMcpShield ? 'true' : 'false'}
      title={title}
      aria-hidden
    >
      <svg ref={svgRef} className="mascot" data-mascot viewBox="0 0 128 128" aria-hidden="true" />
      {showMcpShield ? (
        <span
          className={`aiberto-mcp-shield${reduceMotion ? ' is-static' : ''}`}
          data-aiberto-mcp-shield
        >
          MCP
        </span>
      ) : null}
    </span>
  );
}
