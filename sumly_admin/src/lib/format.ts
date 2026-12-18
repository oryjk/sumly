const BEIJING_DATETIME_FORMATTER = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const BEIJING_DATE_FORMATTER = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function formatBeijingTime(isoString: string | null | undefined): string {
  if (!isoString) {
    return '—';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return BEIJING_DATETIME_FORMATTER.format(date).replace(/\//g, '-');
}

export function formatDate(isoString: string | null | undefined): string {
  if (!isoString) {
    return '—';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return BEIJING_DATE_FORMATTER.format(date).replace(/\//g, '-');
}

export function formatRelativeTime(isoString: string | null | undefined): string {
  if (!isoString) {
    return '';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 10) {
    return '刚刚';
  }
  if (diffSeconds < 60) {
    return `${diffSeconds} 秒前`;
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} 分钟前`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} 小时前`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays} 天前`;
  }
  return `${Math.floor(diffDays / 30)} 个月前`;
}

export function remainingDays(isoString: string | null | undefined, now: number = Date.now()): number | null {
  if (!isoString) {
    return null;
  }
  const expiresAt = new Date(isoString).getTime();
  if (Number.isNaN(expiresAt)) {
    return null;
  }
  return Math.max(0, Math.ceil((expiresAt - now) / MS_PER_DAY));
}

export function getUtf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}
