<script setup lang="ts">
/**
 * 购入字段：克数、纯度、价格与工费。
 * 支持按资产形态（金条/金豆/金饰/积存金/其他）提供差异化提示与工费弱化。
 */
import { computed, ref, watch } from "vue";
import { assetFormProfile } from "@/utils/holdings/assetProfile";
import type { createDraft } from "@/utils/holdings/draft";

const props = defineProps<{
  draft: ReturnType<typeof createDraft>;
  showUnitPrice?: boolean;
}>();

const emit = defineEmits<{
  (e: "change"): void;
}>();

const profile = computed(() => assetFormProfile(props.draft.assetType));
const showPurity = ref(false);
const weights = [1, 5, 10, 20, 50];
function chooseWeight(grams: number) {
  props.draft.gramsText = String(grams);
  emit("change");
}
const showLaborOverride = ref(false);

watch(
  () => props.draft.assetType,
  () => {
    showLaborOverride.value = false;
  },
);

const hasNonZeroLabor = computed(() => {
  const val = Number(props.draft.laborText.trim());
  return props.draft.laborText.trim() !== "" && Number.isFinite(val) && val > 0;
});

const shouldShowLaborRow = computed(
  () => !profile.value.softenLabor || hasNonZeroLabor.value || showLaborOverride.value,
);

const shouldRenderUnitPrice = computed(() => props.showUnitPrice !== false && props.draft.costMode === "unit");

const gramsError = computed(() => {
  const value = Number(props.draft.gramsText.trim());
  if (props.draft.gramsText.trim() === "") return "";
  if (!Number.isFinite(value) || value <= 0) return "克数须大于 0";
  return "";
});

