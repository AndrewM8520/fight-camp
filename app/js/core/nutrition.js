// Daily targets. Mifflin-St Jeor resting burn, a "very active" multiplier for training
// most days, then a small surplus to build on.
const FALLBACK_WEIGHT_KG = 70;

export function dailyTargets(data) {
  const { height, age, sex } = data.profile;
  const weight = data.weights?.length ? data.weights[data.weights.length - 1].kg : FALLBACK_WEIGHT_KG;
  const resting = 10 * weight + 6.25 * height - 5 * age + (sex === 'F' ? -161 : 5);
  return {
    kcal: Math.round((resting * 1.725 + 200) / 50) * 50,
    protein: Math.round(height), // 1 g per cm of height, a simple high target
  };
}

// Meals logged most often lately, so a regular breakfast is one tap
export function frequentMeals(food, limit = 5) {
  const seen = new Map();
  for (const m of (food || []).slice(0, 120)) {
    if (!m.name || m.name === 'Meal' || !m.kcal) continue;
    const key = m.name.toLowerCase();
    const entry = seen.get(key) || { name: m.name, kcal: m.kcal, protein: m.protein, count: 0 };
    entry.count++;
    seen.set(key, entry);
  }
  return [...seen.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}
