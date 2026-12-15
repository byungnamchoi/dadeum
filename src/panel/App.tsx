import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  AlertCircleIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  DiffIcon,
  KeyRoundIcon,
  SettingsIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  CHANNELS,
  MODELS,
  HISTORY_MAX,
  MODES,
  REVISIONS,
  STYLE_SAMPLES_MAX,
  TONES,
  type Channel,
  type Draft,
  type ErrorKind,
  type HandoffField,
  type HistoryEntry,
  type Mode,
  type ModelId,
  type PanelState,
  type Prefs,
  type RewriteRequest,
  type RewriteResult,
  type Surface,
} from '../core/domain';
import { diffSegments, type Segment } from '../core/diff';
import { addHistory, historyEntry, removeHistory } from '../core/history';
import { errorState, NO_KEY } from '../core/response';
import { requestRewrite } from './api';
import {
  collapseOverlay,
  deleteApiKey,
  identifySurface,
  loadApiKey,
  loadDraft,
  loadHistory,
  loadPrefs,
  loadStyleSamples,
  onDraftFromElsewhere,
  onHandoff,
  pendingHandoff,
  saveApiKey,
  saveDraft,
  savePrefs,
  saveStyleSamples,
  takeHandoff,
  updateHistory,
} from './chrome';

type ErrorState = Extract<PanelState, { kind: 'error' }>;

const ERROR_UI: Record<ErrorKind, { action: 'settings' | 'retry' | null; variant: 'default' | 'destructive' }> = {
  'no-key': { action: 'settings', variant: 'default' },
  auth: { action: 'settings', variant: 'destructive' },
  'rate-limit': { action: 'retry', variant: 'destructive' },
  network: { action: 'retry', variant: 'destructive' },
  refusal: { action: null, variant: 'destructive' },
  truncated: { action: null, variant: 'destructive' },
  other: { action: 'retry', variant: 'destructive' },
};

const LOAD_FAILED: ErrorState = {
  kind: 'error',
  error: 'other',
  message: '패널을 불러오지 못했어요. 다시 시도해 주세요.',
};

const MODEL_ITEMS = (Object.entries(MODELS) as [ModelId, (typeof MODELS)[ModelId]][]).map(([value, { label }]) => ({
  value,
  label,
}));

const SHORTCUT = /Mac/.test(navigator.userAgent) ? '⌘↵' : 'Ctrl+↵';

interface Loaded {
  prefs: Prefs;
  apiKey: string | null;
  styleSamples: string;
  history: HistoryEntry[];
  handoff: unknown;
  draft: Draft | null;
  surface: Surface;
}

type Boot = { kind: 'loading' } | ({ kind: 'ready' } & Loaded) | { kind: 'failed' } | { kind: 'inert' };

async function load(): Promise<Boot> {
  const surface = await identifySurface();
  if (!surface) return { kind: 'inert' };
  const [prefs, apiKey, styleSamples, history, handoff, draft] = await Promise.all([
    loadPrefs(),
    loadApiKey(),
    loadStyleSamples(),
    loadHistory(),
    pendingHandoff(),
    loadDraft(),
  ]);
  return { kind: 'ready', surface, prefs, apiKey, styleSamples, history, handoff, draft };
}

