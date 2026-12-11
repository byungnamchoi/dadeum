import { describe, expect, it } from 'vitest';
import { MODELS, type ModelId, type RewriteRequest } from '../src/core/domain';
import { SYSTEM_PROMPT } from '../src/core/prompt';
import { requestParams } from '../src/core/request';

const base: RewriteRequest = {
  mode: 'rewrite',
  draft: '내일 회의 3시로 옮겨도 될까요',
  context: '',
  channel: 'slack',
  tone: 'neutral',
  concise: true,
  model: 'claude-opus-5-5',
  styleSamples: '',
};

describe('requestParams', () => {
  it('sends Opus 5.5 at effort low with the default server-side fallback and its beta', () => {
    const params = requestParams(base);
    expect(params.model).toBe('claude-opus-5-5');
    expect(params.output_config?.effort).toBe('low');
    expect(params.fallbacks).toBe('default');
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01']);
  });

  it('sends Haiku 5.5 with no fallbacks parameter and no fallback beta', () => {
    const params = requestParams({ ...base, model: 'claude-haiku-5-5' });
    expect(params.model).toBe('claude-haiku-5-5');
    expect(params.output_config?.effort).toBe('low');
    expect('fallbacks' in params).toBe(false);
    expect('betas' in params).toBe(false);
  });

  it('leaves thinking at its default on Opus 5.5 and turns it off on Haiku 5.5', () => {
    expect('thinking' in requestParams(base)).toBe(false);
    expect(requestParams({ ...base, model: 'claude-haiku-5-5' }).thinking).toEqual({ type: 'disabled' });
  });

  it.each(Object.keys(MODELS) as ModelId[])('proofreading always goes to Haiku 5.5 when %s is chosen', (model) => {
    const params = requestParams({ ...base, mode: 'proofread', model });
    expect(params.model).toBe('claude-haiku-5-5');
    expect(params.thinking).toEqual({ type: 'disabled' });
    expect('fallbacks' in params).toBe(false);
  });

  it.each(Object.keys(MODELS) as ModelId[])('%s asks for structured output and marks the fixed system prompt for caching', (model) => {
    const params = requestParams({ ...base, model });
    expect(params.output_config?.format?.type).toBe('json_schema');
    expect(params.system).toEqual([{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }]);
    expect(params.messages).toHaveLength(1);
  });
});
