import { describe, expect, it } from 'vitest';
import { hostRunsOllama } from '../services/ollamaService';
import { publicAsset } from '../utils/publicAsset';

describe('hosted preview', () => {
  it('builds a public file URL from the Vite base', () => {
    const url = publicAsset('/samples/harbor-letter.txt');
    expect(url.endsWith('samples/harbor-letter.txt')).toBe(true);
    expect(url.includes('//samples')).toBe(false);
  });

  it('treats only a loopback host as a machine that can run Ollama', () => {
    expect(hostRunsOllama('127.0.0.1')).toBe(true);
    expect(hostRunsOllama('localhost')).toBe(true);
    expect(hostRunsOllama('catersi1.github.io')).toBe(false);
    expect(hostRunsOllama('')).toBe(false);
  });
});
