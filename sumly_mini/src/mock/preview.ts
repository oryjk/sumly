import { isPreview } from "@/config/preview";
import { useHoldingStorage, workspaceKey } from "@/utils/holdingStorage";
import type { HoldingRecord } from "@/types/holdings";

/** 仅用于独立 H5 预览构建。首次打开填充演示账本，后续保留审查者的增删改。 */
export function preparePreviewLedger() {
  if (!isPreview) return;
  if (uni.getStorageSync(workspaceKey("guest"))) return;
  const today = Date.now();
  const day = 86400000;
  const bookName = "默认账本";
  function entry(id: number, daysAgo: number, assetType: string, brand: string, grams: number,
    unitPriceCNY: number, note: string, disposition: HoldingRecord["disposition"] = "holding"): HoldingRecord {
    const timestamp = today - daysAgo * day;
    return {
      id: "048eb132-904d-4f96-8d3d-" + String(id).padStart(12, "0"),
      timestamp, createdAt: timestamp, brand, assetType, grams, unitPriceCNY, note, bookName, disposition,
      disposedAt: disposition === "holding" ? null : today - (id === 5 ? 4 : 8) * day,
      disposalAmount: disposition === "sold" ? 1850 : 0, purchaseID: null, extraFee: 0,
      purchaseChannel: "线下门店", counterparty: "", purity: 1, laborFee: 0, purchaseTotalOverride: null,
      recoveryDeduction: 0, recoveryDiscount: 0, recoveryFixedFee: 0, alerts: [],
    };
  }
  const records = [
    entry(1, 93, "金条", "中国黄金", 20, 823, "第一根金条"),
    entry(2, 18, "积存金", "工商银行", 8.5, 923, "每月积存"),
    entry(3, 11, "金饰", "周大福", 6.8, 995, "纪念日手链"),
    entry(4, 1, "金豆", "老凤祥", 1, 956, "每月一克"),
    entry(5, 35, "金条", "中国黄金", 2, 810, "回收", "sold"),
    entry(6, 26, "金豆", "老凤祥", 1, 890, "生日礼物", "gift"),
  ];
  useHoldingStorage().save({ key: "guest", schemaVersion: 1, sync: null,
    document: { schemaVersion: 1, books: [bookName], records } });
}
