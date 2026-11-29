// The backend's neutral "guardian" value is not a required onboarding choice.
// Preserve an existing completed profile and either named companion selection.
export function companionForSetup(current: unknown, completed?: boolean): 'atlas' | 'kaia' | 'guardian' {
  if (current === 'atlas' || current === 'kaia') return current;
  if (current === 'guardian' && completed === true) return 'guardian';
  return 'atlas';
}
