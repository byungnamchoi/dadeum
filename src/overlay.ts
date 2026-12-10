import type { OverlayInit, RuntimeMessage } from './core/domain';
import { parseInit, parseTabMessage } from './core/messages';
import { buttonBox, dragOffset, layerBox, nextView, type Box, type Offset, type OverlayEvent, type OverlayView } from './core/overlay';

const DRAG_THRESHOLD = 4;

const CSS = `
:host { all: initial; }
.fab {
  position: fixed; box-sizing: border-box; width: 44px; height: 44px; margin: 0; padding: 0;
  border: 0; border-radius: 22px; background: none; color: #fff; cursor: grab; touch-action: none;
  font: 700 14px/1 system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif;
  opacity: 0.6;
}
.pill {
  position: absolute; top: 0; right: 0; box-sizing: border-box; width: 44px; height: 44px; overflow: hidden; pointer-events: none;
  border: 1px solid rgb(255 255 255 / 0.35); border-radius: 22px; background: #1f6f5c;
  box-shadow: 0 2px 6px rgb(0 0 0 / 0.18), 0 6px 18px rgb(0 0 0 / 0.16);
}
.word { position: absolute; top: 0; left: 14px; width: 28px; line-height: 42px; white-space: nowrap; visibility: hidden; }
.pen { position: absolute; top: 11px; right: 11px; width: 20px; height: 20px; }
.fab:hover, .fab:focus-visible, .fab[aria-expanded='true'], .fab.dragging { opacity: 1; }
.fab:focus-visible { outline: 3px solid #1f6f5c; outline-offset: 3px; box-shadow: 0 0 0 2px #fff; }
.fab.dragging { cursor: grabbing; }
.layer {
  position: fixed; box-sizing: border-box; margin: 0; padding: 0; overflow: hidden; border-radius: 16px;
  background: transparent; -webkit-backdrop-filter: blur(18px) saturate(1.4); backdrop-filter: blur(18px) saturate(1.4);
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.1), 0 12px 32px rgb(0 0 0 / 0.22), 0 2px 8px rgb(0 0 0 / 0.12);
}
.layer[hidden] { display: none; }
iframe { display: block; width: 100%; height: 100%; border: 0; background: transparent; color-scheme: light dark; }
@media (prefers-color-scheme: dark) {
  .layer { box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14), 0 12px 32px rgb(0 0 0 / 0.5); }
}
@media (prefers-reduced-motion: no-preference) {
  .fab { transition: opacity 120ms ease-out; }
  .fab.writes .pill { animation: open 5s linear infinite; }
  .fab.writes .word { visibility: visible; animation: ink 5s linear infinite; }
  .fab.writes .pen { animation: write 5s linear infinite; }
  .fab.writes:hover *, .fab.writes:focus-visible *, .fab.writes.dragging * { animation: none; }
  .fab.writes:hover .word, .fab.writes:focus-visible .word, .fab.writes.dragging .word { visibility: hidden; }
  @keyframes open { 0%, 78%, 100% { width: 44px; } 4%, 72% { width: 88px; } }
  @keyframes ink {
    0%, 6% { clip-path: inset(0 100% 0 0); opacity: 1; }
    30%, 68% { clip-path: inset(0 0 0 0); opacity: 1; }
    72%, 100% { clip-path: inset(0 0 0 0); opacity: 0; }
  }
  @keyframes write {
    0%, 2%, 36%, 100% { transform: translate(0, 0); }
    6% { transform: translate(-42.7px, -9px); }
    9% { transform: translate(-39.2px, -2px); }
    12% { transform: translate(-35.7px, -9px); }
    15% { transform: translate(-32.2px, -2px); }
    18% { transform: translate(-28.7px, -9px); }
    21% { transform: translate(-25.2px, -2px); }
    24% { transform: translate(-21.7px, -9px); }
    27% { transform: translate(-18.2px, -2px); }
    30% { transform: translate(-14.7px, -9px); }
  }
  .layer:not([hidden]) { animation: rise 140ms ease-out; }
  @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
}
@media print {
  .fab, .layer { display: none !important; }
}
`;

const SVG = 'http://www.w3.org/2000/svg';
const PEN = ['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z', 'm15 5 4 4'];

function penButton() {
  const pill = document.createElement('span');
  pill.className = 'pill';
  pill.setAttribute('aria-hidden', 'true');
  const word = document.createElement('span');
  word.className = 'word';
  word.textContent = '다듬';
  const pen = document.createElementNS(SVG, 'svg');
  pen.setAttribute('class', 'pen');
  pen.setAttribute('viewBox', '0 0 24 24');
  for (const [name, value] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) {
    pen.setAttribute(name, value);
  }
  for (const d of PEN) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    pen.append(path);
  }
  pill.append(word, pen);
  return pill;
}

