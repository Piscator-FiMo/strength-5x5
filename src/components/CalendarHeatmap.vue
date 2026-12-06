<script setup lang="ts">
import { computed } from 'vue';
import type { TrainingDay } from '../domain/stats';
import { isoDate, parseIsoDate } from '../domain/util';

const props = withDefaults(defineProps<{ days: Map<string, TrainingDay>; weeks?: number }>(), { weeks: 16 });

/** Columns = weeks (Mon..Sun rows), ending with the current week. */
const grid = computed(() => {
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  end.setDate(end.getDate() + (6 - ((end.getDay() + 6) % 7))); // Sunday of this week
  const start = new Date(end);
  start.setDate(start.getDate() - props.weeks * 7 + 1);
  const max = Math.max(1, ...[...props.days.values()].map((d) => d.tonnage));
  const cols: { key: string; day?: TrainingDay; future: boolean; level: number; month?: string }[][] = [];
  for (let w = 0; w < props.weeks; w++) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      const key = isoDate(date);
      const day = props.days.get(key);
      col.push({
        key,
        day,
        future: date > today,
        level: day ? 1 + Math.min(3, Math.floor((day.tonnage / max) * 3.999)) : 0,
        month: d === 0 && date.getDate() <= 7 ? date.toLocaleDateString(undefined, { month: 'short' }) : undefined,
      });
    }
    cols.push(col);
  }
  return cols;
});

const LEVEL_BG = ['', 'rgba(245,165,36,0.35)', 'rgba(245,165,36,0.6)', 'rgba(245,165,36,0.8)', '#f5a524'];
function bg(c: { day?: TrainingDay; level: number }) {
  if (!c.day) return undefined;
  return c.day.deload ? 'rgba(56,189,248,0.7)' : LEVEL_BG[c.level];
}
function title(c: { key: string; day?: TrainingDay }) {
  const d = parseIsoDate(c.key).toLocaleDateString();
  return c.day ? `${d}: ${(c.day.tonnage / 1000).toFixed(1)} t${c.day.deload ? ' (deload)' : ''}` : d;
}
</script>

<template>
  <div>
    <div class="grid gap-[3px]" :style="{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }">
      <div v-for="(col, i) in grid" :key="i" class="text-[9px] leading-3 text-muted">{{ col[0].month ?? '' }}</div>
      <template v-for="row in 7" :key="row">
        <div
          v-for="(col, i) in grid"
          :key="`${row}-${i}`"
          class="aspect-square rounded-[3px]"
          :class="col[row - 1].future ? 'opacity-0' : col[row - 1].day ? '' : 'bg-surface-2'"
          :style="{ background: bg(col[row - 1]) }"
          :title="title(col[row - 1])"
        />
      </template>
    </div>
    <div class="mt-2 flex items-center justify-end gap-1 text-[10px] text-muted">
      less
      <span v-for="l in 4" :key="l" class="h-2.5 w-2.5 rounded-[2px]" :style="{ background: LEVEL_BG[l] }" />
      more · <span class="h-2.5 w-2.5 rounded-[2px]" style="background: rgba(56, 189, 248, 0.7)" /> deload
    </div>
  </div>
</template>
