import { useState } from "react";

import { cn } from "@/lib/utils";

type UserAvatarProps = {
  /** 只用到昵称与头像地址，列表项与用户详情都可以直接传入。 */
  user: { nickname: string; avatar_url: string | null };
  /** 尺寸类名，例如详情页的 `user-avatar-lg`；不传就是列表里的大小。 */
  className?: string;
};

/**
 * 用户头像：有地址且加载成功时显示图片，否则显示昵称首字符。
 * 加载失败（外链不可达或已下线）时记住失败的地址并退回首字符，不留破图；
 * 地址变了会重新尝试，调用方不需要为它加 key。
 */
export function UserAvatar({ user, className }: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initial = Array.from(user.nickname.trim())[0] ?? "";
  const { avatar_url: avatarUrl } = user;

  if (avatarUrl && avatarUrl !== failedUrl) {
    return (
      <img
        className={cn("users-avatar", className)}
        src={avatarUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(avatarUrl)}
      />
    );
  }

  return (
    <span className={cn("users-avatar", "users-avatar-fallback", className)} aria-hidden="true">
      {initial}
    </span>
  );
}
