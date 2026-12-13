/**
 * Shared guard for the dev-port scripts. Only Node, npm, and Vite listeners
 * are eligible, so a browser or another program on the same port is left alone.
 */

export function isAppDevCommand(command) {
  const text = String(command || '');
  return /(^|[\\/\s])(node|npm|vite)(\.exe|\.cmd)?(\s|$)/i.test(text);
}

export function selectDevPids(processes) {
  return processes
    .filter((processInfo) => isAppDevCommand(processInfo.command))
    .map((processInfo) => String(processInfo.pid));
}
