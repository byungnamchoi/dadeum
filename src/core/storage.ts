import { z } from 'zod';
import { CHANNELS, DEFAULT_PREFS, MODELS, STYLE_SAMPLES_MAX, TONES, type Channel, type Handoff, type ModelId, type Prefs, type Tone } from './domain';

const ids = <K extends string>(registry: Record<K, unknown>) => Object.keys(registry) as [K, ...K[]];

const PrefsSchema = z
  .object({
    channel: z.enum(ids<Channel>(CHANNELS)).catch(DEFAULT_PREFS.channel),
    tone: z.enum(ids<Tone>(TONES)).catch(DEFAULT_PREFS.tone),
    concise: z.boolean().catch(DEFAULT_PREFS.concise),
    model: z.enum(ids<ModelId>(MODELS)).catch(DEFAULT_PREFS.model),
  })
  .catch(DEFAULT_PREFS);

const HandoffSchema = z.object({
  windowId: z.number(),
  field: z.enum(['draft', 'context']),
  text: z.string(),
  channel: z.enum(ids<Channel>(CHANNELS)).optional().catch(undefined),
});

export function parsePrefs(raw: unknown): Prefs {
  return PrefsSchema.parse(raw);
}

export function parseHandoff(raw: unknown): Handoff | null {
  const parsed = HandoffSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseStyleSamples(raw: unknown): string {
  return typeof raw === 'string' ? raw.slice(0, STYLE_SAMPLES_MAX) : '';
}

export function parseApiKey(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}
