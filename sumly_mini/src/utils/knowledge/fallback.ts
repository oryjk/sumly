/**
 * 黄金课堂内置离线兜底目录（13 篇简体中文 Markdown 词条）。
 *
 * 顺序与 ID 严格对齐 sumly_go OpenAPI（`internal/knowledge/adapters/seed/data/zh-Hans.json`）
 * 与 iOS 1.0.11 `GoldKnowledgeCatalog.ArticleID`，保证首开与离线 0 白屏。
 */
import type { KnowledgeArticle } from "@/types/knowledge";

export const KNOWLEDGE_ARTICLE_IDS = {
  cftcCot: "cftc-cot",
  shanghaiPremium: "shanghai-premium",
  goldUnits: "gold-units",
  techMA: "tech-ma",
  techBOLL: "tech-boll",
  techMACD: "tech-macd",
  techRSI: "tech-rsi",
  techKDJ: "tech-kdj",
  marketRegime: "market-regime",
  realYield10Y: "real-yield-10y",
  usDebtFiscal: "us-debt-fiscal",
  goldTemperature: "gold-temperature",
  trueBreakeven: "true-breakeven",
} as const;

export const FALLBACK_KNOWLEDGE_LANG = "zh-Hans";
export const FALLBACK_KNOWLEDGE_VERSION = "2026-12-20.1";
export const FALLBACK_KNOWLEDGE_UPDATED_AT = "2026-12-20T05:00:00Z";

/** 默认免责声明，与 iOS 1.0.11 `MacroPresentation.defaultDisclaimer` 保持一致。 */
export const DEFAULT_KNOWLEDGE_DISCLAIMER =
  "数据与温度模型基于公开宏观及市场统计测算，仅反映历史分位与市场热度状态，不构成任何投资建议。";