function readValue(event: unknown): string {
  return (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function onGramsInput(event: unknown) {
  props.draft.gramsText = readValue(event);
  emit("change");
}

function onPriceInput(event: unknown) {
  props.draft.priceText = readValue(event);
  emit("change");
}

function onLaborInput(event: unknown) {
  props.draft.laborText = readValue(event);
  emit("change");
}

function onPurityInput(event: unknown) {
  props.draft.purityText = readValue(event);
  emit("change");
}

function selectPurity(value: string) {
  props.draft.purityText = value;
  emit("change");
}

function onOtherInput(event: unknown) {
  props.draft.otherText = readValue(event);
  emit("change");
}

function setLaborMode(perGram: boolean) {
  props.draft.laborPerGram = perGram;
  emit("change");
}
</script>

<template>
  <view class="purchase-fields">
    <view class="weight-panel">
      <view class="gold-row weight-label" @tap="showPurity = !showPurity">
        <text>购入克重</text>
        <text
          >{{ draft.purityText || "—" }}% · 工费 ¥{{ draft.laborText || 0
          }}{{ draft.laborPerGram ? "/g" : "" }} ﹀</text
        >
      </view>
      <view class="gold-row weight-input">
        <input
          class="weight-number"
          type="digit"
          :value="draft.gramsText"
          placeholder="0.00"
          placeholder-class="draft-placeholder"
          @input="onGramsInput"
        />
        <text>g</text>
      </view>
      <view class="gold-row">
        <view
          v-for="g in weights"
          :key="g"
          class="weight-preset"
          :class="{ 'weight-on': draft.gramsText === String(g) }"
          @tap="chooseWeight(g)"
          >{{ g }}g</view
        >
      </view>
      <text v-if="gramsError" class="draft-error">{{ gramsError }}</text>
      <template v-if="showPurity">
        <text class="draft-tip">{{ profile.gramsTip }}</text>
        <view class="draft-row">
          <text class="draft-label">纯度</text>
          <view class="draft-input-group">
            <input
              class="draft-input draft-input-narrow"
              type="digit"
              :value="draft.purityText"
              placeholder="99.99"
              placeholder-class="draft-placeholder"
              @input="onPurityInput"
            />
            <text class="draft-suffix">%</text>
          </view>
        </view>

        <view class="draft-presets">
          <view
            v-for="preset in profile.purityPresets"
            :key="preset"
            class="draft-preset-chip"
            :class="{ 'draft-preset-active': draft.purityText === preset }"
            @tap="selectPurity(preset)"
          >
            <text class="draft-preset-text">{{ preset }}%</text>
          </view>
        </view>
      </template>
    </view>
    <view class="cost-panel">
      <slot name="price" />
      <view v-if="shouldRenderUnitPrice" class="draft-row">
        <text class="draft-label">购入单价</text>
        <view class="draft-input-group">
          <input
            class="draft-input draft-input-narrow"
            type="digit"
            :value="draft.priceText"
            placeholder="0.00"
            placeholder-class="draft-placeholder"
            @input="onPriceInput"
          />
          <text class="draft-suffix">元/克</text>
        </view>
      </view>

      <view v-if="shouldShowLaborRow" class="draft-row">
        <view class="labor-link" @tap="setLaborMode(!draft.laborPerGram)"
          >{{ profile.laborTitle }} · {{ draft.laborPerGram ? "按克" : "按总额" }} ﹀</view
        >
        <view class="draft-labor">
          <view class="draft-input-group">
            <input
              class="draft-input draft-input-narrow"
              type="digit"
              :value="draft.laborText"
              placeholder="0.00"
              placeholder-class="draft-placeholder"
              @input="onLaborInput"
            />
            <text class="draft-suffix">元{{ draft.laborPerGram ? "/克" : "" }}</text>
          </view>
        </view>
      </view>
      <view v-else class="draft-soft-labor" @tap="showLaborOverride = true">
        <text class="draft-soft-labor-text">积存金默认 0 工费（如需填写点此展开）</text>
      </view>

      <view class="draft-row">
        <text class="draft-label">其他费用</text>
        <view class="draft-input-group">
          <input
            class="draft-input draft-input-narrow"
            type="digit"
            :value="draft.otherText"
            placeholder="0.00"
            placeholder-class="draft-placeholder"
            @input="onOtherInput"
          />
          <text class="draft-suffix">元</text>
        </view>
      </view>
      <slot name="date" />
    </view>
  </view>
</template>

<style scoped>
.weight-panel,
.cost-panel {
  margin-top: var(--gold-space-30);
  background: var(--gold-card);
  padding: var(--gold-space-28) var(--gold-space-30);
  border-radius: var(--gold-radius-panel);
}
.cost-panel {
  padding-top: 0;
  padding-bottom: var(--gold-space-16);
  margin-bottom: var(--gold-space-30);
}
.weight-label {
  color: var(--gold-muted);
  font-size: var(--gold-font-26);
}
.weight-input {
  font-size: var(--gold-font-36);
  color: var(--gold-muted);
  margin: var(--gold-space-16) 0 var(--gold-space-24);
}
.weight-number {
  flex: 1;
  font-size: var(--gold-font-76);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-ink);
  height: 100rpx;
  line-height: var(--gold-leading-tight);
}
.weight-preset {
  flex: 1;
  text-align: center;
  padding: var(--gold-space-18) 0;
  background: var(--gold-cell);
  border-radius: var(--gold-radius-sm);
  font-size: var(--gold-font-26);
}
.weight-on {
  color: var(--gold-accent);
  background: var(--gold-color-accent-bg);
}
.draft-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 100rpx;
  border-bottom: var(--gold-border-divider);
}
.draft-input {
  flex: 1;
  min-width: 0;
  text-align: right;
  height: 84rpx;
  color: var(--gold-ink);
  font-size: var(--gold-font-30);
}
.draft-label {
  font-size: var(--gold-font-28);
}
.labor-link {
  color: var(--gold-accent);
  font-size: var(--gold-font-26);
}
.draft-input-narrow {
  max-width: 200rpx;
}

.draft-input-group {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
  flex: 1;
  justify-content: flex-end;
}

.draft-suffix {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-faint);
  flex-shrink: 0;
}

.draft-labor {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--gold-space-14);
}

.draft-presets {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--gold-space-8);
  padding-bottom: var(--gold-space-8);
}

.draft-preset-chip {
  padding: var(--gold-space-6) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.draft-preset-active {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
}

.draft-preset-text {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.draft-preset-active .draft-preset-text {
  color: var(--gold-color-accent-soft);
  font-weight: var(--gold-weight-bold);
}

.draft-tip {
  display: block;
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  padding-bottom: var(--gold-space-6);
}

.draft-soft-labor {
  padding: var(--gold-space-12) var(--gold-space-16);
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-bg);
  border: var(--gold-border-subtle);
  margin: var(--gold-space-8) 0;
}

.draft-soft-labor-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.draft-placeholder {
  color: var(--gold-color-text-faint);
}

.draft-error {
  display: block;
  font-size: var(--gold-font-22);
  color: var(--gold-color-up);
  margin: -8rpx 0 8rpx;
}
</style>
