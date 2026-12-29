import { type CanonicalCircuitIR } from './circuitIr';
import { validateCircuitLocally } from './circuitValidator';

const GUEST_DRAFT_STORAGE_KEY = 'quriosity_studio_guest_draft_v1';
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

interface StoredGuestDraft {
  savedAt: number;
  circuit: CanonicalCircuitIR;
}

export function saveGuestStudioDraft(circuit: CanonicalCircuitIR): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const check = validateCircuitLocally(circuit);
    if (!check.valid || !check.normalized_circuit) {
      return;
    }
    const payload: StoredGuestDraft = {
      savedAt: Date.now(),
      circuit: check.normalized_circuit,
    };
    window.localStorage.setItem(GUEST_DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage quota or private-mode restriction must never break editing.
  }
}

export function loadGuestStudioDraft(): CanonicalCircuitIR | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(GUEST_DRAFT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredGuestDraft>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > DRAFT_TTL_MS
    ) {
      window.localStorage.removeItem(GUEST_DRAFT_STORAGE_KEY);
      return null;
    }
    const validation = validateCircuitLocally(parsed.circuit);
    if (!validation.valid || !validation.normalized_circuit) {
      window.localStorage.removeItem(GUEST_DRAFT_STORAGE_KEY);
      return null;
    }
    return validation.normalized_circuit;
  } catch {
    try {
      window.localStorage.removeItem(GUEST_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
    return null;
  }
}

export function clearGuestStudioDraft(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(GUEST_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}
