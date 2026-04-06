/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_TENANT_ID?: string;
  readonly VITE_ENABLE_LOGGING?: string;
  readonly VITE_CLAIM_LINK_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
