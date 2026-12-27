/** Lightweight class-name combiner (avoids extra runtime dependency). */
export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}
