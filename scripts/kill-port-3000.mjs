#!/usr/bin/env node
/**
 * Kill a Node, npm, or Vite process listening on port 3000 so the dev server
 * can bind. Other programs on that port are left running.
 */
import { killAppDevListeners } from './killDevPort.mjs';

killAppDevListeners(3000);
process.exit(0);