export const BUILT_IN_KNOWLEDGE_ARTICLES: readonly KnowledgeArticle[] = [
  {
    id: KNOWLEDGE_ARTICLE_IDS.cftcCot,
    category: "positioning",
    system_image: "chart.bar.doc.horizontal",
    title: "看懂 CFTC 黄金持仓",
    subtitle: "1 手合约有多大、红蓝两条线代表谁，以及如何看历史拥挤度",
    keywords: ["CFTC", "COT", "COMEX", "Managed Money", "Swap", "期货", "持仓", "净多", "手", "分位"],
    what_title: "什么是 CFTC 持仓周报？",
    what_it_is_md:
      "美国商品期货交易委员会（**CFTC**）每周五公布纽约 COMEX 黄金期货的持仓明细，数据统计截至**当周二**。\n\n它像一份透明的「筹码体检表」，主要用来观察两件事：\n\n- **机构资金的押注方向**：投机资金整体在看多还是看空；\n- **短期情绪的拥挤度**：多头仓位是否已经过度集中。\n\n> 周报反映的是已经发生的仓位变化，适合观察情绪冷热，不宜单独用来判断短期涨跌。",
    example_title: "10 万、20 万手有多大？",
    example_badge: "1 手 = 100 盎司",
    default_example_md:
      "COMEX 黄金期货 **1 手 = 100 金衡盎司**，约合 **3.11 千克**。\n\n若图中管理基金净多显示 **+20 万手**，可以这样换算：\n\n1. **折合盎司**：20 万手 × 100 盎司 = `2,000 万盎司`；\n2. **折合吨数**：2,000 万盎司 × 31.1035 克 ≈ **622 吨**。\n\n> 相当于华尔街投机资金在期货市场上，净看多了约 622 吨黄金。",
    points_title: "两条线为什么像照镜子？",
    points: [
      {
        id: "mm",
        accent: "up",
        title: "管理基金净多（Managed Money）",
        detail_md:
          "对冲基金、CTA 等趋势资金的「**多单 − 空单**」，是市场短期情绪的主导力量。\n\n净多越高，说明追涨看多的资金越集中。",
      },
      {
        id: "swap",
        accent: "secondary",
        title: "Swap 净头寸（商业银行 / 做市商）",
        detail_md:
          "华尔街做市商与掉期交易商，是基金的对冲对手盘。\n\n当基金集中买多时，做市商需要卖出合约来承接，所以 Swap 净头寸常年为**负值**，与红线呈镜像对称。",
      },
    ],
    bands_title: "怎么看历史分位与周度变化？",
    bands_intro_md:
      "单看绝对手数，容易受总盘子大小影响。更常用的做法分两步：\n\n1. **看占比分位**：计算「管理基金净多 ÷ 总持仓」，看它在**过去 3 年**处于什么历史分位；\n2. **看周度变化**：配合「较上周变化」，判断情绪正在升温还是降温。",
    bands: [
      {
        id: "extreme",
        range: "≥ 80%",
        title: "极度拥挤",
        note_md: "多头筹码极度集中。\n\n短期一旦遇到利空，容易出现集中获利了结与剧烈波动。",
        tone: "hot",
      },
      {
        id: "elevated",
        range: "65%–80%",
        title: "多头偏拥挤",
        note_md: "做多情绪偏热，资金仓位较重，追高的性价比相对下降。",
        tone: "warm",
      },
      {
        id: "neutral",
        range: "20%–65%",
        title: "中性均衡",
        note_md: "多空仓位相对均衡，短期拥挤度未处于极端状态。",
        tone: "neutral",
      },
      {
        id: "low",
        range: "< 20%",
        title: "筹码偏轻",
        note_md: "投机多头清洗较充分、筹码偏轻，往往对应情绪低谷或抛压放缓的区间。",
        tone: "cool",
      },
    ],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.shanghaiPremium,
    category: "market",
    system_image: "arrow.left.arrow.right.circle",
    title: "沪伦价差与上海金溢价",
    subtitle: "为什么国内金价有时比伦敦金折算价贵几元甚至十几元？",
    keywords: ["Au99.99", "SGE", "XAUUSD", "Premium", "沪伦价差", "国内溢价", "国内折价", "上海金溢价"],
    what_title: "什么是沪伦价差？",
    what_it_is_md:
      "沪伦价差的计算方式是：\n\n`上海金交所 Au99.99 现货价 − 伦敦金按实时汇率换算的人民币克价`\n\n它直接反映国内实物黄金的供需，相比国际市场是偏热还是偏冷。",
    example_title: "举个身边的例子",
    example_badge: "溢价 vs 折价",
    default_example_md:
      "假设同一时刻：\n\n- **伦敦金折合**：`680 元/克`；\n- **国内 Au99.99**：`692 元/克`。\n\n两者相减，国内溢价 **+12 元/克**。\n\n> 相当于在国内买 100 克金条，要比国际基准多花 **1,200 元**。",
    points_title: "为什么会出现价差？",
    points: [
      {
        id: "supply",
        accent: "up",
        title: "国内溢价（正值）",
        detail_md:
          "通常出现在以下时候：\n\n- 婚庆、节日等**实物消费旺季**；\n- **投资买盘**集中涌入；\n- 阶段性**进口黄金配额偏紧**。\n\n它说明国内买气强于海外。",
      },
      {
        id: "discount",
        accent: "down",
        title: "国内折价（负值）",
        detail_md:
          "常见于两种情况：\n\n- 海外金价**急涨**，国内跟涨乏力；\n- 国内**获利回吐**较为集中。\n\n这时国内价格可能暂时低于国际换算价。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.goldUnits,
    category: "market",
    system_image: "scalemass.fill",
    title: "伦敦金与人民币克价怎么换算？",
    subtitle: "一分钟搞懂盎司、克、美元汇率和国内金价的关系",
    keywords: ["oz", "USD", "CNY", "31.1035", "XAUUSD", "盎司", "克", "汇率", "换算"],
    what_title: "为什么国际新闻报美元/盎司？",
    what_it_is_md:
      "国际黄金市场沿用「**金衡盎司（Troy Ounce）**」计价，`1 金衡盎司 = 31.1034768 克`。\n\n换算成国内熟悉的人民币元/克，只需两步：\n\n1. **乘以汇率**：美元/盎司 × 美元兑人民币汇率；\n2. **除以克数**：再除以 `31.1035`。",
    example_title: "带入数字算一遍",
    example_badge: "1 oz = 31.1035 g",
    default_example_md:
      "假设：\n\n- **伦敦金**：`3,000 美元/盎司`；\n- **美元兑人民币**：`7.20`。\n\n代入公式：`3000 × 7.20 ÷ 31.1035 ≈ 694.46`。\n\n> 国际金价折合人民币约 **694.46 元/克**。",
    points_title: "看盘时要记住的两点",
    points: [
      {
        id: "fx",
        accent: "gold",
        title: "汇率也会影响你手里黄金的涨跌",
        detail_md:
          "哪怕国际美元金价横盘不动：\n\n- **人民币走弱**：国内人民币计价的金价会同步上涨；\n- **人民币走强**：国内金价则会相应回落。",
      },
      {
        id: "purity",
        accent: "secondary",
        title: "纯度与实物工艺差异",
        detail_md:
          "**Au99.99** 指纯度 99.99% 的原料金价。\n\n金店首饰的标价在此基础上，还包含**品牌溢价**与**加工费**，所以通常明显高于大盘价。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.techMA,
    category: "technical",
    system_image: "waveform.path",
    title: "均线（MA 5 / 10 / 20）",
    subtitle: "用过去几天的平均成交价，看清趋势方向与支撑阻力",
    keywords: ["MA", "MA5", "MA10", "MA20", "Moving Average", "均线", "金叉", "死叉", "趋势"],
    what_title: "什么是均线（MA）？",
    what_it_is_md:
      "均线是最近 N 个交易日收盘价的**算术平均值**，相当于近 N 天入场资金的平均持仓成本。\n\n三条均线的灵敏度不同：\n\n- **MA5**：约 1 周，反应最灵敏；\n- **MA10**：约 2 周，快慢居中；\n- **MA20**：约 1 个月，走势最平滑。",
    example_title: "举个通俗例子",
    example_badge: "MA5 / MA10 / MA20",
    default_example_md:
      "假设当前三条均线分别是：\n\n- **MA5**：`705`\n- **MA10**：`698`\n- **MA20**：`688`\n\n并且金价站在三条线之上。\n\n> 说明过去一周到一个月入场的人整体都在盈利，短期处于顺势上升的节奏。",
    points_title: "看图重点",
    points: [
      {
        id: "align",
        accent: "up",
        title: "多头排列与金叉",
        detail_md:
          "短均线在长均线上方并同步向上，代表近期买盘推升稳定。\n\n**MA5 由下向上穿过 MA20** 常被称为「金叉」；反过来向下穿过则称为「死叉」。",
      },
      {
        id: "lag",
        accent: "secondary",
        title: "震荡市的局限性",
        detail_md:
          "均线天然**滞后**于最新价格。\n\n在横盘震荡行情中，均线容易频繁上下交叉，单独使用容易产生假信号。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.techBOLL,
    category: "technical",
    system_image: "lines.measurement.horizontal",
    title: "布林带（BOLL 20 / 2）",
    subtitle: "用统计学通道衡量金价波动宽窄与短期偏离程度",
    keywords: ["BOLL", "Bollinger", "UP", "MID", "LOW", "布林带", "上轨", "下轨", "波动率"],
    what_title: "什么是布林带（BOLL）？",
    what_it_is_md:
      "布林带由三条线组成：\n\n- **中轨（MID）**：20 日均线；\n- **上轨（UP）**：中轨 + 2 倍「近 20 日滚动标准差」；\n- **下轨（LOW）**：中轨 − 2 倍「近 20 日滚动标准差」。\n\n标准差每天都按最近 20 天的波动重新计算，并不是固定值。\n\n> 所以三条线并不平行，而是随涨跌的剧烈程度自动**收窄**或**撑宽**。",
    example_title: "举个直观例子",
    example_badge: "UP / MID / LOW",
    default_example_md:
      "同样以中轨 `700 元/克` 为例，对比两种行情：\n\n- **横盘收口**：近 20 天只在 699–701 元小幅波动，标准差约 **1 元** → 上下轨为 702 / 698 元，通道仅宽 **4 元**；\n- **急涨开口**：随后急涨到 750 元，标准差飙升到 **15 元** → 上下轨撑开到中轨 ±30 元，通道骤宽至 **60 元**。",
    points_title: "三条轨怎么看？",
    points: [
      {
        id: "mid",
        accent: "tertiary",
        title: "中轨（MID）：趋势分界线",
        detail_md: "价格持续运行在中轨与上轨之间，通常属于**偏强**格局。\n\n跌破中轨，则代表短期动能转弱。",
      },
      {
        id: "edge",
        accent: "secondary",
        title: "触碰上轨 ≠ 马上回调",
        detail_md:
          "强趋势行情中，金价可能**连续数日紧贴上轨**推进。\n\n布林带更适合衡量偏离程度与波动变化，而不是机械地反向操作。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.techMACD,
    category: "technical",
    system_image: "chart.bar.xaxis",
    title: "平滑异同均线（MACD）",
    subtitle: "通过快慢线与红绿柱长短，观察上涨或下跌动能是在加速还是衰减",
    keywords: ["MACD", "DIF", "DEA", "平滑异同均线", "红柱", "绿柱", "背离", "动能"],
    what_title: "什么是 MACD？",
    what_it_is_md:
      "MACD 由三部分组成：\n\n- **DIF 快线**：12 日与 26 日指数均线的差值；\n- **DEA 慢线**：DIF 的 9 日平滑线；\n- **柱状图**：两条线之间的距离，即 `2 × (DIF − DEA)`。\n\n它用来衡量趋势的**加速度**：动能是在加强，还是在衰减。",
    example_title: "举个形象例子",
    example_badge: "DIF / DEA / MACD",
    default_example_md:
      "好比开车上坡，对比两个阶段：\n\n- **加速阶段**：金价从 680 涨到 710 元，快慢线拉开，红柱从 `+2` 放大到 `+6`，像在深踩油门；\n- **动能减弱**：金价继续冲到 725 元新高，红柱却缩回 `+2`，像是松了油门。\n\n> 价格创新高、红柱却变短，提示上涨动能正在减弱。",
    points_title: "图里的元素代表什么？",
    points: [
      {
        id: "zero",
        accent: "gold",
        title: "零轴上方 vs 零轴下方",
        detail_md:
          "- **零轴上方**：DIF 与 DEA 都在零轴之上，代表中期趋势偏强；\n- **零轴下方**：两条线位于零轴之下，代表中期仍偏弱势整理。",
      },
      {
        id: "hist",
        accent: "up",
        title: "红柱放大 / 绿柱缩短",
        detail_md:
          "- **红柱**：快线在慢线上方，多头动能占优，红柱放大说明动能在增强；\n- **绿柱**：快线在慢线下方，空头动能占优，绿柱缩短说明下跌动能在减弱。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.techRSI,
    category: "technical",
    system_image: "speedometer",
    title: "相对强弱指标（RSI 14）",
    subtitle: "0 到 100 的短期冷热温度计，衡量近 14 天涨跌力度对比",
    keywords: ["RSI", "RSI14", "相对强弱", "超买", "超卖", "过热"],
    what_title: "什么是 RSI？",
    what_it_is_md:
      "RSI14 统计过去 **14 个交易日**里，「累计涨幅」占「总波动幅度」的比例。\n\n它把短期涨跌力度归一化到 **0–100** 之间，方便横向对比历史冷热状态。",
    example_title: "举个例子",
    example_badge: "0 – 100",
    default_example_md:
      "对比两种情况：\n\n- **短期急涨**：近 14 天累计涨 32 元、仅回调 8 元 → `32 ÷ (32 + 8) = 80%`，RSI ≈ **80**，说明短期拉升很急；\n- **多空均衡**：累计涨跌各 15 元 → RSI 在 **50** 附近，多空力量大致均衡。",
    points_title: null,
    points: [],
    bands_title: "常见区间怎么看？",
    bands_intro_md: "> 注意：在单边大牛市中，RSI 可能在 **70 以上**的高位停留多日。\n\n所以需要结合趋势综合观察，常见区间如下：",
    bands: [
      {
        id: "overbought",
        range: "≥ 70",
        title: "短期偏热（超买区）",
        note_md: "近两周涨势集中，短期追涨的波动与回撤风险加大。",
        tone: "hot",
      },
      {
        id: "neutral",
        range: "30–70",
        title: "常规波动区",
        note_md: "50 上方偏强、50 下方偏弱，整体处于常态节奏。",
        tone: "neutral",
      },
      {
        id: "oversold",
        range: "≤ 30",
        title: "短期偏冷（超卖区）",
        note_md: "连续回调幅度较大，情绪偏悲观，常见阶段性反弹修复。",
        tone: "cool",
      },
    ],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.techKDJ,
    category: "technical",
    system_image: "bolt.horizontal.circle",
    title: "随机指标（KDJ 9 / 3 / 3）",
    subtitle: "捕捉短期价格处于近 9 日高低区间什么位置的灵敏摆动指标",
    keywords: ["KDJ", "K", "D", "J", "随机指标", "钝化", "超买", "超卖"],
    what_title: "什么是 KDJ？",
    what_it_is_md:
      "KDJ 衡量最新收盘价在最近 **9 个交易日**「最高价—最低价」区间里的相对位置。\n\n三条线的速度不同：\n\n- **K 线**：较快；\n- **D 线**：较慢，起平滑作用；\n- **J 线**：最灵敏，甚至可以超过 100 或低于 0。",
    example_title: "举个例子",
    example_badge: "K / D / J",
    default_example_md:
      "假设近 9 天金价在 `680–700 元` 之间波动，今天收在 **699 元**，几乎贴近区间顶部。\n\n这时 KDJ 会立刻升到 **85 以上**。\n\n> 它比均线和 MACD 更快反映出短线偏热。",
    points_title: "使用时的关键提醒",
    points: [
      {
        id: "fast",
        accent: "tertiary",
        title: "震荡市灵敏，单边市易「钝化」",
        detail_md:
          "- **箱体震荡时**：80 / 20 区间的参考度较高；\n- **单边暴涨暴跌时**：KDJ 会在高位或低位反复粘合，读数容易失效。\n\n可以先结合「走势形态」，判断当前是震荡还是单边。",
      },
    ],
    bands_title: "常见区间参考",
    bands_intro_md: null,
    bands: [
      {
        id: "high",
        range: "≥ 80",
        title: "短线高位区",
        note_md: "收盘价贴近近期区间顶部，短线情绪偏亢奋。",
        tone: "warm",
      },
      {
        id: "mid",
        range: "20–80",
        title: "中间摆动区",
        note_md: "短线多空博弈相对正常，无明显极端偏离。",
        tone: "neutral",
      },
      {
        id: "low",
        range: "≤ 20",
        title: "短线低位区",
        note_md: "收盘价贴近近期区间底部，短线情绪偏谨慎。",
        tone: "cool",
      },
    ],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.marketRegime,
    category: "technical",
    system_image: "arrow.left.and.right.square",
    title: "如何判断箱体震荡与单边趋势？",
    subtitle: "用 ADX 趋势强度与 20 日效率比，看清 KDJ / RSI 此刻的参考度",
    keywords: [
      "ADX",
      "DMI",
      "+DI",
      "-DI",
      "Efficiency Ratio",
      "ER",
      "Range",
      "Trend",
      "Breakout",
      "箱体",
      "箱体震荡",
      "单边",
      "趋势",
      "效率比",
      "突破",
      "钝化",
    ],
    what_title: "什么是箱体震荡与单边趋势？",
    what_it_is_md:
      "记金用两把尺子，衡量最近 **20 个交易日**的走势：\n\n1. **ADX 14（趋势强度）**：取值 0–100，只看强弱、不分方向；+DI 与 −DI 谁在上方，代表哪一方占优。\n2. **20 日效率比（ER）**：首尾净涨跌 ÷ 每日涨跌幅绝对值之和。越接近 0 说明来回折返，越接近 1 说明一路单向。\n\n> 两者都偏低且没有破箱时，识别为**箱体震荡**，并用这 20 日的最高价与最低价画出箱体上下沿。",
    example_title: "带入金价对比一下",
    example_badge: "ADX 14 + ER 20",
    default_example_md:
      "对比两段 20 天的金价走势：\n\n- **A 段（箱体震荡）**：在 685–708 元来回晃动，累计波动 **90 元**、首尾净差仅 **12 元** → 效率比 ≈ `13%`、ADX `16`，KDJ / RSI 高低位参考度较高；\n- **B 段（单边偏强）**：从 680 元一路涨到 740 元，累计波动 **92 元**、净涨 **60 元** → 效率比 ≈ `65%`、ADX `32`，KDJ 容易在 80 上方高位钝化。",
    points_title: "三条判断规则",
    points: [
      {
        id: "adx",
        accent: "gold",
        title: "ADX 14：趋势有多强",
        detail_md:
          "- **低于 20**：通常代表多空拉锯、方向不明；\n- **25 以上**：代表单方向推进明显。\n\n方向由 +DI 与 −DI 的相对高低来判断。",
      },
      {
        id: "er",
        accent: "secondary",
        title: "20 日效率比：走得直不直",
        detail_md:
          "效率比 = **净位移 ÷ 总路程**。\n\n同样累计波动 90 元，若首尾只差 12 元，说明大部分波动都在原地折返，是典型的箱体特征。",
      },
      {
        id: "breakout",
        accent: "up",
        title: "破箱即失效",
        detail_md:
          "最新收盘**突破前 19 日最高价**，或**跌破前 19 日最低价**时，原箱体判断立即失效。\n\n形态会转入方向过渡或单边，KDJ / RSI 高低位读数的参考度也随之下降。",
      },
    ],
    bands_title: "四种走势形态",
    bands_intro_md: "左侧数字为 **ADX 14** 读数。\n\n> 形态由已收盘日线计算，只描述过去 20 个交易日的走势特征，不代表未来方向。",
    bands: [
      {
        id: "ranging",
        range: "< 20",
        title: "箱体震荡",
        note_md: "ADX 低于 **20** 且效率比低于 **30%**，价格在上下沿之间来回折返。\n\nKDJ / RSI 的超买超卖读数参考度较高。",
        tone: "neutral",
      },
      {
        id: "transition",
        range: "20–25",
        title: "方向过渡",
        note_md: "介于震荡与单边之间，或最新收盘刚突破原箱体。\n\nKDJ / RSI 读数需谨慎参考。",
        tone: "warm",
      },
      {
        id: "trending_up",
        range: "≥ 25 ↑",
        title: "单边偏强",
        note_md: "ADX 达到 **25**（或 ADX ≥ 20 且效率比 ≥ **45%**），且 +DI 占优，价格单向抬升。\n\nKDJ / RSI 容易在高位钝化。",
        tone: "hot",
      },
      {
        id: "trending_down",
        range: "≥ 25 ↓",
        title: "单边偏弱",
        note_md: "ADX 达到 **25**（或 ADX ≥ 20 且效率比 ≥ **45%**），且 −DI 占优，价格单向走低。\n\nKDJ / RSI 容易在低位钝化。",
        tone: "cool",
      },
    ],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.realYield10Y,
    category: "macro",
    system_image: "percent",
    title: "10Y 实际利率与黄金的关系",
    subtitle: "为什么宏观分析总盯住「美债实际利率」？本质是持有黄金的机会成本",
    keywords: ["DFII10", "TIPS", "10Y", "Real Yield", "实际利率", "名义利率", "通胀预期", "美债", "机会成本"],
    what_title: "什么是 10 年期美债实际利率？",
    what_it_is_md:
      "10Y 实际利率，即美国 10 年期**通胀保值国债（TIPS）**的收益率。\n\n它约等于：`名义国债利率 − 市场隐含通胀预期`。\n\n> 代表扣除通胀之后、几乎没有违约风险的**真实年化回报**。",
    example_title: "用存钱思维举个例子",
    example_badge: "名义 − 通胀 = 实际",
    default_example_md:
      "假设：\n\n- **10Y 名义美债利率**：`4.2%`；\n- **通胀预期**：`2.4%`。\n\n实际利率就是 **+1.8%**：把钱买美债，跑赢通胀后还能净赚 1.8%，而黄金本身不付利息。\n\n> 一旦实际利率降到 **0% 甚至负值**，持有黄金的机会成本消失，吸引力往往明显提升。",
    points_title: "两条曲线怎么对照看？",
    points: [
      {
        id: "real",
        accent: "gold",
        title: "10Y 实际利率（核心驱动）",
        detail_md: "与黄金整体呈**负相关**：\n\n- **实际利率下行**：通常构成黄金的顺风；\n- **实际利率上行**：通常构成逆风压力。",
      },
      {
        id: "nominal",
        accent: "secondary",
        title: "10Y 名义利率与盈亏平衡通胀",
        detail_md:
          "名义利率与实际利率之间的差值，就是**市场预期通胀**（盈亏平衡通胀）。\n\n当通胀预期抬升得比名义利率快时，实际利率回落，对黄金偏利好。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.usDebtFiscal,
    category: "macro",
    system_image: "building.columns",
    title: "美国国债规模与财政压力",
    subtitle: "为什么美债越滚越大、利息占比越高，黄金的长期信用价值反而越受关注？",
    keywords: ["US Debt", "Fiscal", "GDP", "GFDEBTN", "美债", "债务", "赤字", "付息比", "财政"],
    what_title: "为什么买黄金要看美国财政？",
    what_it_is_md:
      "全球黄金以美元定价，而美元信用的背后，是美国政府的**财政偿付能力**。\n\n出现以下情况时，市场会担忧法币的长期购买力：\n\n- **联邦债务 / GDP** 居高不下；\n- 每年的**利息支出**吃掉越来越大比例的税收。",
    example_title: "用家庭账本举个例子",
    example_badge: "债务 / 收入 / 利息",
    default_example_md:
      "好比一个家庭的账本：\n\n- **年收入**：`100 万`；\n- **欠债**：`120 万`；\n- **每年光利息**：`18 万`。\n\n为了避免违约，只能靠借新还旧，或者用温和通胀来稀释债务。\n\n> 黄金作为无法被凭空增发的实物资产，就成了长期的对冲工具。",
    points_title: "核心关注的两个指标",
    points: [
      {
        id: "debt",
        accent: "tertiary",
        title: "联邦债务 / GDP",
        detail_md: "衡量债务存量相对经济总产出的体量。\n\n高于 **100%** 之后，长期去杠杆的难度会显著上升。",
      },
      {
        id: "interest",
        accent: "up",
        title: "利息支出 / 财政收入（付息比）",
        detail_md: "高利率环境下，发行新债的成本会快速上升。\n\n付息比走高会挤压政府的财政空间，反过来制约高利率能维持多久。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.goldTemperature,
    category: "macro",
    system_image: "thermometer.sun.fill",
    title: "黄金温度计与长期宏观五支柱",
    subtitle: "把「短期冷热节奏」和「长期结构支撑」拆开看，避免追涨杀跌",
    keywords: ["Temperature", "Regime", "CB", "COFER", "温度计", "五支柱", "央行购金", "顺风", "长期宏观"],
    what_title: "为什么要分短期温度和长期宏观？",
    what_it_is_md:
      "黄金经常出现一种错位：**长期大趋势向好，但短期涨得太快需要回调**。\n\n把两者拆开看，可以避开两种常见误区：\n\n- 因为短期过热，就否定长期逻辑；\n- 因为长期看好，就在短期极度拥挤时盲目追高。",
    example_title: "用天气和季节举个例子",
    example_badge: "短期天气 vs 长期季节",
    default_example_md:
      "- **长期宏观像「季节」**：比如夏天整体偏暖；\n- **短期温度计像「今天中午是否暴晒」**：反映眼下的冷热。\n\n> 哪怕处在黄金长期顺风的周期里，短期温度冲到 **85°** 过热区时，也常需要防范一次骤雨式的回调。",
    points_title: "两套仪表盘各自看什么？",
    points: [
      {
        id: "short",
        accent: "up",
        title: "短期五维温度（0°–100°）",
        detail_md:
          "综合五个维度，衡量未来**数周到数月**的情绪冷热：\n\n- 均线偏离与 RSI；\n- CFTC 拥挤度；\n- 上海金溢价；\n- ETF 资金流；\n- 波动率。",
      },
      {
        id: "long",
        accent: "gold",
        title: "长期宏观正交五支柱",
        detail_md:
          "由五个相互独立的支柱构成，追踪**数年**尺度的底层结构风向：\n\n- 债务 / GDP；\n- 财政负担；\n- 全球央行净购金；\n- 美元外储占比；\n- 10Y 实际利率均值。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
  {
    id: KNOWLEDGE_ARTICLE_IDS.trueBreakeven,
    category: "holdings",
    system_image: "banknote",
    title: "为什么金价涨了却还没回本？",
    subtitle: "搞懂工费、回收折价、克减与「真实保本金价」的计算逻辑",
    keywords: ["Breakeven", "Fee", "保本价", "工费", "回收", "折价", "克减", "纯度", "盈亏"],
    what_title: "为什么不能只拿买入单价和今日金价相减？",
    what_it_is_md:
      "实物黄金从买进到变现，中间存在两层真实的摩擦成本：\n\n1. **买入时**：工费、杂费；\n2. **卖出回收时**：纯度折算、克减（如每克减 10 元）或回收折价率。\n\n> 只拿买入单价和今日金价相减，会高估实际到手的盈利。",
    example_title: "算一笔真实账单",
    example_badge: "真实回收保本价",
    default_example_md:
      "假设你以 `680 元/克` 买了 **10 克**金饰：\n\n1. **买入总成本**：另付工费 300 元，总成本 **7,100 元**，折合 `710 元/克`；\n2. **回收克减**：将来回收时每克还要减 **10 元**；\n3. **真实保本价**：710 + 10 = `720 元/克`。\n\n> 大盘金价要涨到 **720 元/克以上**，你变现到手才真正回本。",
    points_title: "记金里帮你拆解的两项成本",
    points: [
      {
        id: "buy",
        accent: "gold",
        title: "买入综合成本",
        detail_md: "包含**裸金价**、按克或按件计的**工费**，以及其他杂费。\n\n它真实反映你从口袋里掏出的总钱数。",
      },
      {
        id: "sell",
        accent: "down",
        title: "回收折损与真实保本价",
        detail_md: "结合**纯度**、**每克克减**、**折价比例**与**固定手续费**，反推出大盘金价要涨到多少元/克才不亏本。",
      },
    ],
    bands_title: null,
    bands_intro_md: null,
    bands: [],
  },
];

export function cloneBuiltInKnowledgeArticles(): KnowledgeArticle[] {
  return BUILT_IN_KNOWLEDGE_ARTICLES.map((article) => ({
    ...article,
    keywords: [...article.keywords],
    points: article.points.map((point) => ({ ...point })),
    bands: article.bands.map((band) => ({ ...band })),
  }));
}

export function getBuiltInKnowledgeArticle(id: string): KnowledgeArticle | null {
  const target = BUILT_IN_KNOWLEDGE_ARTICLES.find((article) => article.id === id);
  if (!target) return null;
  return {
    ...target,
    keywords: [...target.keywords],
    points: target.points.map((point) => ({ ...point })),
    bands: target.bands.map((band) => ({ ...band })),
  };
}
