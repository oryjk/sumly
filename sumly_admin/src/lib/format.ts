// 小时用 hourCycle 明确指定成 00–23，各浏览器一致：hour12: false 的小时制由浏览器按地区偏好决定，
// 有的实现把午夜写成 24 点。日期部分按 zh-CN 的习惯用 / 分隔，输出前统一换成 -。
const BEIJING_DATETIME_FORMATTER = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const BEIJING_DATE_FORMATTER = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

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

export function formatRelativeTime(
  isoString: string | null | undefined,
  now: number = Date.now(),
): string {
  if (!isoString) {
    return '—';
  }
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) {
    return isoString;
  }
  const diff = now - ts;
  if (diff < 0) {
    return formatDate(isoString);
  }
  if (diff < MS_PER_MINUTE) {
    return '刚刚';
  }
  if (diff < MS_PER_HOUR) {
    return `${Math.floor(diff / MS_PER_MINUTE)} 分钟前`;
  }
  if (diff < MS_PER_DAY) {
    return `${Math.floor(diff / MS_PER_HOUR)} 小时前`;
  }
  const days = Math.floor(diff / MS_PER_DAY);
  if (days <= 30) {
    return `${days} 天前`;
  }
  return formatDate(isoString);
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