function viewport() {
  return { width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight };
}

function place(el: HTMLElement, { left, top, width, height }: Box) {
  Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
}

function send(message: RuntimeMessage) {
  chrome.runtime.sendMessage(message).catch(() => {});
}

function mount({ token, offset: saved }: OverlayInit) {
  let view: OverlayView = 'collapsed';
  let offset = saved;
  let frame: HTMLIFrameElement | null = null;

  const host = document.createElement('dadeum-overlay');
  host.style.cssText =
    'all: initial !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 0 !important; height: 0 !important; overflow: visible !important; z-index: 2147483647 !important; display: block !important;';
  host.dataset.state = view;
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'fab';
  fab.append(penButton());
  fab.title = '다듬 · 끌어서 옮길 수 있어요';
  fab.setAttribute('aria-controls', 'dadeum-layer');
  fab.setAttribute('aria-expanded', 'false');
  fab.classList.add('writes');
  fab.setAttribute('aria-label', '다듬 열기');

  const layer = document.createElement('section');
  layer.className = 'layer';
  layer.id = 'dadeum-layer';
  layer.setAttribute('aria-label', '다듬');
  layer.hidden = true;
  root.append(fab, layer);

  function layout() {
    const vp = viewport();
    place(fab, buttonBox(offset, vp));
    place(layer, layerBox(offset, vp));
  }

  function ensureFrame() {
    if (frame) return frame;
    frame = document.createElement('iframe');
    frame.title = '다듬 패널';
    frame.allow = 'clipboard-write *';
    frame.src = `${chrome.runtime.getURL('panel/panel.html')}#overlay=${token}`;
    layer.append(frame);
    return frame;
  }

  function apply(event: OverlayEvent, refocus = true) {
    const was = view;
    view = nextView(view, event);
    host.dataset.state = view;
    const expanded = view === 'expanded';
    layer.hidden = !expanded;
    fab.setAttribute('aria-expanded', String(expanded));
    fab.classList.toggle('writes', !expanded);
    fab.setAttribute('aria-label', expanded ? '다듬 접기' : '다듬 열기');
    if (expanded && was !== 'expanded') ensureFrame().focus();
    if (!expanded && was === 'expanded' && refocus) fab.focus();
  }

  window.addEventListener('resize', layout);
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (view === 'expanded' && event.button === 0 && !event.composedPath().includes(host)) apply('collapse', false);
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (view === 'expanded' && event.key === 'Escape' && !event.isComposing) apply('collapse');
    },
    true,
  );
  window.addEventListener('message', (event) => {
    if (frame && event.source === frame.contentWindow && event.data === 'dadeum:collapse') apply('collapse');
  });
  document.addEventListener('fullscreenchange', () => {
    host.style.setProperty('display', document.fullscreenElement ? 'none' : 'block', 'important');
  });

  let drag: { x: number; y: number; start: Offset; moved: boolean } | null = null;
  let suppressClick = false;

  fab.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, y: event.clientY, start: offset, moved: false };
    fab.setPointerCapture(event.pointerId);
  });
  fab.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    fab.classList.add('dragging');
    offset = dragOffset(drag.start, dx, dy, viewport());
    layout();
  });
  const endDrag = (event: PointerEvent) => {
    if (drag?.moved) {
      suppressClick = event.type === 'pointerup';
      send({ type: 'overlay-offset', offset });
    }
    drag = null;
    fab.classList.remove('dragging');
  };
  fab.addEventListener('pointerup', endDrag);
  fab.addEventListener('pointercancel', endDrag);
  fab.addEventListener('click', () => {
    if (!chrome.runtime?.id) host.remove();
    else if (suppressClick) suppressClick = false;
    else apply('toggle');
  });
  fab.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && view === 'expanded') apply('collapse');
  });

  for (const stale of document.querySelectorAll('dadeum-overlay')) stale.remove();
  layout();
  document.documentElement.append(host);
  return apply;
}

function start() {
  const init: RuntimeMessage = { type: 'overlay-init' };
  const ready = chrome.runtime
    .sendMessage(init)
    .then(parseInit, () => null)
    .then((parsed) => parsed && mount(parsed));
  chrome.runtime.onMessage.addListener((raw, _sender, reply) => {
    const message = parseTabMessage(raw);
    if (!message) return false;
    ready.then((apply) => apply?.(message.command)).catch(console.error);
    reply(true);
    return false;
  });
}

const scope = globalThis as { dadeumOverlay?: true };
if (!scope.dadeumOverlay) {
  scope.dadeumOverlay = true;
  start();
}
