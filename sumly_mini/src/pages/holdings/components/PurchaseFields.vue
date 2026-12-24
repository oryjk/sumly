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

const LABOR_MODES = [
  { key: true, label: "按克" },
  { key: false, label: "按总额" },
] as const;

const profile = computed(() => assetFormProfile(props.draft.assetType));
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

const shouldRenderUnitPrice = computed(
  () => props.showUnitPrice !== false && props.draft.costMode === "unit",
);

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
    <view class="draft-row">
      <text class="draft-label">克数</text>
      <view class="draft-input-group">
        <input
          class="draft-input"
          type="digit"
          :value="draft.gramsText"
          :placeholder="profile.gramsPlaceholder"
          placeholder-class="draft-placeholder"
          @input="onGramsInput"
        />
        <text class="draft-suffix">克</text>
      </view>
    </view>
    <text v-if="gramsError" class="draft-error">{{ gramsError }}</text>
    <text v-else class="draft-tip">{{ profile.gramsTip }}</text>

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
      <text class="draft-label">{{ profile.laborTitle }}</text>
      <view class="draft-labor">
        <view class="draft-labor-modes">
          <view
            v-for="mode in LABOR_MODES"
            :key="String(mode.key)"
            class="gold-capsule draft-labor-mode"
            :class="{ 'gold-capsule-active': draft.laborPerGram === mode.key }"
            @tap="setLaborMode(mode.key)"
          >
            {{ mode.label }}
          </view>
        </view>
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
  </view>
</template>

<style scoped>
.draft-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gold-space-14) 0;
}

.draft-label {
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-muted);
  flex-shrink: 0;
  margin-right: var(--gold-space-20);
}

.draft-input {
  flex: 1;
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-20);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  text-align: right;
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

.draft-labor-modes {
  display: flex;
  gap: var(--gold-space-8);
  flex-shrink: 0;
}

.draft-labor-mode {
  padding: var(--gold-space-8) var(--gold-space-18);
  font-size: var(--gold-font-22);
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
