/**
 * Shared motion helpers ensuring programmatic scroll and transition behaviors
 * respect the user's `prefers-reduced-motion` system setting.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function getScrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}

export function scrollToElement(
  element: Element | null,
  options?: { block?: ScrollLogicalPosition },
): void {
  if (!element || typeof element.scrollIntoView !== 'function') {
    return;
  }
  element.scrollIntoView({
    behavior: getScrollBehavior(),
    block: options?.block ?? 'center',
  });
}

export function scrollToTop(): void {
  if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') {
    return;
  }
  window.scrollTo({
    top: 0,
    behavior: getScrollBehavior(),
  });
}
