/** 仅独立的模拟数据预览构建使用隔离存储，同域正式版仍读取既有键。 */
export const isPreview = import.meta.env.VITE_UI_PREVIEW === "true" && import.meta.env.VITE_USE_MOCK === "true";

export function storageKeyForBuild(key: string): string {
  return isPreview ? "preview:" + key : key;
}
