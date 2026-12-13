import { describe, expect, it } from 'vitest';
import { textItemsToLines } from './textLines';
import { GeminiService } from '../services/geminiService';
import { dispatchByProvider } from './dispatchLlm';

const SAMPLE = [
  'Author: Elena Vargas',
  'Publisher: Harbor Foundation',
  'Dr. Elena Vargas and Mr. John Smith reviewed the forensic ledger on March 12, 2024.',
].join('\n');

describe('textItemsToLines', () => {
  it('keeps a new pdf.js row on its own line', () => {
    const text = textItemsToLines([
      { str: 'Author: Elena Vargas', transform: [1, 0, 0, 1, 72, 740] },
      { str: 'Publisher: Harbor Foundation', transform: [1, 0, 0, 1, 72, 718] },
      { str: 'Dr. Elena Vargas', transform: [1, 0, 0, 1, 72, 696], hasEOL: true },
    ]);
    expect(text.split('\n')).toEqual([
      'Author: Elena Vargas',
      'Publisher: Harbor Foundation',
      'Dr. Elena Vargas',
    ]);
  });
});

describe('local author and entity extraction', () => {
  it('stops author and publisher at the line break', () => {
    const { author, publisher } = GeminiService.extractAuthorAndPublisher(SAMPLE);
    expect(author).toBe('Elena Vargas');
    expect(publisher).toBe('Harbor Foundation');
  });

  it('does not glue the next line onto a name or treat Dr. as a street', () => {
    const analysis = GeminiService.performLocalNer('sample.pdf', SAMPLE);
    const names = analysis.entities.map((entity) => entity.name);
    expect(names).toContain('Elena Vargas');
    expect(names).toContain('John Smith');
    expect(names).toContain('Harbor Foundation');
    const comma = GeminiService.extractPeopleAndOrgs('Vargas, Elena signed the minutes. Harbor Foundation, Inc published the report.');
    expect(comma.map((entity) => entity.name)).toContain('Vargas, Elena');
    expect(comma.map((entity) => entity.name)).not.toContain('Foundation, Inc');
    expect(names).not.toContain('Harbor Foundation Dr');
    expect(analysis.locations.map((location) => location.name)).not.toContain('Harbor Foundation');
  });
});

describe('dispatchByProvider', () => {
  const handlers = {
    ollama: async () => 'ollama',
    lmstudio: async () => 'lmstudio',
    grok: async () => 'grok',
    kimi: async () => 'kimi',
    claude: async () => 'claude',
    webllm: async () => 'webllm',
    gemini: async () => 'gemini',
  };

  it('sends document-adjacent synthesis for WebLLM to the caller fallback', async () => {
    const used = await dispatchByProvider({ provider: 'webllm', minimizeApiCalls: true, ...handlers });
    expect(used).toBe('webllm');
  });

  it('keeps an explicit Gemini choice on Gemini when minimize is off', async () => {
    const used = await dispatchByProvider({ provider: 'gemini', minimizeApiCalls: false, ...handlers });
    expect(used).toBe('gemini');
  });
});
