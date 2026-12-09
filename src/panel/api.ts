import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { PanelState, RewriteRequest } from '../core/domain';
import { buildUserMessage, SYSTEM_PROMPT } from '../core/prompt';
import { errorState, interpretResponse, RewriteResultSchema } from '../core/response';

export async function requestRewrite(apiKey: string, req: RewriteRequest): Promise<PanelState> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  try {
    const message = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(RewriteResultSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildUserMessage(req) }],
    });
    return interpretResponse(message);
  } catch (err) {
    return errorState(err);
  }
}
