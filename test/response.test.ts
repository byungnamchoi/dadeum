import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { describe, expect, it } from 'vitest';
import { errorState, interpretResponse } from '../src/core/response';

type Msg = Pick<BetaMessage, 'stop_reason' | 'content'>;

const result = {
  text: '내일 회의를 3시로 옮겨도 될까요? 자료는 오전 중에 보낼게요.',
  corrections: [{ before: '보낼께요', after: '보낼게요', reason: '‘-ㄹ게요’가 표준어' }],
};

const text = (t: string) => ({ type: 'text', text: t, citations: null }) as BetaMessage['content'][number];
const msg = (content: BetaMessage['content'], stop_reason: Msg['stop_reason'] = 'end_turn'): Msg => ({ content, stop_reason });

describe('interpretResponse', () => {
  it('returns the structured result from the text block', () => {
    expect(interpretResponse(msg([text(JSON.stringify(result))]))).toEqual({ kind: 'done', result });
  });

  it('drops corrections that change nothing', () => {
    const noisy = { ...result, corrections: [{ before: '끝나서', after: '끝나서', reason: '띄어쓰기' }, ...result.corrections] };
    expect(interpretResponse(msg([text(JSON.stringify(noisy))]))).toEqual({ kind: 'done', result });
  });

  it('ignores thinking blocks', () => {
    const thinking = { type: 'thinking', thinking: '', signature: 'sig' } as BetaMessage['content'][number];
    expect(interpretResponse(msg([thinking, text(JSON.stringify(result))]))).toEqual({ kind: 'done', result });
  });

  it('uses only the output after the last fallback switch point', () => {
    const fallback = {
      type: 'fallback',
      from: { model: 'claude-opus-5-5' },
      to: { model: 'claude-opus-5' },
      trigger: { type: 'refusal', category: null },
    } as unknown as BetaMessage['content'][number];
    const state = interpretResponse(msg([text('{"text":"부분'), fallback, text(JSON.stringify(result))]));
    expect(state).toEqual({ kind: 'done', result });
  });

  it('reports a refusal', () => {
    expect(interpretResponse(msg([], 'refusal'))).toMatchObject({ kind: 'error', error: 'refusal' });
  });

  it('reports truncation at max_tokens even when partial JSON arrived', () => {
    expect(interpretResponse(msg([text('{"text":"잘린')], 'max_tokens'))).toMatchObject({ kind: 'error', error: 'truncated' });
  });

  it('reports malformed or off-schema output as other', () => {
    expect(interpretResponse(msg([text('그냥 문장')]))).toMatchObject({ kind: 'error', error: 'other' });
    expect(interpretResponse(msg([text('{"text":"x"}')]))).toMatchObject({ kind: 'error', error: 'other' });
  });
});

describe('errorState', () => {
  const headers = new Headers();
  const body = (type: string, details?: object) => ({ type: 'error', error: { type, message: 'm', details } });

  it.each([
    ['401', new Anthropic.AuthenticationError(401, body('authentication_error'), 'm', headers), 'auth'],
    ['403', new Anthropic.PermissionDeniedError(403, body('permission_error'), 'm', headers), 'auth'],
    ['429', new Anthropic.RateLimitError(429, body('rate_limit_error'), 'm', headers), 'rate-limit'],
    ['529', new Anthropic.OverloadedError(529, body('overloaded_error'), 'm', headers), 'rate-limit'],
    ['connection', new Anthropic.APIConnectionError({ message: 'offline' }), 'network'],
    ['timeout', new Anthropic.APIConnectionTimeoutError(), 'network'],
    ['500', new Anthropic.InternalServerError(500, body('api_error'), 'm', headers), 'other'],
    ['400', new Anthropic.BadRequestError(400, body('invalid_request_error'), 'm', headers), 'other'],
    ['non-API', new TypeError('boom'), 'other'],
  ] as const)('maps %s to %s', (_, err, kind) => {
    expect(errorState(err).error).toBe(kind);
  });

  it('tells the monthly spend cap apart from a plain rate limit', () => {
    const cap = new Anthropic.EnforcedSpendLimitReachedError(
      429,
      body('rate_limit_error', { error_code: 'enforced_spend_limit_reached' }),
      'm',
      headers,
    );
    const plain = new Anthropic.RateLimitError(429, body('rate_limit_error'), 'm', headers);
    expect(errorState(cap).error).toBe('rate-limit');
    expect(errorState(cap).message).not.toBe(errorState(plain).message);
    expect(errorState(cap).message).toContain('한도');
  });
});
