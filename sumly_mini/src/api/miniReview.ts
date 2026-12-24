/**
 * 小程序审核状态接口封装。
 *
 * 审核状态登记库由 sumly_go 提供（GET /api/v1/app/mini-review/review-status），
 * 版本号由发版时 scripts/sync-manifest-version.mjs 通过 /mini-review/allocate 登记。
 */
import { MINI_PROGRAM_VERSION } from "@/config/generatedMiniProgramVersion";
import type { MiniReviewCanControl, MiniReviewStatus } from "@/types/miniReview";
import { requestApi } from "@/utils/request";

export const MINI_REVIEW_PROJECT_CODE = "sumly_mini";

export function buildMiniReviewStatusUrl(
  projectCode: string = MINI_REVIEW_PROJECT_CODE,
  version: string = MINI_PROGRAM_VERSION,
): string {
  return `/mini-review/review-status?project_code=${encodeURIComponent(projectCode)}&version=${encodeURIComponent(version)}`;
}

/**
 * 查询指定版本的审核状态（公开接口；已登录时附带 token，匿名亦可正常查询）。
 */
export function getMiniReviewStatus(
  projectCode: string = MINI_REVIEW_PROJECT_CODE,
  version: string = MINI_PROGRAM_VERSION,
  token?: string,
): Promise<MiniReviewStatus> {
  return requestApi<MiniReviewStatus>({
    url: buildMiniReviewStatusUrl(projectCode, version),
    auth: true,
    token,
  });
}

/**
 * 判断当前登录用户是否在白名单（MINI_REVIEW_CONTROL_USER_IDS）中，具备切换审核状态权限。
 */
export function canControlMiniReview(token?: string): Promise<MiniReviewCanControl> {
  return requestApi<MiniReviewCanControl>({
    url: "/mini-review/can-control",
    auth: true,
    token,
  });
}

/**
 * 白名单用户切换指定版本的审核状态。
 */
export function putMiniReviewReviewStatus(
  projectCode: string,
  version: string,
  isReviewing: boolean,
  token?: string,
): Promise<MiniReviewStatus> {
  return requestApi<MiniReviewStatus>({
    url: "/mini-review/review-status",
    method: "PUT",
    data: { project_code: projectCode, version, is_reviewing: isReviewing },
    auth: true,
    token,
  });
}
