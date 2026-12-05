import type { ProviderConfig } from '../src/types.ts';

export interface ProviderDescriptor {
  id: string;
  layer: 'STT' | 'LLM' | 'TTS' | 'Tool Bus';
  name: string;
  latencyProfile: string;
  costProfile: string;
  notes: string;
}

export const AVAILABLE_PROVIDERS: ProviderDescriptor[] = [
  {
    id: 'gemini-3.5-transcribe',
    layer: 'STT',
    name: 'Gemini 3.5 Transcribe (Multilingual)',
    latencyProfile: '~150–320 ms',
    costProfile: '$0.0043 / min eq.',
    notes: 'High-accuracy English + Hinglish transcription for noisy audio clips.',
  },
  {
    id: 'browser-webspeech',
    layer: 'STT',
    name: 'Browser Streaming Web Speech STT',
    latencyProfile: '~80–160 ms (live captions)',
    costProfile: '$0.00 / min',
    notes: 'Zero-cost incremental browser speech recognition where supported.',
  },
  {
    id: 'routed-lite-hydrogen',
    layer: 'LLM',
    name: 'Adaptive Router (Flash-Lite + Gemini 4 Hydrogen)',
    latencyProfile: '~180–360 ms',
    costProfile: '50% cheaper on routine FAQs',
    notes: 'Routes simple queries to gemini-3.1-flash-lite and workflows to gemini-4-hydrogen (ThinkingLevel.LOW).',
  },
  {
    id: 'hydrogen-only',
    layer: 'LLM',
    name: 'Gemini 4 Hydrogen Only',
    latencyProfile: '~300–480 ms',
    costProfile: '$0.15 / 1M in · $0.60 / 1M out',
    notes: 'Single uniform model for every turn (baseline for A/B routing comparison).',
  },
  {
    id: 'gemini-3.8-flash-lite-tts-stream',
    layer: 'TTS',
    name: 'Gemini 3.8 Flash-Lite TTS (Streaming PCM 24kHz)',
    latencyProfile: '~160–260 ms time-to-first-audio',
    costProfile: '$15 / 1M chars ($0 cached)',
    notes: 'Streams headerless 24kHz L16 PCM over SSE for progressive Web Audio playback & instant barge-in.',
  },
  {
    id: 'gemini-3.8-flash-lite-tts-unary',
    layer: 'TTS',
    name: 'Gemini 3.8 Flash-Lite TTS (Unary WAV)',
    latencyProfile: '~340–550 ms',
    costProfile: '$15 / 1M chars ($0 cached)',
    notes: 'Returns complete WAV buffer per turn with fixed-phrase cache.',
  },
  {
    id: 'browser-local-tts',
    layer: 'TTS',
    name: 'Browser SpeechSynthesis (Local Zero-Cost)',
    latencyProfile: '< 50 ms',
    costProfile: '$0.00 / char',
    notes: 'Local browser TTS engine for ultra-low-cost A/B testing or offline demos.',
  },
  {
    id: 'mcp-jsonrpc-2.0',
    layer: 'Tool Bus',
    name: 'Clinic MCP Server (JSON-RPC 2.0)',
    latencyProfile: '2–15 ms',
    costProfile: 'Deterministic local/REST',
    notes: 'Standard Model Context Protocol interface connecting KB, Calendar, CRM, and Messaging APIs.',
  },
];

export class ProviderRegistry {
  private config: ProviderConfig = {
    sttProvider: 'gemini-3.5-transcribe',
    llmRoutingMode: 'routed-lite-hydrogen',
    ttsProvider: 'gemini-3.8-flash-lite-tts-stream',
    contextCompressionEnabled: true,
    fixedPhraseCacheEnabled: true,
    toolProtocol: 'mcp-jsonrpc-2.0',
  };

  getConfig(): ProviderConfig {
    return { ...this.config };
  }

  updateConfig(patch: Partial<ProviderConfig>): ProviderConfig {
    const validStt = new Set(['gemini-3.5-transcribe', 'browser-webspeech']);
    const validLlm = new Set(['routed-lite-hydrogen', 'hydrogen-only']);
    const validTts = new Set([
      'gemini-3.8-flash-lite-tts-stream',
      'gemini-3.8-flash-lite-tts-unary',
      'browser-local-tts',
    ]);

    if (patch.sttProvider && validStt.has(patch.sttProvider)) {
      this.config.sttProvider = patch.sttProvider;
    }
    if (patch.llmRoutingMode && validLlm.has(patch.llmRoutingMode)) {
      this.config.llmRoutingMode = patch.llmRoutingMode;
    }
    if (patch.ttsProvider && validTts.has(patch.ttsProvider)) {
      this.config.ttsProvider = patch.ttsProvider;
    }
    if (typeof patch.contextCompressionEnabled === 'boolean') {
      this.config.contextCompressionEnabled = patch.contextCompressionEnabled;
    }
    if (typeof patch.fixedPhraseCacheEnabled === 'boolean') {
      this.config.fixedPhraseCacheEnabled = patch.fixedPhraseCacheEnabled;
    }
    return this.getConfig();
  }
}
