import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { z } from 'zod';
import type { ErrorKind, PanelState } from './domain';

export const RewriteResultSchema = z.object({
  text: z.string(),
  corrections: z.array(z.object({ before: z.string(), after: z.string(), reason: z.string() })),
});

type ErrorState = Extract<PanelState, { kind: 'error' }>;

const fail = (error: ErrorKind, message: string): ErrorState => ({ kind: 'error', error, message });

export const NO_KEY = fail('no-key', 'API 키가 아직 없어요. 설정에서 Claude API 키를 넣어 주세요.');

export function interpretResponse(message: Pick<BetaMessage, 'stop_reason' | 'content'>): PanelState {
  if (message.stop_reason === 'refusal') {
    return fail('refusal', 'Claude가 이 내용은 다듬을 수 없다고 했어요. 표현을 조금 바꿔 다시 시도해 주세요.');
  }
  if (message.stop_reason === 'max_tokens') {
    return fail('truncated', '결과가 길어 중간에 끊겼어요. 초안을 나눠서 다시 시도해 주세요.');
  }
  const lastFallback = message.content.findLastIndex((block) => block.type === 'fallback');
  const text = message.content
    .slice(lastFallback + 1)
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');
  const parsed = RewriteResultSchema.safeParse(parseJson(text));
  if (!parsed.success) {
    return fail('other', '응답을 읽지 못했어요. 다시 시도해 주세요.');
  }
  const corrections = parsed.data.corrections.filter((c) => c.before !== c.after);
  return { kind: 'done', result: { ...parsed.data, corrections } };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

type ErrorClass = abstract new (...args: never[]) => Error;

const ERROR_TABLE: ReadonlyArray<readonly [ErrorClass, ErrorKind, string]> = [
  [Anthropic.AuthenticationError, 'auth', 'API 키가 올바르지 않아요. 설정에서 키를 다시 확인해 주세요.'],
  [Anthropic.PermissionDeniedError, 'auth', '이 API 키로는 요청할 수 없어요. Claude Console에서 키 권한을 확인해 주세요.'],
  [Anthropic.PaymentRequiredError, 'other', '결제 정보나 크레딧이 부족해요. Claude Console의 Billing에서 확인해 주세요.'],
  [Anthropic.EnforcedSpendLimitReachedError, 'rate-limit', '이번 달 사용 한도에 도달했어요. Claude Console에서 한도를 확인해 주세요.'],
  [Anthropic.RateLimitError, 'rate-limit', '요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.'],
  [Anthropic.OverloadedError, 'rate-limit', 'Claude가 지금 붐벼요. 잠시 후 다시 시도해 주세요.'],
  [Anthropic.APIConnectionError, 'network', 'Claude에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'],
  [Anthropic.InternalServerError, 'other', 'Claude 서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'],
];

export function errorState(err: unknown): ErrorState {
  const match = ERROR_TABLE.find(([cls]) => err instanceof cls);
  if (match) return fail(match[1], match[2]);
  const status = err instanceof Anthropic.APIError && err.status ? ` (HTTP ${err.status})` : '';
  return fail('other', `요청을 처리하지 못했어요${status}. 잠시 후 다시 시도해 주세요.`);
}
