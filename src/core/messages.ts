import type { RuntimeMessage } from './domain';
import { DEFAULT_OFFSET, type Offset } from './overlay';

const isRecord = (raw: unknown): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null;
const isFiniteNumber = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw);

function readOffset(raw: unknown): Offset | null {
  if (!isRecord(raw)) return null;
  const { right, top } = raw;
  return isFiniteNumber(right) && isFiniteNumber(top) ? { right, top } : null;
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
  if (raw.type !== 'overlay-offset') return null;
  const offset = readOffset(raw.offset);
  return offset && { type: 'overlay-offset', offset };
}
