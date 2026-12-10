import { BRIEF_LIMITS } from '../config/aiConfig';
import type { ProviderClient, ProviderRequest } from './briefService';

export class ProviderHttpError extends Error {
  status: number;
  constructor(status: number, message?: string) {
    super(message ?? `HTTP ${status}`);
    this.name = 'ProviderHttpError';
    this.status = status;
  }
}

function buildPrompt(request: ProviderRequest): string {
  return [
    'You are a financial market brief writer for DotWay.',
    'Use ONLY the macro snapshot JSON provided. Do not invent numbers, dates, or events.',
    'Return a single JSON object with keys "en" and "ko".',
    'Each locale must have string fields: headline, marketMove, verdictImpact, watchToday.',
    `Length limits: en.headline <= ${BRIEF_LIMITS.enHeadlineMax} chars, ko.headline <= ${BRIEF_LIMITS.koHeadlineMax} chars, other fields one line each.`,
    'Do not change any allocation numbers; only describe the market context.',
    'Snapshot:',
    request.promptInput,
  ].join('\n');
}

function parseJsonText(text: string): unknown {
  const trimmed = text.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) throw new Error('provider response contained no JSON object');
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

export interface GeminiClientOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
}

export function createGeminiClient(options: GeminiClientOptions): ProviderClient {
  const fetchFn = options.fetchFn ?? fetch;
  return async (request: ProviderRequest) => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:generateContent?key=${encodeURIComponent(options.apiKey)}`;
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(request) }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new ProviderHttpError(res.status, `Gemini HTTP ${res.status}`);
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return parseJsonText(text);
  };
}

export interface OpenAIClientOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
}

export function createOpenAIClient(options: OpenAIClientOptions): ProviderClient {
  const fetchFn = options.fetchFn ?? fetch;
  return async (request: ProviderRequest) => {
    const res = await fetchFn('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        model: request.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Return only JSON matching the requested brief schema.' },
          { role: 'user', content: buildPrompt(request) },
        ],
      }),
    });
    if (!res.ok) throw new ProviderHttpError(res.status, `OpenAI HTTP ${res.status}`);
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content ?? '';
    return parseJsonText(text);
  };
}
