export function demoVisibilityFilter(includeDemo: boolean): { isDemo?: { $ne: true } } {
  return includeDemo ? {} : { isDemo: { $ne: true } };
}
