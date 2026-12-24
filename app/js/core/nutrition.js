// Food targets, saved meals and body weight.
import { addDays } from '../lib/dates.js';

const FALLBACK_WEIGHT_KG = 70;
const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 };
const FAT_SHARE = 0.25;
export const MACROS = ['kcal', 'protein', 'carbs', 'fat'];

// Mifflin-St Jeor resting burn, a "very active" multiplier for training most days, then a
// small surplus to build on. A quarter of the energy is fat, and carbs fill what's left.
export function dailyTargets(data) {
  const { height, age, sex } = data.profile;
  const weight = data.weights?.length ? data.weights[data.weights.length - 1].kg : FALLBACK_WEIGHT_KG;
  const resting = 10 * weight + 6.25 * height - 5 * age + (sex === 'F' ? -161 : 5);
  const kcal = Math.round((resting * 1.725 + 200) / 50) * 50;
  const protein = Math.round(height); // 1 g per cm of height, a simple high target
  const fat = Math.round(kcal * FAT_SHARE / KCAL_PER_GRAM.fat);
  return { kcal, protein, fat, carbs: Math.round((kcal - protein * KCAL_PER_GRAM.protein - fat * KCAL_PER_GRAM.fat) / KCAL_PER_GRAM.carbs) };
}

// Meals logged most often lately, so they can be filled in or saved. Saved ones are left out.
export function frequentMeals(food, saved = [], limit = 5) {
  const skip = new Set(['meal', ...saved.map(m => m.name.toLowerCase())]);
  const seen = new Map();
  for (const m of (food || []).slice(0, 120)) {
    const key = m.name?.toLowerCase();
    if (!key || skip.has(key) || !m.kcal) continue;
    const entry = seen.get(key) || { ...m, count: 0 };
    entry.count++;
    seen.set(key, entry);
  }
  return [...seen.values()].filter(m => m.count > 1).sort((a, b) => b.count - a.count).slice(0, limit);
}

// ----- saved meals: { id, name, kcal, protein, carbs, fat, left, batch } -----
// The numbers are for one portion. left is null when you're not counting portions.

// Carbs or fat you never filled in stay unknown, rather than turning into 0 g
const scale = (meal, by) => Object.fromEntries(MACROS.filter(k => Number.isFinite(meal[k])).map(k => [k, Math.round(meal[k] * by)]));
export const perPortion = (totals, portions) => scale(totals, 1 / Math.max(1, portions || 1));

// The food log entry for eating some of a saved meal. taken is what came out of the batch,
// so deleting the entry can put the same amount back.
export function portionEntry(meal, portion, date) {
  const taken = meal.left === null || meal.left === undefined ? 0 : Math.min(portion, meal.left);
  return { date, name: meal.name, ...scale(meal, portion), mealId: meal.id, portion, ...(taken ? { taken } : {}) };
}

// Portions back in the batch (or out of it, with -1) for a log entry that was removed or added
export function movePortions(meals, entry, direction) {
  if (!entry.mealId || !entry.taken) return meals;
  return (meals || []).map(m => (m.id === entry.mealId && typeof m.left === 'number' ? { ...m, left: Math.max(0, m.left + direction * entry.taken) } : m));
}

const inHalves = n => `${Math.floor(n) || ''}${n % 1 ? '½' : ''}` || '0';
export const portionsLeft = meal => (typeof meal.left !== 'number' ? '' : meal.left ? `${inHalves(meal.left)} left` : 'none left');

// 7-day average, so one salty dinner doesn't look like progress
export function averageWeight(data, iso) {
  const upTo = (data.weights || []).filter(w => w.date && w.date <= iso);
  if (!upTo.length) return null;
  const recent = upTo.filter(w => w.date >= addDays(iso, -6));
  if (!recent.length) return upTo[upTo.length - 1].kg;
  return recent.reduce((sum, w) => sum + w.kg, 0) / recent.length;
}
