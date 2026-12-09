import Anthropic from '@anthropic-ai/sdk';
import type { PanelState, RewriteRequest } from '../core/domain';
import { requestParams } from '../core/request';
import { errorState, interpretResponse } from '../core/response';

export async function requestRewrite(apiKey: string, req: RewriteRequest): Promise<PanelState> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  try {
    return interpretResponse(await client.beta.messages.create(requestParams(req)));
  } catch (err) {
    return errorState(err);
  }
}
