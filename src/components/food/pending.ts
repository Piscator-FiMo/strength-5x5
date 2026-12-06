import { ref } from 'vue';
import type { Food } from '../../types';

/**
 * A food created from inside a picker ("+ New food" or an unknown barcode): the screen that opened
 * the editor picks it up when it is shown again, so the new food can be logged or added right away.
 */
export const createdFood = ref<Food | null>(null);

export function takeCreatedFood(): Food | null {
  const f = createdFood.value;
  createdFood.value = null;
  return f;
}
