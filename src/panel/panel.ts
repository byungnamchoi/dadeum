import { z } from 'zod';
import {
  CHANNELS,
  MODES,
  STORAGE_KEYS,
  TONES,
  type Correction,
  type Mode,
  type PanelState,
  type Prefs,
  type RewriteRequest,
} from '../core/domain';
import { errorState, NO_KEY } from '../core/response';
import { parseApiKey, parseHandoff, parsePrefs } from '../core/storage';
import { requestRewrite } from './api';

z.config({ jitless: true });

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const ui = {
  settingsToggle: $<HTMLButtonElement>('settings-toggle'),
  settings: $<HTMLElement>('settings'),
  keyForm: $<HTMLFormElement>('key-form'),
  keyInput: $<HTMLInputElement>('api-key'),
  keyStatus: $<HTMLElement>('key-status'),
  compose: $<HTMLFormElement>('compose'),
  context: $<HTMLTextAreaElement>('context'),
  draft: $<HTMLTextAreaElement>('draft'),
  channel: $<HTMLFieldSetElement>('channel'),
  tone: $<HTMLFieldSetElement>('tone'),
  concise: $<HTMLInputElement>('concise'),
  rewrite: $<HTMLButtonElement>('rewrite'),
  proofread: $<HTMLButtonElement>('proofread'),
  shortcut: $<HTMLElement>('shortcut'),
  output: $<HTMLElement>('output'),
};

let state: PanelState = { kind: 'idle' };
let lastRequest: RewriteRequest | null = null;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function renderOptions(fieldset: HTMLFieldSetElement, name: string, registry: Record<string, { label: string }>) {
  const options = fieldset.querySelector('.options')!;
  for (const [id, { label }] of Object.entries(registry)) {
    options.append(el('label', {}, el('input', { type: 'radio', name, value: id }), el('span', {}, label)));
  }
}

function selected(fieldset: HTMLFieldSetElement): string {
  return fieldset.querySelector<HTMLInputElement>('input:checked')?.value ?? '';
}

function select(fieldset: HTMLFieldSetElement, value: string) {
  const input = fieldset.querySelector<HTMLInputElement>(`input[value="${value}"]`);
  if (input) input.checked = true;
}

function currentPrefs(): Prefs {
  return parsePrefs({ channel: selected(ui.channel), tone: selected(ui.tone), concise: ui.concise.checked });
}

function render(next: PanelState) {
  state = next;
  ui.compose.ariaBusy = String(state.kind === 'loading');
  syncActions();
  ui.output.replaceChildren(...view(state));
}

function syncActions() {
  ui.rewrite.disabled = ui.proofread.disabled = state.kind === 'loading' || !ui.draft.value.trim();
}

function view(state: PanelState): Node[] {
  switch (state.kind) {
    case 'idle':
      return [];
    case 'loading':
      return [el('p', { className: 'loading' }, el('span', { className: 'spinner', ariaHidden: 'true' }), '다듬는 중...')];
    case 'done':
      return [resultView(state.result.text), correctionsView(state.result.corrections)];
    case 'error': {
      const action =
        state.error === 'no-key' || state.error === 'auth'
          ? el('button', { type: 'button', className: 'secondary', onclick: openSettings }, '설정 열기')
          : state.error === 'refusal' || state.error === 'truncated'
            ? null
            : el('button', { type: 'button', className: 'secondary', onclick: retry }, '다시 시도');
      return [el('div', { className: 'error', role: 'alert' }, el('p', {}, state.message), ...(action ? [action] : []))];
    }
  }
}

function resultView(text: string): Node {
  const tip = el('span', { className: 'tip', role: 'status' });
  const copy = el('button', { type: 'button', className: 'primary copy' }, '복사');
  let timer: number | undefined;
  copy.addEventListener('click', async () => {
    clearTimeout(timer);
    let ok = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      ok = false;
    }
    copy.textContent = ok ? '복사됨' : '복사 실패';
    copy.toggleAttribute('data-copied', ok);
    tip.textContent = ok ? '클립보드에 복사했어요' : '복사하지 못했어요. 직접 선택해서 복사해 주세요';
    timer = window.setTimeout(() => {
      copy.textContent = '복사';
      copy.removeAttribute('data-copied');
      tip.textContent = '';
    }, 1800);
  });
  return el(
    'section',
    { className: 'result' },
    el('div', { className: 'result-head' }, el('h2', {}, '결과'), tip, copy),
    el('p', { className: 'result-text', id: 'result-text' }, text),
  );
}

