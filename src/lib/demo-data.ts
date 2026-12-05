export function demoVisibilityFilter(includeDemo: boolean): { isDemo?: { $ne: true } } {
  return includeDemo ? {} : { isDemo: { $ne: true } };
}

export function isPublicEvent(status: string, isDemo: boolean | undefined, includeDemo: boolean) {
  return (status === "open" || status === "closed") && (includeDemo || isDemo !== true);
}
