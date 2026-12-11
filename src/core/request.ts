import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { MODELS, PROOFREAD_MODEL, type RewriteRequest } from './domain';
import { buildUserMessage, SYSTEM_PROMPT } from './prompt';
import { RewriteResultSchema } from './response';

const SERVER_FALLBACK: Pick<MessageCreateParamsNonStreaming, 'betas' | 'fallbacks'> = {
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
};

export function requestParams(req: RewriteRequest): MessageCreateParamsNonStreaming {
  const model = MODELS[req.mode === 'proofread' ? PROOFREAD_MODEL : req.model];
  return {
    model: model.apiModel,
    max_tokens: 16000,
    ...(model.serverFallback && SERVER_FALLBACK),
    ...(model.thinkingOff && { thinking: { type: 'disabled' as const } }),
    output_config: { effort: model.effort, format: betaZodOutputFormat(RewriteResultSchema) },
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: buildUserMessage(req) }],
  };
}
