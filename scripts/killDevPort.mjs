#!/usr/bin/env node
/**
 * Free a dev port only when the listener is Node, npm, or Vite.
 */
import { execFileSync } from 'child_process';
import { platform } from 'os';
import { selectDevPids } from './devPortGuard.mjs';

function commandForPid(pid) {
  try {
    if (platform() === 'win32') {
      return execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    }
    return execFileSync('ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' });
  } catch {
    return '';
  }
}

function pidsOnPort(port) {
  try {
    if (platform() === 'win32') {
      const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8' });
      const pids = new Set();
      for (const line of out.split(/\r?\n/)) {
        if (!line.includes('LISTENING') || !line.includes(`:${port}`)) continue;
        const pid = line.trim().split(/\s+/).pop();
        if (pid && /^\d+$/.test(pid)) pids.add(pid);
      }
      return [...pids];
    }
    const out = execFileSync('lsof', ['-ti', `:${port}`], { encoding: 'utf8' });
    return out.trim().split(/\s+/).filter((pid) => /^\d+$/.test(pid));
  } catch {
    return [];
  }
}

export function killAppDevListeners(port) {
  const processes = pidsOnPort(port).map((pid) => ({ pid, command: commandForPid(pid) }));
  for (const pid of selectDevPids(processes)) {
    try {
      if (platform() === 'win32') execFileSync('taskkill', ['/PID', pid, '/F'], { stdio: 'ignore' });
      else execFileSync('kill', ['-9', pid], { stdio: 'ignore' });
    } catch {
      // Already gone.
    }
  }
}
