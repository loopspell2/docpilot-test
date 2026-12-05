// What a customer can buy. Prices are in rupees.
export const PACKS = {
  pack10: { label: '10 tasks pack', price: 9, credits: 10 },
  weekly: { label: 'Weekly unlimited', price: 29, days: 7 },
  monthly: { label: 'Monthly unlimited', price: 79, days: 30 },
};

export const DAY_MS = 24 * 60 * 60 * 1000;

export function isPlanActive(user) {
  if (!user.plan || !user.planExpiresAt) return false;
  return user.planExpiresAt > Math.floor(Date.now() / 1000);
}
