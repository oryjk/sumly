// iOS GoldAssetGlyph，按 56pt @3x 渲染。显式导入以兼容 H5 子路径和小程序打包。
import bar from "@/assets/gold/bar.png";
import bean from "@/assets/gold/bean.png";
import jewelry from "@/assets/gold/jewelry.png";
import accumulation from "@/assets/gold/accumulation.png";
import other from "@/assets/gold/other.png";
import type { VaultAssetKind } from "@/utils/holdings/vault";

export const assetImages: Record<VaultAssetKind, string> = { bar, bean, jewelry, accumulation, other };
