/**
 * 资产形态差异化表单配置（对齐 iOS 1.0.11 HoldingAssetFormProfile.swift）。
 *
 * 按 金条 / 金豆 / 金饰 / 积存金 / 其他 提供提示文案、建议品牌/渠道、纯度快捷选项，
 * 并决定是否弱化工费（如积存金通常 0 工费）。
 */

export interface AssetFormProfile {
  assetType: string;
  headlineHint: string;
  gramsPlaceholder: string;
  gramsTip: string;
  softenLabor: boolean;
  laborTitle: string;
  brandLabel: string;
  brandPlaceholder: string;
  suggestedBrands: readonly string[];
  channelLabel: string;
  channelPlaceholder: string;
  suggestedChannels: readonly string[];
  purityPresets: readonly string[];
  recoveryHint: string;
  notePlaceholder: string;
}

const PROFILES: Record<string, AssetFormProfile> = {
  金条: {
    assetType: "金条",
    headlineHint: "银行投资金条或品牌金条，通常按每克加价并按每克回购扣减。",
    gramsPlaceholder: "如 10 / 20 / 50",
    gramsTip: "常见规格 10g、20g、50g、100g",
    softenLabor: false,
    laborTitle: "加工 / 溢价费",
    brandLabel: "发行银行 / 品牌",
    brandPlaceholder: "如 工商银行 / 建设银行 / 中钞",
    suggestedBrands: ["工商银行", "建设银行", "中钞", "中国黄金"],
    channelLabel: "购买渠道",
    channelPlaceholder: "如 银行网点 / 手机银行 / 京东自营",
    suggestedChannels: ["银行网点", "手机银行", "京东自营", "线下金店"],
    purityPresets: ["99.99", "99.9"],
    recoveryHint: "可按发行银行或金店实际每克回购价差填写，留空暂不计入。",
    notePlaceholder: "记录金条编号、证书或存放位置（选填）",
  },
  金豆: {
    assetType: "金豆",
    headlineHint: "金豆常按颗/克攒买（如 1g/颗），攒金盒会按克重自动折算陈列颗数。",
    gramsPlaceholder: "如 1 / 2 / 3（1g≈1颗）",
    gramsTip: "按克填写即可，例如 3 颗 1g 金豆填 3",
    softenLabor: false,
    laborTitle: "工费",
    brandLabel: "品牌 / 金店",
    brandPlaceholder: "如 水贝 / 菜百 / 周大福",
    suggestedBrands: ["水贝", "菜百", "周大福", "周生生"],
    channelLabel: "购买渠道",
    channelPlaceholder: "如 水贝 / 线下金店 / 天猫旗舰店",
    suggestedChannels: ["水贝", "线下金店", "京东自营", "天猫旗舰店"],
    purityPresets: ["99.99", "99.9"],
    recoveryHint: "金豆回购通常以每克扣减为主，比例折价与固定费按需填写。",
    notePlaceholder: "记录攒豆瓶编号或克重规格（选填）",
  },
  金饰: {
    assetType: "金饰",
    headlineHint: "金饰通常含工艺工费（按克或一口价），回收折价请按实际渠道填写。",
    gramsPlaceholder: "如 5.68",
    gramsTip: "按吊牌实称克重填写，18K 金请将纯度改为 75%",
    softenLabor: false,
    laborTitle: "工艺工费",
    brandLabel: "金饰品牌",
    brandPlaceholder: "如 周大福 / 老凤祥 / 周生生 / 水贝",
    suggestedBrands: ["周大福", "老凤祥", "周生生", "水贝"],
    channelLabel: "购买渠道",
    channelPlaceholder: "如 专柜门店 / 水贝 / 官方旗舰店",
    suggestedChannels: ["专柜门店", "水贝", "天猫旗舰店", "京东自营"],
    purityPresets: ["99.99", "99.9", "91.6", "75"],
    recoveryHint: "金饰回收常涉及每克扣减、比例折价或检测费，留空暂不计入。",
    notePlaceholder: "记录款式、一口价凭证或佩戴场景（选填）",
  },
  积存金: {
    assetType: "积存金",
    headlineHint: "银行/平台积存金通常 0 工费、99.99% 纯度，重点关注平台与赎回费率。",
    gramsPlaceholder: "如 1 / 5 / 10",
    gramsTip: "按平台确认成交克重填写，默认免工费",
    softenLabor: true,
    laborTitle: "工费（积存金通常为 0）",
    brandLabel: "品牌 / 名称",
    brandPlaceholder: "选填（积存金可只填银行/平台）",
    suggestedBrands: [],
    channelLabel: "银行 / 平台",
    channelPlaceholder: "如 工商银行 / 招商银行 / 支付宝",
    suggestedChannels: ["工商银行", "招商银行", "支付宝", "建设银行"],
    purityPresets: ["99.99", "99.9"],
    recoveryHint: "若银行/平台卖出收取手续费（如 0.5%），可填在折价率中估算实际到手。",
    notePlaceholder: "记录积存计划或免手续费期限（选填）",
  },
};

const DEFAULT_PROFILE: AssetFormProfile = {
  assetType: "其他",
  headlineHint: "适用于纪念金币、金章或其他形态黄金，按实际克重与费用录入即可。",
  gramsPlaceholder: "0.00",
  gramsTip: "按实际含金克重填写",
  softenLabor: false,
  laborTitle: "工费",
  brandLabel: "品牌 / 名称",
  brandPlaceholder: "选填",
  suggestedBrands: [],
  channelLabel: "购买渠道",
  channelPlaceholder: "选填",
  suggestedChannels: [],
  purityPresets: ["99.99", "99.9", "91.6", "75"],
  recoveryHint: "预计回收单价 = max(0, 参考价 − 每克扣减) × (1 − 折价率)，固定费用一次性扣除。",
  notePlaceholder: "备注（选填）",
};

/** 返回对应资产类型的表单差异化配置。未知历史类型安全回退到通用配置。 */
export function assetFormProfile(assetType: string): AssetFormProfile {
  return PROFILES[assetType.trim()] ?? DEFAULT_PROFILE;
}