export function App() {
  const [boot, setBoot] = useState<Boot>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    load().then(setBoot, (err: unknown) => {
        console.error(err);
        setBoot({ kind: 'failed' });
    });
  }, [attempt]);

  function retry() {
    setBoot({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }

  switch (boot.kind) {
    case 'loading':
    case 'inert':
      return null;
    case 'failed':
      return (
        <Shell>
          <ErrorView state={LOAD_FAILED} onAction={retry} />
        </Shell>
      );
    case 'ready':
      return <Panel loaded={boot} />;
  }
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-3 pb-6 break-keep">{children}</div>;
}

function Panel({ loaded }: { loaded: Loaded }) {
  const { prefs: initialPrefs, apiKey: initialKey } = loaded;
  const [run, setRun] = useState<{ state: PanelState; request: RewriteRequest | null }>({
    state: { kind: 'idle' },
    request: null,
  });
  const embedded = loaded.surface.kind === 'overlay';
  const [draft, setDraft] = useState(loaded.draft?.draft ?? '');
  const [context, setContext] = useState(loaded.draft?.context ?? '');
  const synced = useRef<{ draft: string; context: string } | null>(loaded.draft);
  const [prefs, setPrefs] = useState(initialPrefs);
  const [savedKey, setSavedKey] = useState(initialKey);
  const [keyInput, setKeyInput] = useState('');
  const [styleSamples, setStyleSamples] = useState(loaded.styleSamples);
  const [history, setHistory] = useState(loaded.history);
  const [restored, setRestored] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(!initialKey);
  const [flash, setFlash] = useState<{ field: HandoffField } | null>(null);
  const [autoChannel, setAutoChannel] = useState<Channel | null>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const samplesRef = useRef<HTMLTextAreaElement>(null);

  const { state, request } = run;
  const loading = state.kind === 'loading';
  const canSubmit = !loading && draft.trim() !== '';
  const shown = 'result' in state ? state.result : undefined;
  const pendingMode = loading && !request?.revision ? request?.mode : undefined;

  function openSettings() {
    flushSync(() => setSettingsOpen(true));
    keyRef.current?.focus();
  }

  async function submit(next: RewriteRequest, current?: RewriteResult) {
    const show = (state: PanelState) =>
      setRun({ state: state.kind === 'error' && current ? { ...state, result: current } : state, request: next });
    try {
      const apiKey = await loadApiKey();
      if (!apiKey) return show(NO_KEY);
      show({ kind: 'loading', result: current });
      const answer = await requestRewrite(apiKey, next);
      show(answer);
      if (answer.kind === 'done') {
        const entry = historyEntry(next, answer.result, crypto.randomUUID(), Date.now());
        changeHistory((list) => addHistory(list, entry));
      }
    } catch (err) {
      show(errorState(err));
    }
  }

  function changeHistory(change: (list: HistoryEntry[]) => HistoryEntry[]) {
    updateHistory(change).then(setHistory, console.error);
  }

  function restore(entry: HistoryEntry) {
    if (loading) return;
    const { mode, draft, context, channel, tone, concise, result } = entry;
    setDraft(draft);
    setContext(context);
    setAutoChannel(null);
    updatePrefs({ channel, tone, concise });
    setRun({
      state: { kind: 'done', result },
      request: { mode, draft, context, channel, tone, concise, model: prefs.model, styleSamples },
    });
    setRestored((n) => n + 1);
  }

  function revise(instruction: string) {
    if (!request || !shown || loading) return;
    void submit({ ...request, revision: { previous: shown.text, instruction } }, shown);
  }

  function start(mode: Mode) {
    void submit({ mode, draft, context, ...prefs, styleSamples });
  }

  function updateStyleSamples(text: string) {
    setStyleSamples(text);
    saveStyleSamples(text);
  }

  function updatePrefs(patch: Partial<Prefs>) {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }

  useEffect(() => savePrefs(prefs), [prefs]);

  useEffect(() => {
    if (synced.current?.draft === draft && synced.current.context === context) return;
    synced.current = null;
    saveDraft(draft, context);
  }, [draft, context]);

  useEffect(
    () =>
      onDraftFromElsewhere((remote) => {
        synced.current = remote;
        setDraft(remote.draft);
        setContext(remote.context);
      }),
    [],
  );

  useEffect(() => {
    if (!embedded) return;
    document.documentElement.dataset.surface = 'overlay';
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) collapseOverlay();
    };
    const onFocus = () => {
      if (document.activeElement === document.body) (initialKey ? draftRef : keyRef).current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('focus', onFocus);
    };
  }, [embedded, initialKey]);

  function onComposeKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && canSubmit) {
      event.preventDefault();
      start('rewrite');
    }
  }

  async function onSaveKey(event: FormEvent) {
    event.preventDefault();
    const key = await saveApiKey(keyInput);
    if (!key) return;
    setKeyInput('');
    setSavedKey(key);
    setSettingsOpen(false);
    draftRef.current?.focus();
    setRun((prev) => {
      if (prev.state.kind !== 'error' || ERROR_UI[prev.state.error].action !== 'settings') return prev;
      const { result } = prev.state;
      return { ...prev, state: result ? { kind: 'done', result } : { kind: 'idle' } };
    });
  }

  async function onDeleteKey() {
    await deleteApiKey();
    setSavedKey(null);
    keyRef.current?.focus();
  }

  useEffect(() => {
    async function applyHandoff(raw: unknown) {
      const handoff = await takeHandoff(raw, loaded.surface);
      if (!handoff) return;
      (handoff.field === 'draft' ? setDraft : setContext)(handoff.text);
      if (handoff.channel) updatePrefs({ channel: handoff.channel });
      setAutoChannel(handoff.channel ?? null);
      draftRef.current?.focus();
      setFlash({ field: handoff.field });
    }

    if (!initialKey) keyRef.current?.focus();
    else if (embedded) draftRef.current?.focus();
    applyHandoff(loaded.handoff).catch(console.error);
    return onHandoff((raw) => applyHandoff(raw).catch(console.error));
  }, [loaded]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 1200);
    return () => clearTimeout(timer);
  }, [flash]);

  const flashed = (field: HandoffField) => (flash?.field === field ? 'border-ring bg-accent dark:bg-input/60' : '');

  return (
    <Shell>
      <Collapsible
        open={settingsOpen}
        onOpenChange={(open) => (open ? openSettings() : setSettingsOpen(false))}
        className={embedded ? 'contents' : 'flex flex-col gap-3'}
      >
        <header
          className={
            embedded
              ? 'sticky top-0 z-10 -mx-4 -mt-3 -mb-1 flex items-center justify-between bg-background/90 px-4 pt-3 pb-2 backdrop-blur-md'
              : 'flex items-center justify-between'
          }
        >
          <h1 className="font-heading text-lg font-semibold tracking-tight">다듬</h1>
          <div className="flex items-center gap-1">
            <CollapsibleTrigger render={<Button variant="ghost" size="sm" />}>
              <SettingsIcon data-icon="inline-start" />
              설정
            </CollapsibleTrigger>
            {embedded && (
              <Button variant="ghost" size="icon-sm" aria-label="다듬 닫기" title="닫기 (Esc)" onClick={collapseOverlay}>
                <XIcon />
              </Button>
            )}
          </div>
        </header>
        <CollapsibleContent id="settings" keepMounted>
          <Card size="sm">
            <CardContent className="flex flex-col gap-5">
              <form onSubmit={onSaveKey}>
                <Field>
                  <FieldLabel htmlFor="api-key">Claude API 키</FieldLabel>
                  <div className="flex gap-2">
                    <Input
                      id="api-key"
                      ref={keyRef}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="sk-ant-..."
                      className="text-sm"
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                    />
                    <Button type="submit" variant="secondary" disabled={!keyInput.trim()}>
                      저장
                    </Button>
                  </div>
                  <FieldDescription className="text-xs">
                    Claude Console(console.anthropic.com)의 API Keys에서 발급해요. claude.ai 구독과는 별개예요. 키는
                    이 브라우저에만 저장돼요.
                  </FieldDescription>
                  <div className="flex min-h-7 items-center justify-between gap-2">
                    <p role="status" className="flex items-center gap-1.5 text-xs font-medium">
                      <KeyRoundIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                      {savedKey ? `저장된 키: ...${savedKey.slice(-4)}` : '저장된 키가 없어요.'}
                    </p>
                    {savedKey && (
                      <Button type="button" variant="ghost" size="xs" className="text-destructive" onClick={onDeleteKey}>
                        <Trash2Icon data-icon="inline-start" />
                        키 삭제
                      </Button>
                    )}
                  </div>
                </Field>
              </form>
              <Field>
                <FieldLabel htmlFor="model">모델</FieldLabel>
                <Select
                  items={MODEL_ITEMS}
                  value={prefs.model}
                  onValueChange={(model) => model && updatePrefs({ model })}
                >
                  <SelectTrigger id="model" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODEL_ITEMS.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription className="text-xs">맞춤법만은 항상 Haiku 5.5로 보냅니다.</FieldDescription>
              </Field>
              <Field>
                <div className="flex min-h-6 items-center justify-between gap-2">
                  <FieldLabel htmlFor="style-samples">
                    내 말투 샘플 <span className="font-normal text-muted-foreground">선택</span>
                  </FieldLabel>
                  {styleSamples && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        updateStyleSamples('');
                        samplesRef.current?.focus();
                      }}
                    >
                      비우기
                    </Button>
                  )}
                </div>
                <Textarea
                  id="style-samples"
                  ref={samplesRef}
                  maxLength={STYLE_SAMPLES_MAX}
                  aria-describedby="style-samples-help"
                  placeholder="실제로 보낸 메시지 몇 개를 붙여 넣어 주세요"
                  value={styleSamples}
                  onChange={(e) => updateStyleSamples(e.target.value)}
                  className="max-h-48 min-h-18 text-sm"
                />
                <FieldDescription id="style-samples-help" className="flex justify-between gap-3 text-xs">
                  <span>다듬기 때 끝맺음, 길이, 줄바꿈 습관을 따라 해요. 내용은 옮기지 않아요.</span>
                  <span className="shrink-0 tabular-nums">
                    {styleSamples.length.toLocaleString()} / {STYLE_SAMPLES_MAX.toLocaleString()}
                  </span>
                </FieldDescription>
              </Field>
            </CardContent>
          </Card>
        </CollapsibleContent>
      </Collapsible>

      <form aria-busy={loading} noValidate onSubmit={(e) => e.preventDefault()} onKeyDown={onComposeKeyDown}>
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="context">
              받은 메시지 / 상황 <span className="font-normal text-muted-foreground">선택</span>
            </FieldLabel>
            <Textarea
              id="context"
              placeholder="답장할 메시지나 상황을 넣으면 말투와 내용을 맞춰요"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              className={`max-h-48 min-h-18 text-sm ${flashed('context')}`}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="draft">내 초안</FieldLabel>
            <Textarea
              id="draft"
              ref={draftRef}
              placeholder={CHANNELS[prefs.channel].draftHint ?? '보낼 내용을 편하게 적어 주세요'}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className={`max-h-80 min-h-36 text-sm ${flashed('draft')}`}
            />
          </Field>
          <Choice
            legend="채널"
            registry={CHANNELS}
            value={prefs.channel}
            onChange={(channel) => {
              setAutoChannel(null);
              updatePrefs({ channel });
            }}
            note={autoChannel && `가져온 페이지에 맞춰 ${CHANNELS[autoChannel].label} 채널을 골랐어요.`}
          />
          {!CHANNELS[prefs.channel].toneless && (
            <Choice legend="말투" registry={TONES} value={prefs.tone} onChange={(tone) => updatePrefs({ tone })} />
          )}
          <Field orientation="horizontal">
            <Switch id="concise" checked={prefs.concise} onCheckedChange={(concise) => updatePrefs({ concise })} />
            <FieldLabel htmlFor="concise">간결하게</FieldLabel>
          </Field>
          <div className="flex gap-2">
            <Button type="button" size="lg" className="flex-1" disabled={!canSubmit} onClick={() => start('rewrite')}>
              {pendingMode === 'rewrite' && <Spinner aria-hidden="true" data-icon="inline-start" />}
              {MODES.rewrite.label}
              <Kbd className="bg-primary-foreground/15 text-primary-foreground/80">{SHORTCUT}</Kbd>
            </Button>
            <Button type="button" size="lg" variant="outline" disabled={!canSubmit} onClick={() => start('proofread')}>
              {pendingMode === 'proofread' && <Spinner aria-hidden="true" data-icon="inline-start" />}
              {MODES.proofread.label}
            </Button>
          </div>
        </FieldGroup>
      </form>

      <section aria-live="polite" className="flex flex-col gap-3">
        {state.kind === 'loading' && !shown && <LoadingView />}
        {state.kind === 'error' && (
          <ErrorView
            state={state}
            onAction={() =>
              ERROR_UI[state.error].action === 'settings' ? openSettings() : request && void submit(request, shown)
            }
          />
        )}
        {shown && request && (
          <ResultView
            key={restored}
            result={shown}
            request={request}
            pending={loading ? (request.revision?.instruction ?? null) : null}
            busy={loading}
            onRevise={revise}
          />
        )}
      </section>

      {history.length > 0 && (
        <HistoryView
          entries={history}
          busy={loading}
          onRestore={restore}
          onRemove={(id) => {
            changeHistory((list) => removeHistory(list, id));
            if (history.length === 1) draftRef.current?.focus();
          }}
          onClear={() => {
            changeHistory(() => []);
            draftRef.current?.focus();
          }}
        />
      )}
    </Shell>
  );
}

