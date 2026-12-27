export function getSafeRedirectTarget(
  rawTarget: string | null | undefined,
  fallback = '/workspace',
): string {
  if (!rawTarget) {
    return fallback;
  }
  const trimmed = rawTarget.trim();
  // Reject protocol-relative ('//'), backslash ('/\'), external schemes, or non-root paths.
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  return trimmed;
}
