import type { Offset, OverlayCommand } from './overlay';

export type Channel = 'email' | 'slack' | 'kakao' | 'weekly';
export type Tone = 'polite' | 'neutral' | 'friendly';
export type Mode = 'rewrite' | 'proofread';
export type ModelId = 'claude-opus-5-5' | 'claude-haiku-5-5';
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface RewriteRequest {
  mode: Mode;
  draft: string;
  context: string;
  channel: Channel;
  tone: Tone;
  concise: boolean;
  model: ModelId;
  styleSamples: string;
  revision?: Revision;
}

export interface Revision {
  previous: string;
  instruction: string;
}

export interface Correction {
  before: string;
  after: string;
  reason: string;
}

export interface RewriteResult {
  text: string;
  corrections: Correction[];
}

export interface HistoryEntry {
  id: string;
  time: number;
  mode: Mode;
  channel: Channel;
  tone: Tone;
  concise: boolean;
  excerpt: string;
  draft: string;
  context: string;
  result: RewriteResult;
}

export type ErrorKind = 'no-key' | 'auth' | 'rate-limit' | 'network' | 'refusal' | 'truncated' | 'other';

export type PanelState =
  | { kind: 'idle' }
  | { kind: 'loading'; result?: RewriteResult }
  | { kind: 'done'; result: RewriteResult }
  | { kind: 'error'; error: ErrorKind; message: string; result?: RewriteResult };

export type HandoffField = 'draft' | 'context';

export type Surface = { kind: 'side'; windowId: number } | { kind: 'overlay'; tabId: number };

export interface Handoff {
  to: Surface;
  field: HandoffField;
  text: string;
  channel?: Channel;
}

export interface Prefs {
  channel: Channel;
  tone: Tone;
  concise: boolean;
  model: ModelId;
}

interface Option {
  label: string;
  prompt: string;
}

interface ChannelOption extends Option {
  toneless?: true;
  draftHint?: string;
}

export const CHANNELS: Record<Channel, ChannelOption> = {
  email: {
    label: '이메일',
    prompt:
      '이메일입니다. 첫머리에 짧은 인사 한 줄, 끝에 짧은 맺음말 한 줄을 둡니다. 상대 이름은 초안이나 <context>에 나올 때만 씁니다. ' +
      '단락은 짧게 나누고 한국 직장에서 실제로 주고받는 메일 정도의 격식을 지킵니다. 제목과 서명은 초안에 있을 때만 남깁니다.',
  },
  slack: {
    label: '슬랙',
    prompt:
      '슬랙 메시지입니다. 인사 블록이나 맺음말 없이 바로 용건부터 씁니다. 한두 문장이나 짧은 줄 몇 개로, 동료에게 업무 메신저로 보내는 말투입니다.',
  },
  kakao: {
    label: '카카오톡',
    prompt:
      '카카오톡 메시지입니다. 짧은 대화체 문장을 줄바꿈으로 나누고 한 줄에 한 가지 말만 담습니다. 문어체와 긴 문장을 피합니다.',
  },
  weekly: {
    label: '주간업무',
    toneless: true,
    draftHint: '이번 주에 한 일을 편하게 적어 주세요',
    prompt:
      '주간업무 보고입니다. 초안은 한 주 동안 한 일을 적은 메모입니다. 이것을 한눈에 읽히는 간략한 주간업무 보고로 요약합니다. ' +
      '이 채널에서는 순서와 목록 기호 규칙 대신 다음을 따릅니다. 같은 업무나 프로젝트끼리 묶어 순서를 정리하고, 소제목 줄을 뺀 모든 항목 줄은 예외 없이 "- "로 시작하는 한 줄로 씁니다. ' +
      '각 줄은 무엇을 했고 어디까지 됐는지를 "~ 완료", "~ 진행 중", "~ 검토"처럼 개조식으로 짧게 끝냅니다. ' +
      '초안에 다음 주 계획이나 이슈가 드러나 있으면 "금주 업무", "차주 계획", "이슈" 같은 짧은 소제목 줄 아래에 나누고, 없으면 소제목 없이 목록만 씁니다. ' +
      '인사와 맺음말은 쓰지 않습니다. 자잘한 과정, 반복, 감상은 덜어 내되 업무 항목, 수치, 날짜, 이름은 빼지 않습니다. ' +
      '초안에 없는 업무, 성과, 계획, 진행률은 지어내지 않습니다.',
  },
};

