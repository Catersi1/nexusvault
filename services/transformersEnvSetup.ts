/**
 * Shared @xenova/transformers configuration for browser (Vite) builds.
 *
 * **Settings UI** can override `.env` via localStorage (see Settings → Offline Xenova models).
 *
 * Env vars (optional `.env`) used when localStorage keys are unset:
 * - `VITE_TRANSFORMERS_ALLOW_REMOTE=false` — no Hugging Face downloads.
 * - `VITE_TRANSFORMERS_LOCAL_MODEL_PATH=/models/` — base URL for local model trees.
 * - `VITE_TRANSFORMERS_MODEL_FILE_NAME=onnx/model_quantized.onnx` — optional pipeline `model_file_name`.
 */

export type XenovaModule = typeof import('@xenova/transformers');

/** localStorage: `'true' | 'false'` — if unset, use VITE_TRANSFORMERS_ALLOW_REMOTE */
export const LS_XENOVA_ALLOW_REMOTE = 'nexus_xenova_allow_remote';
/** localStorage: URL path e.g. `/models/` */
export const LS_XENOVA_LOCAL_MODEL_PATH = 'nexus_xenova_local_model_path';
/** localStorage: optional relative ONNX path */
export const LS_XENOVA_MODEL_FILE_NAME = 'nexus_xenova_model_file_name';

function readLs(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Allow fetching models from Hugging Face Hub (browser). */
export function getEffectiveAllowRemoteModels(): boolean {
  const ls = readLs(LS_XENOVA_ALLOW_REMOTE);
  if (ls === 'true') return true;
  if (ls === 'false') return false;
  return import.meta.env.VITE_TRANSFORMERS_ALLOW_REMOTE !== 'false';
}

/** Base URL path where ONNX/tokenizer files are served (e.g. dev: ~/Downloads/xenova → `/models/`). */
export function getEffectiveLocalModelPath(): string {
  const fromLs = readLs(LS_XENOVA_LOCAL_MODEL_PATH)?.trim();
  if (fromLs) return fromLs.endsWith('/') ? fromLs : `${fromLs}/`;
  const fromEnv = (import.meta.env.VITE_TRANSFORMERS_LOCAL_MODEL_PATH as string | undefined)?.trim();
  if (fromEnv) return fromEnv.endsWith('/') ? fromEnv : `${fromEnv}/`;
  return '/models/';
}

export function getEffectiveModelFileName(): string | null {
  const fromLs = readLs(LS_XENOVA_MODEL_FILE_NAME)?.trim();
  if (fromLs) return fromLs;
  const fromEnv = (import.meta.env.VITE_TRANSFORMERS_MODEL_FILE_NAME as string | undefined)?.trim();
  return fromEnv || null;
}

/** Apply env on every call so Settings changes apply after pipeline reset. */
export function configureTransformersEnv(xenova: XenovaModule): void {
  const { env } = xenova;
  env.allowRemoteModels = getEffectiveAllowRemoteModels();
  env.allowLocalModels = true;
  env.localModelPath = getEffectiveLocalModelPath();
}

/** Options passed to every `pipeline(..., opts)`. */
export function getTransformersPipelineOptions(): {
  revision: string;
  quantized: boolean;
  local_files_only: boolean;
  model_file_name: string | null;
} {
  const allowRemote = getEffectiveAllowRemoteModels();
  return {
    revision: 'main',
    quantized: true,
    local_files_only: !allowRemote,
    model_file_name: getEffectiveModelFileName(),
  };
}

/** Clear UI overrides; next load uses `.env` defaults only. */
export function clearXenovaLocalStorageOverrides(): void {
  try {
    localStorage.removeItem(LS_XENOVA_ALLOW_REMOTE);
    localStorage.removeItem(LS_XENOVA_LOCAL_MODEL_PATH);
    localStorage.removeItem(LS_XENOVA_MODEL_FILE_NAME);
  } catch {
    /* ignore */
  }
}
