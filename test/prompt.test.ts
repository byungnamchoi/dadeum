import { describe, expect, it } from 'vitest';
import { CHANNELS, TONES, type Channel, type RewriteRequest, type Tone } from '../src/core/domain';
import { buildUserMessage } from '../src/core/prompt';

const base: RewriteRequest = {
  mode: 'rewrite',
  draft: '내일 회의 3시로 옮겨도 될까요? 자료는 오전중에 보낼께요',
  context: '',
  channel: 'email',
  tone: 'polite',
  concise: false,
  model: 'claude-opus-5-5',
  styleSamples: '',
};

const channels = Object.keys(CHANNELS) as Channel[];
const tones = Object.keys(TONES) as Tone[];

describe('buildUserMessage', () => {
  it('passes the draft through untouched inside the draft block', () => {
    const msg = buildUserMessage(base);
    expect(msg).toMatch(/<draft>\n내일 회의 3시로 옮겨도 될까요\? 자료는 오전중에 보낼께요\n<\/draft>$/);
  });

  for (const channel of channels) {
    for (const tone of tones) {
      it(`rewrite for ${channel}/${tone} carries exactly that channel and tone guidance`, () => {
        const msg = buildUserMessage({ ...base, channel, tone });
        for (const c of channels) expect(msg.includes(CHANNELS[c].prompt)).toBe(c === channel);
        for (const t of tones) expect(msg.includes(TONES[t].prompt)).toBe(t === tone && channel !== 'weekly');
      });
    }
  }

  it('the weekly report channel asks for a bulleted summary and sends no style samples', () => {
    const msg = buildUserMessage({ ...base, channel: 'weekly', styleSamples: '넵 확인했습니다!' });
    expect(msg).toContain('주간업무 보고');
    expect(msg).toContain('"- "');
    expect(msg).not.toContain('<tone>');
    expect(msg).not.toContain('<style_samples>');
    expect(msg).toContain('<length>');
  });

  it('asks for a shorter message only when concise is on', () => {
    expect(buildUserMessage({ ...base, concise: true })).toContain('간결하게');
    expect(buildUserMessage({ ...base, concise: false })).not.toContain('간결하게');
    expect(buildUserMessage({ ...base, concise: false })).toContain('비슷한 분량');
  });

  it('proofread sends no channel, tone or length guidance', () => {
    const msg = buildUserMessage({ ...base, mode: 'proofread', concise: true });
    for (const c of channels) expect(msg).not.toContain(CHANNELS[c].prompt);
    for (const t of tones) expect(msg).not.toContain(TONES[t].prompt);
    expect(msg).not.toContain('<length>');
    expect(msg).toContain('맞춤법, 띄어쓰기, 문법 오류만');
  });

  it('sends style samples in rewrite mode only, and only when there are some', () => {
    const samples = '넵 확인했습니다!\n내일 오전까지 공유드릴게요~';
    const rewrite = buildUserMessage({ ...base, styleSamples: `  ${samples}\n` });
    expect(rewrite).toContain(`<style_samples>\n${samples}\n</style_samples>`);
    expect(rewrite.indexOf('<style_samples>')).toBeLessThan(rewrite.indexOf('<draft>'));
    expect(buildUserMessage({ ...base, mode: 'proofread', styleSamples: samples })).not.toContain(samples);
    expect(buildUserMessage({ ...base, styleSamples: ' \n ' })).not.toContain('<style_samples>\n');
  });

  it('a revision sends the original draft, the previous result and the instruction, after the draft', () => {
    const previous = '내일 회의를 3시로 옮겨도 될까요?\n자료는 오전 중에 보낼게요.';
    const msg = buildUserMessage({ ...base, revision: { previous, instruction: ' 더 짧게 \n' } });
    expect(msg).toContain('<draft>\n내일 회의 3시로 옮겨도 될까요? 자료는 오전중에 보낼께요\n</draft>');
    expect(msg).toContain(`<previous_result>\n${previous}\n</previous_result>`);
    expect(msg).toMatch(/<revision>\n더 짧게\n<\/revision>$/);
    expect(msg.indexOf('<draft>')).toBeLessThan(msg.indexOf('<previous_result>'));
    for (const c of channels) expect(msg.includes(CHANNELS[c].prompt)).toBe(c === base.channel);
    expect(buildUserMessage(base)).not.toContain('<previous_result>');
  });

  it('includes the received message as context only when there is one', () => {
    expect(buildUserMessage({ ...base, context: '   \n ' })).not.toContain('<context>\n');
    const msg = buildUserMessage({ ...base, context: '팀장님: 회의 시간 조정 가능할까요?' });
    expect(msg).toContain('<context>\n팀장님: 회의 시간 조정 가능할까요?\n</context>');
    expect(msg.indexOf('<context>\n')).toBeLessThan(msg.indexOf('<draft>'));
  });
});