export const TONES: Record<Tone, Option> = {
  polite: {
    label: '정중하게',
    prompt:
      '정중하게: 윗사람이나 외부 사람에게 보내는 존댓말입니다. 합쇼체와 해요체를 자연스럽게 섞되, 몸을 지나치게 낮추거나 높임을 겹치지 않습니다.',
  },
  neutral: {
    label: '담백하게',
    prompt: '담백하게: 해요체 존댓말로, 감정 표현과 꾸밈을 줄이고 사실과 요청을 또렷하게 씁니다.',
  },
  friendly: {
    label: '친근하게',
    prompt:
      '친근하게: 부드럽고 편한 말투입니다. 초안이 반말이면 반말을, 존댓말이면 편한 해요체를 씁니다. 딱딱한 표현은 풀어 씁니다.',
  },
};

export const MODES: Record<Mode, Option> = {
  rewrite: {
    label: '다듬기',
    prompt: '초안을 아래 채널과 말투에 맞게 다듬어 text에 넣으세요. 맞춤법, 띄어쓰기, 문법도 함께 바로잡습니다.',
  },
  proofread: {
    label: '맞춤법만',
    prompt:
      '맞춤법, 띄어쓰기, 문법 오류만 고치세요. 단어 선택, 어순, 말투, 문장 구조, 줄바꿈은 그대로 둡니다. ' +
      'text는 초안에 corrections의 수정만 적용한 결과입니다. 고칠 것이 없으면 초안을 그대로 돌려줍니다.',
  },
};

export type RevisionId = 'shorter' | 'politer' | 'softer';

export const REVISIONS: Record<RevisionId, { label: string; instruction: string }> = {
  shorter: { label: '더 짧게', instruction: '더 짧게 줄여 주세요. 담긴 정보와 요청은 빼지 않습니다.' },
  politer: { label: '더 정중하게', instruction: '조금 더 정중하게 바꿔 주세요.' },
  softer: { label: '더 부드럽게', instruction: '말투를 조금 더 부드럽게 바꿔 주세요.' },
};

export interface ModelSpec {
  label: string;
  apiModel: string;
  effort: Effort;
  serverFallback: boolean;
  thinkingOff: boolean;
}

export const MODELS: Record<ModelId, ModelSpec> = {
  'claude-opus-5-5': { label: 'Opus 5.5 · 품질 우선', apiModel: 'claude-opus-5-5', effort: 'low', serverFallback: true, thinkingOff: false },
  'claude-haiku-5-5': {
    label: 'Haiku 5.5 · 빠르고 저렴',
    apiModel: 'claude-haiku-5-5',
    effort: 'low',
    serverFallback: false,
    thinkingOff: true,
  },
};

export const PROOFREAD_MODEL: ModelId = 'claude-haiku-5-5';

export const STORAGE_KEYS = {
  apiKey: 'apiKey',
  prefs: 'prefs',
  styleSamples: 'styleSamples',
  handoff: 'handoff',
  history: 'history',
  draft: 'draft',
  overlayPosition: 'overlayPosition',
} as const;

export const overlayTokenKey = (tabId: number) => `overlayToken:${tabId}`;

export type RuntimeMessage =
  | { type: 'overlay-surface'; token: string }
  | { type: 'overlay-init' }
  | { type: 'overlay-offset'; offset: Offset };

export interface OverlayInit {
  token: string;
  offset: Offset;
}

export interface TabMessage {
  type: 'overlay-command';
  command: OverlayCommand;
}

export interface Draft {
  draft: string;
  context: string;
  writer: string;
}

export const STYLE_SAMPLES_MAX = 2000;
export const HISTORY_MAX = 10;

export const DEFAULT_PREFS: Prefs = { channel: 'slack', tone: 'neutral', concise: true, model: 'claude-opus-5-5' };
