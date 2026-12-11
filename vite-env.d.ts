/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `false` = no Hugging Face downloads; require local files under VITE_TRANSFORMERS_LOCAL_MODEL_PATH */
  readonly VITE_TRANSFORMERS_ALLOW_REMOTE?: string;
  /** Base URL for local models, e.g. `/models/` → `public/models/` */
  readonly VITE_TRANSFORMERS_LOCAL_MODEL_PATH?: string;
  /** Optional pipeline `model_file_name` (e.g. `onnx/model_quantized.onnx`) */
  readonly VITE_TRANSFORMERS_MODEL_FILE_NAME?: string;
  /** Absolute path to local Xenova model files; dev/preview serves it at `/models/`. Default: ~/Downloads/xenova */
  readonly VITE_XENOVA_FILES_DIR?: string;
  /** `true` shows in-browser WebLLM as a Run AI provider. */
  readonly VITE_ENABLE_WEBLLM?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface AIStudio {
  hasSelectedApiKey: () => Promise<boolean>;
  openSelectKey: () => Promise<void>;
}

interface Window {
  aistudio?: AIStudio;
  pdfjsLib: any;
  webkitAudioContext: typeof AudioContext;
}

declare module '*.md?raw' {
  const content: string;
  export default content;
}