function correctionsView(corrections: Correction[]): Node {
  if (corrections.length === 0) {
    return el('p', { className: 'muted corrections-empty' }, '고친 맞춤법은 없어요.');
  }
  return el(
    'section',
    { className: 'corrections' },
    el('h2', {}, `맞춤법 ${corrections.length}곳`),
    el(
      'ul',
      {},
      ...corrections.map(({ before, after, reason }) =>
        el(
          'li',
          {},
          el('span', { className: 'change' }, el('del', {}, before), ' → ', el('ins', {}, after)),
          el('span', { className: 'reason' }, reason),
        ),
      ),
    ),
  );
}

async function run(req: RewriteRequest) {
  lastRequest = req;
  try {
    const { [STORAGE_KEYS.apiKey]: raw } = await chrome.storage.local.get(STORAGE_KEYS.apiKey);
    const apiKey = parseApiKey(raw);
    if (!apiKey) return render(NO_KEY);
    render({ kind: 'loading' });
    render(await requestRewrite(apiKey, req));
  } catch (err) {
    render(errorState(err));
  }
}

function retry() {
  if (lastRequest) void run(lastRequest);
}

function openSettings() {
  ui.settings.hidden = false;
  ui.settingsToggle.ariaExpanded = 'true';
  ui.keyInput.focus();
}

async function showKeyStatus() {
  const { [STORAGE_KEYS.apiKey]: raw } = await chrome.storage.local.get(STORAGE_KEYS.apiKey);
  const key = parseApiKey(raw);
  ui.keyStatus.textContent = key ? `저장된 키: ...${key.slice(-4)}` : '저장된 키가 없어요.';
  return key;
}

async function applyHandoff(raw: unknown) {
  const handoff = parseHandoff(raw);
  if (!handoff) return;
  const win = await chrome.windows.getCurrent();
  if (handoff.windowId !== win.id) return;
  await chrome.storage.session.remove(STORAGE_KEYS.handoff);
  const target = handoff.field === 'draft' ? ui.draft : ui.context;
  target.value = handoff.text;
  ui.draft.focus();
  target.classList.remove('filled');
  void target.offsetWidth;
  target.classList.add('filled');
  syncActions();
}

async function init() {
  renderOptions(ui.channel, 'channel', CHANNELS);
  renderOptions(ui.tone, 'tone', TONES);
  ui.rewrite.prepend(`${MODES.rewrite.label} `);
  ui.proofread.textContent = MODES.proofread.label;
  ui.shortcut.textContent = /Mac/.test(navigator.userAgent) ? '⌘↵' : 'Ctrl+↵';

  const { [STORAGE_KEYS.prefs]: rawPrefs } = await chrome.storage.local.get(STORAGE_KEYS.prefs);
  const prefs = parsePrefs(rawPrefs);
  select(ui.channel, prefs.channel);
  select(ui.tone, prefs.tone);
  ui.concise.checked = prefs.concise;

  ui.compose.addEventListener('change', () => {
    chrome.storage.local.set({ [STORAGE_KEYS.prefs]: currentPrefs() }).catch(console.error);
  });
  ui.compose.addEventListener('input', syncActions);
  ui.compose.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !ui.rewrite.disabled) {
      event.preventDefault();
      ui.compose.requestSubmit(ui.rewrite);
    }
  });
  ui.compose.addEventListener('submit', (event) => {
    event.preventDefault();
    const submitter = event.submitter as HTMLButtonElement | null;
    const mode = (submitter?.value ?? 'rewrite') as Mode;
    void run({ mode, draft: ui.draft.value, context: ui.context.value, ...currentPrefs() });
  });

  ui.settingsToggle.addEventListener('click', () => {
    const open = ui.settings.hidden;
    ui.settings.hidden = !open;
    ui.settingsToggle.ariaExpanded = String(open);
    if (open) ui.keyInput.focus();
  });
  ui.keyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const key = parseApiKey(ui.keyInput.value);
    if (key) await chrome.storage.local.set({ [STORAGE_KEYS.apiKey]: key });
    else await chrome.storage.local.remove(STORAGE_KEYS.apiKey);
    ui.keyInput.value = '';
    await showKeyStatus();
    if (key) {
      ui.settings.hidden = true;
      ui.settingsToggle.ariaExpanded = 'false';
      ui.draft.focus();
      if (state.kind === 'error' && (state.error === 'no-key' || state.error === 'auth')) render({ kind: 'idle' });
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[STORAGE_KEYS.handoff];
    if (area === 'session' && change?.newValue) applyHandoff(change.newValue).catch(console.error);
  });

  if (!(await showKeyStatus())) openSettings();
  const { [STORAGE_KEYS.handoff]: pending } = await chrome.storage.session.get(STORAGE_KEYS.handoff);
  await applyHandoff(pending);
  render({ kind: 'idle' });
}

init().catch((err: unknown) => {
  console.error(err);
  render({ kind: 'error', error: 'other', message: '패널을 불러오지 못했어요. 패널을 닫았다 다시 열어 주세요.' });
});
