import { computed } from 'vue';
import { foodEntries, nutritionProfile, sessions, settings, weighIns } from '../db/store';
import { bodyweightSeries } from '../domain/stats';
import {
  adaptiveTdee,
  dailyTotals,
  dailyTarget,
  estimateTdee,
  formulaTdee,
  profileBmr,
  projectGoalDate,
  trendRate,
  weightTrend,
} from '../domain/nutrition';
import { isoDate } from '../domain/util';

/** What's missing for a calorie target, in the order the user should fill it in. */
export type PlanGap = 'weight' | 'sex' | 'height' | 'birthYear' | 'manualKcal';

/**
 * Everything derived from the food log, weigh-ins and profile, shared by Food, Today, Progress and Settings.
 * "Now" is read when the inputs change; views that stay open past midnight re-read `todayKey()`.
 */
export const nutritionPlan = computed(() => {
  const now = new Date();
  const profile = nutritionProfile.value;
  const sex = settings.value.sex;
  const dayWeights = bodyweightSeries(sessions.value, weighIns.value).map((p) => ({ date: isoDate(new Date(p.date)), kg: p.bw }));
  const trend = weightTrend(dayWeights);
  const kg = trend.length ? trend[trend.length - 1].trend : (settings.value.bodyweight ?? null);
  const formula = kg ? formulaTdee(profile, sex, kg, now) : null;
  const adaptive = adaptiveTdee(foodEntries.value, trend, now);
  const tdee = estimateTdee(formula, adaptive);
  const bmrKcal = kg ? profileBmr(profile, sex, kg, now) : null;
  const target = dailyTarget(profile, sex, kg ?? 0, tdee?.tdee ?? null, bmrKcal);
  const rate = trendRate(trend);
  const goalDate = kg && profile.goalWeightKg ? projectGoalDate(kg, rate, profile.goalWeightKg, now) : null;

  const gaps: PlanGap[] = [];
  if (profile.targetMode === 'manual') {
    if (!profile.manualKcal) gaps.push('manualKcal');
  } else if (!tdee) {
    if (!kg) gaps.push('weight');
    if (!sex) gaps.push('sex');
    if (!profile.heightCm) gaps.push('height');
    if (!profile.birthYear) gaps.push('birthYear');
  }

  return { profile, trend, kg, tdee, bmrKcal, target, rate, goalDate, gaps, totals: dailyTotals(foodEntries.value) };
});

export const GAP_LABELS: Record<PlanGap, string> = {
  weight: 'your weight',
  sex: 'sex',
  height: 'height',
  birthYear: 'year of birth',
  manualKcal: 'a daily calorie target',
};

export function todayKey(): string {
  return isoDate(new Date());
}
