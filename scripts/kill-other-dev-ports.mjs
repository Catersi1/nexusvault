#!/usr/bin/env node
/**
 * Kill Node, npm, or Vite listeners on the other dev ports so one instance
 * can use port 3000. Leaves 3000, LM Studio (1234), and unrelated programs.
 * Ports: 5173 (Vite default), 4173 (preview), 3001.
 */
import { killAppDevListeners } from './killDevPort.mjs';

for (const port of [5173, 4173, 3001]) {
  killAppDevListeners(port);
}
process.exit(0);
