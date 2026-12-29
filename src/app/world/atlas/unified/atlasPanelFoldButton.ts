/**
 * Safe DOM builder for AtlasNative3dEditor panel fold buttons (zero innerHTML).
 * Location: src/app/world/atlas/unified/atlasPanelFoldButton.ts
 */
export type PanelFoldKey = 'layers' | 'tools';

const SVG_NS = 'http://www.w3.org/2000/svg';

const PANEL_FOLD_ICON_PATHS: Record<PanelFoldKey, readonly string[]> = {
  layers: ['M12 2 2 7l10 5 10-5-10-5Z', 'm2 12 10 5 10-5', 'm2 17 10 5 10-5'],
  tools: [
    'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z',
  ],
};

function createPanelFoldSvg(key: PanelFoldKey): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'atlas-panel-fold-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  for (const d of PANEL_FOLD_ICON_PATHS[key]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

export function createPanelFoldButton(key: PanelFoldKey, label: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'atlas-panel-fold';
  btn.dataset.atlasPanelFold = key;
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', `atlas-panel-body-${key}`);
  btn.setAttribute('aria-label', label);

  const main = document.createElement('span');
  main.className = 'atlas-panel-fold-main';
  const lbl = document.createElement('span');
  lbl.className = 'atlas-panel-fold-label';
  lbl.textContent = label;
  const chev = document.createElement('span');
  chev.className = 'atlas-panel-fold-chevron';
  chev.setAttribute('aria-hidden', 'true');
  chev.textContent = '▾';

  main.append(createPanelFoldSvg(key), lbl);
  btn.append(main, chev);
  return btn;
}
