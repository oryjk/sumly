/**
 * 用户意见反馈类型定义（对齐 /api/v1/app/feedback/*）。
 */

export type FeedbackCategory = "suggestion" | "bug" | "data" | "other";
export type FeedbackStatus = "new" | "in_progress" | "resolved" | "archived";

export interface FeedbackAttachment {
  object_key: string;
  url: string;
}

export interface FeedbackUploadedAttachment extends FeedbackAttachment {
  content_type?: string;
  size_bytes?: number;
}

export interface FeedbackItem {
  id: number;
  category: FeedbackCategory;
  content: string;
  contact: string;
  attachments: FeedbackAttachment[];
  status: FeedbackStatus;
  admin_reply: string;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeedbackSubmitPayload {
  device_hash: string;
  category: FeedbackCategory;
  content: string;
  contact?: string;
  attachments?: FeedbackAttachment[];
  app_version?: string;
  build_number?: string;
  ios_version?: string;
  device_model?: string;
  market_mode?: string;
  cloud_sync_enabled?: boolean;
}

export interface FeedbackListResponse {
  items: FeedbackItem[];
}
