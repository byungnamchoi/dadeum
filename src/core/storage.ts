import { z } from 'zod';
import {
  CHANNELS,
  DEFAULT_PREFS,
  HISTORY_MAX,
  MODELS,
  MODES,
  STYLE_SAMPLES_MAX,
  TONES,
  type Channel,
  type Draft,
  type Handoff,
  type HistoryEntry,
  type Mode,
  type ModelId,
  type Prefs,
  type Surface,
  type Tone,
} from './domain';
import { RewriteResultSchema } from './response';

const ids = <K extends string>(registry: Record<K, unknown>) => Object.keys(registry) as [K, ...K[]];

const PrefsSchema = z
  .object({
    channel: z.enum(ids<Channel>(CHANNELS)).catch(DEFAULT_PREFS.channel),
    tone: z.enum(ids<Tone>(TONES)).catch(DEFAULT_PREFS.tone),
    concise: z.boolean().catch(DEFAULT_PREFS.concise),
    model: z.enum(ids<ModelId>(MODELS)).catch(DEFAULT_PREFS.model),
  })
  .catch(DEFAULT_PREFS);

const SurfaceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('side'), windowId: z.number() }),
  z.object({ kind: z.literal('overlay'), tabId: z.number() }),
]);

export function parseSurface(raw: unknown): Surface | null {
  const parsed = SurfaceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const HandoffSchema = z.object({
  to: SurfaceSchema,
  field: z.enum(['draft', 'context']),
  text: z.string(),
  channel: z.enum(ids<Channel>(CHANNELS)).optional().catch(undefined),
});

const HistoryEntrySchema = z.object({
  id: z.string(),
  time: z.number(),
  mode: z.enum(ids<Mode>(MODES)),
  channel: z.enum(ids<Channel>(CHANNELS)),
  tone: z.enum(ids<Tone>(TONES)),
  concise: z.boolean(),
  excerpt: z.string(),
  draft: z.string(),
  context: z.string(),
  result: RewriteResultSchema,
});

export function parseHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((item) => {
      const parsed = HistoryEntrySchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    })
    .slice(0, HISTORY_MAX);
}

export function parsePrefs(raw: unknown): Prefs {
  return PrefsSchema.parse(raw);
}

export function parseHandoff(raw: unknown): Handoff | null {
  const parsed = HandoffSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const DraftSchema = z.object({ draft: z.string(), context: z.string(), writer: z.string() });

export function parseDraft(raw: unknown): Draft | null {
  const parsed = DraftSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseStyleSamples(raw: unknown): string {
  return typeof raw === 'string' ? raw.slice(0, STYLE_SAMPLES_MAX) : '';
}

export function parseApiKey(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}
