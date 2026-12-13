import { describe, expect, it } from 'vitest';
import { isAppDevCommand, selectDevPids } from '../scripts/devPortGuard.mjs';

describe('dev port guard', () => {
  it('matches node, npm, and vite, and skips other programs', () => {
    expect(isAppDevCommand('/usr/bin/node node_modules/vite/bin/vite.js')).toBe(true);
    expect(isAppDevCommand('npm run dev')).toBe(true);
    expect(isAppDevCommand('C:\\Program Files\\nodejs\\node.exe server.js')).toBe(true);
    expect(isAppDevCommand('/usr/bin/google-chrome --app=http://127.0.0.1:3000')).toBe(false);
    expect(isAppDevCommand('python3 -m http.server 3000')).toBe(false);
  });

  it('returns only the pids whose command is this app', () => {
    expect(selectDevPids([
      { pid: 11, command: 'node vite' },
      { pid: 22, command: 'chrome' },
    ])).toEqual(['11']);
  });
});
