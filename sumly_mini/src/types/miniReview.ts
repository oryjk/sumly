/**
 * 小程序审核状态契约，与 sumly_go /api/v1/app/mini-review/* 接口保持一致。
 */
export interface MiniReviewStatus {
  project_code: string;
  version: string;
  version_code?: number;
  is_reviewing: boolean;
  status_text: string;
}

export interface MiniReviewCanControl {
  allowed: boolean;
}
