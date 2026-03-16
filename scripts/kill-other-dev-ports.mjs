#!/usr/bin/env node
/**
 * Kill dev servers on other ports so only the main instance (port 3000) is used.
 * Avoids multiple tabs/servers competing for LM Studio or causing confusion.
 * Ports killed: 5173 (Vite default), 4173 (preview), 3001. Leaves 3000 and 1234 (LM Studio) alone.
 */
import { execSync } from 'child_process';
import { platform } from 'os';

const otherPorts = [5173, 4173, 3001];

function killPort(port) {
  try {
    if (platform() === 'win32') {
      const out = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
      const lines = out.trim().split(/\r?\n/).filter((l) => l.includes('LISTENING'));
      const pids = new Set();
      for (const line of lines) {
        const m = line.trim().split(/\s+/).pop();
        if (m && /^\d+$/.test(m)) pids.add(m);
      }
      for (const pid of pids) {
        try {
          execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' });
        } catch (_) {}
      }
    } else {
      execSync(`lsof -ti :${port} | xargs kill -9 2>/dev/null || true`, { stdio: 'inherit' });
    }
  } catch (_) {
    // No process on this port
  }
}

for (const port of otherPorts) {
  killPort(port);
}
process.exit(0);