function Choice<K extends string>({
  legend,
  registry,
  value,
  onChange,
  note,
}: {
  legend: string;
  registry: Record<K, { label: string }>;
  value: K;
  onChange: (value: K) => void;
  note?: string | null;
}) {
  return (
    <FieldSet className="gap-0">
      <FieldLegend variant="label">{legend}</FieldLegend>
      <ToggleGroup
        variant="outline"
        spacing={0}
        value={[value]}
        onValueChange={([next]) => next && onChange(next as K)}
        className="w-full"
      >
        {(Object.entries(registry) as [K, { label: string }][]).map(([key, option]) => (
          <ToggleGroupItem key={key} value={key} className="flex-1">
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {note !== undefined && (
        <p role="status" className="text-xs text-muted-foreground">
          {note && (
            <span className="mt-1.5 flex items-center gap-1">
              <SparklesIcon aria-hidden="true" className="size-3" />
              {note}
            </span>
          )}
        </p>
      )}
    </FieldSet>
  );
}

function LoadingView() {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner aria-hidden="true" />
          다듬는 중...
        </p>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </CardContent>
    </Card>
  );
}

type CopyStatus = 'idle' | 'copied' | 'failed';

const COPY_UI: Record<CopyStatus, { button: string; tip: string }> = {
  idle: { button: '복사', tip: '' },
  copied: { button: '복사됨', tip: '클립보드에 복사했어요' },
  failed: { button: '복사 실패', tip: '복사하지 못했어요. 직접 선택해서 복사해 주세요' },
};

function ResultView({
  result: { text, corrections },
  request,
  pending,
  busy,
  onRevise,
}: {
  result: RewriteResult;
  request: RewriteRequest;
  pending: string | null;
  busy: boolean;
  onRevise: (instruction: string) => void;
}) {
  const [copy, setCopy] = useState<{ status: CopyStatus }>({ status: 'idle' });
  const [marked, setMarked] = useState(request.mode === 'proofread');
  const segments = useMemo(() => (marked ? diffSegments(request.draft.trim(), text) : null), [marked, request.draft, text]);

  useEffect(() => {
    if (copy.status === 'idle') return;
    const timer = setTimeout(() => setCopy({ status: 'idle' }), 1800);
    return () => clearTimeout(timer);
  }, [copy]);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy({ status: 'copied' });
    } catch {
      setCopy({ status: 'failed' });
    }
  }

  const copied = copy.status === 'copied';
  return (
    <Card>
      <CardHeader>
        <CardTitle>결과</CardTitle>
        <CardDescription role="status" className="text-xs">
          {COPY_UI[copy.status].tip}
        </CardDescription>
        <CardAction className="flex gap-1.5">
          <Toggle variant="outline" size="sm" pressed={marked} onPressedChange={setMarked}>
            <DiffIcon data-icon="inline-start" />
            바뀐 부분
          </Toggle>
          <Button
            type="button"
            variant={copied ? 'secondary' : 'outline'}
            size="sm"
            data-copied={copied || undefined}
            onClick={onCopy}
          >
            {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
            {COPY_UI[copy.status].button}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {segments ? (
          <p id="result-diff" className="text-sm leading-relaxed break-words whitespace-pre-wrap">
            {segments.map((segment, i) => (
              <DiffMark key={i} segment={segment} />
            ))}
          </p>
        ) : (
          <p id="result-text" className="text-sm leading-relaxed break-words whitespace-pre-wrap">
            {text}
          </p>
        )}
      </CardContent>
      {request.mode === 'rewrite' && <RevisionControls pending={pending} busy={busy} onRevise={onRevise} />}
      <Separator />
      <CardContent>
        {corrections.length === 0 ? (
          <p className="text-sm text-muted-foreground">고친 맞춤법은 없어요.</p>
        ) : (
          <section className="corrections flex flex-col gap-3">
            <h2 className="flex items-center gap-1.5 text-sm font-medium">
              맞춤법 <Badge variant="secondary">{corrections.length}곳</Badge>
            </h2>
            <ul className="flex flex-col gap-2.5">
              {corrections.map(({ before, after, reason }, i) => (
                <li key={i} className="flex flex-col gap-0.5 text-sm">
                  <span className="break-words">
                    <del className="text-muted-foreground decoration-destructive/70">{before}</del>
                    <span className="px-1.5 text-muted-foreground">→</span>
                    <ins className="font-medium no-underline">{after}</ins>
                  </span>
                  <span className="text-xs text-muted-foreground">{reason}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}

const SPACE_MARK: Record<'added' | 'removed', { glyph: string; label: string; line: string }> = {
  added: { glyph: '∨', label: '띄어쓰기 추가', line: '줄바꿈 추가' },
  removed: { glyph: '⌒', label: '띄어쓰기 삭제', line: '줄바꿈 삭제' },
};

const MARK_STYLE = {
  added: 'rounded-sm bg-emerald-500/15 text-foreground underline decoration-emerald-600/70 underline-offset-3 dark:bg-emerald-400/15 dark:decoration-emerald-400/70',
  removed: 'rounded-sm bg-destructive/10 text-muted-foreground line-through decoration-destructive/70',
};

function DiffMark({ segment: { kind, text } }: { segment: Segment }) {
  if (kind === 'same') return text;
  const Tag = kind === 'added' ? 'ins' : 'del';
  if (/\S/.test(text)) {
    return (
      <Tag className={MARK_STYLE[kind]}>
        <span className="sr-only">[{kind === 'added' ? '추가' : '삭제'}] </span>
        {text}
      </Tag>
    );
  }
  const mark = SPACE_MARK[kind];
  const lineBreak = text.includes('\n');
  return (
    <Tag className={`${MARK_STYLE[kind]} px-px no-underline`} title={lineBreak ? mark.line : mark.label}>
      <span className="sr-only">[{lineBreak ? mark.line : mark.label}]</span>
      <span aria-hidden="true">{lineBreak ? '↵' : mark.glyph}</span>
      {kind === 'added' && lineBreak && '\n'}
    </Tag>
  );
}

const REVISION_ENTRIES = Object.entries(REVISIONS);

function RevisionControls({
  pending,
  busy,
  onRevise,
}: {
  pending: string | null;
  busy: boolean;
  onRevise: (instruction: string) => void;
}) {
  const [custom, setCustom] = useState('');
  const customPending = pending !== null && !REVISION_ENTRIES.some(([, r]) => r.instruction === pending);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const instruction = custom.trim();
    if (!instruction || busy) return;
    onRevise(instruction);
    setCustom('');
  }

  return (
    <CardContent role="group" aria-labelledby="revise-heading" aria-busy={busy} className="flex flex-col gap-2">
      <h2 id="revise-heading" className="text-xs font-medium text-muted-foreground">
        다시 고치기
      </h2>
      <div className="flex flex-wrap gap-1.5">
        {REVISION_ENTRIES.map(([id, { label, instruction }]) => (
          <Button
            key={id}
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={busy || undefined}
            className="aria-disabled:opacity-50"
            onClick={() => onRevise(instruction)}
          >
            {pending === instruction && <Spinner aria-hidden="true" data-icon="inline-start" />}
            {label}
          </Button>
        ))}
      </div>
      <form onSubmit={onSubmit} className="flex gap-1.5">
        <Input
          aria-label="직접 요청"
          placeholder="예: 마감일을 맨 앞에 써 줘"
          className="h-7 text-sm"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          size="icon-sm"
          aria-label="요청대로 고치기"
          aria-disabled={busy || !custom.trim() || undefined}
          className="aria-disabled:opacity-50"
        >
          {customPending ? <Spinner aria-hidden="true" /> : <ArrowUpIcon aria-hidden="true" />}
        </Button>
      </form>
    </CardContent>
  );
}

const TIME_FORMAT = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit' });

function HistoryView({
  entries,
  busy,
  onRestore,
  onRemove,
  onClear,
}: {
  entries: HistoryEntry[];
  busy: boolean;
  onRestore: (entry: HistoryEntry) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <Collapsible className="flex flex-col gap-2 border-t pt-3">
      <CollapsibleTrigger
        ref={triggerRef}
        render={<Button variant="ghost" size="sm" className="group/history -ml-2 self-start" />}
      >
        <ChevronRightIcon
          data-icon="inline-start"
          className="transition-transform group-data-[panel-open]/history:rotate-90"
        />
        최근 결과
        <Badge variant="secondary">{entries.length}</Badge>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">최근 {HISTORY_MAX}개까지 보관해요. Chrome을 닫으면 지워져요.</p>
          <Button type="button" variant="ghost" size="xs" className="shrink-0 text-destructive" onClick={onClear}>
            모두 지우기
          </Button>
        </div>
        <ul aria-label="최근 결과 목록" className="flex flex-col gap-1">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-start gap-1">
              <button
                type="button"
                aria-disabled={busy || undefined}
                onClick={() => onRestore(entry)}
                className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-md px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:opacity-50"
              >
                <span className="line-clamp-2 text-sm break-words">{entry.excerpt}</span>
                <span className="text-xs text-muted-foreground">
                  {[
                    TIME_FORMAT.format(entry.time),
                    MODES[entry.mode].label,
                    CHANNELS[entry.channel].label,
                    ...(CHANNELS[entry.channel].toneless ? [] : [TONES[entry.tone].label]),
                  ].join(' · ')}
                </span>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`삭제: ${entry.excerpt}`}
                onClick={() => {
                  onRemove(entry.id);
                  if (entries.length > 1) triggerRef.current?.focus();
                }}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ErrorView({ state, onAction }: { state: ErrorState; onAction: () => void }) {
  const { action, variant } = ERROR_UI[state.error];
  return (
    <Alert variant={variant}>
      {action === 'settings' ? <KeyRoundIcon /> : <AlertCircleIcon />}
      <AlertDescription className="text-pretty">
        <p>{state.message}</p>
      </AlertDescription>
      {action && (
        <div className="col-start-2 mt-2">
          <Button type="button" variant="outline" size="sm" onClick={onAction}>
            {action === 'settings' ? '설정 열기' : '다시 시도'}
          </Button>
        </div>
      )}
    </Alert>
  );
}
