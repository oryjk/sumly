/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_MP_WEIXIN_API_BASE_URL?: string;
  readonly VITE_MP_WEIXIN_BACKUP_API_BASE_URL?: string;
  readonly VITE_MP_WEIXIN_SECOND_BACKUP_API_BASE_URL?: string;
  readonly VITE_UI_PREVIEW?: string;
  readonly VITE_USE_MOCK?: string;
  readonly VITE_PUBLIC_BASE?: string;
  readonly VITE_FORCE_MINI_REVIEW_MODE?: string;
  readonly VITE_MINI_REVIEW_BYPASS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
