import type { OverlayInit, RuntimeMessage, TabMessage } from './domain';
import { DEFAULT_OFFSET, type Offset } from './overlay';

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null;
const isFiniteNumber = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw);

function readOffset(raw: unknown): Offset | null {
  if (!isRecord(raw)) return null;
  const { right, bottom } = raw;
  return isFiniteNumber(right) && isFiniteNumber(bottom) ? { right, bottom } : null;
}

export function parseOffset(raw: unknown): Offset {
  return readOffset(raw) ?? DEFAULT_OFFSET;
}

export function parseToken(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length >= 32 ? raw : null;
}

export function parseMessage(raw: unknown): RuntimeMessage | null {
  if (!isRecord(raw)) return null;
  if (raw.type === 'overlay-surface' && typeof raw.token === 'string') return { type: 'overlay-surface', token: raw.token };
  if (raw.type === 'overlay-init') return { type: 'overlay-init' };
  if (raw.type !== 'overlay-offset') return null;
  const offset = readOffset(raw.offset);
  return offset && { type: 'overlay-offset', offset };
}

export function parseTabMessage(raw: unknown): TabMessage | null {
  if (!isRecord(raw) || raw.type !== 'overlay-command') return null;
  return raw.command === 'toggle' || raw.command === 'expand' ? { type: 'overlay-command', command: raw.command } : null;
}

export function parseInit(raw: unknown): OverlayInit | null {
  if (!isRecord(raw)) return null;
  const token = parseToken(raw.token);
  return token ? { token, offset: parseOffset(raw.offset) } : null;
}
