import { serializeCircuit, type CanonicalCircuitIR } from '../studio/circuitIr';

const STUDIO_TO_CODE_KEY = 'quriosity.handoff.studioToCode.v1';
const CODE_TO_STUDIO_KEY = 'quriosity.handoff.codeToStudio.v1';

export interface StudioToCodeLabHandoff {
  name: string;
  source: string;
  createdAt: number;
}

export interface CodeLabToStudioHandoff {
  circuit: CanonicalCircuitIR;
  createdAt: number;
}

export function storeStudioToCodeLabHandoff(
  handoff: Omit<StudioToCodeLabHandoff, 'createdAt'>,
): void {
  try {
    sessionStorage.setItem(
      STUDIO_TO_CODE_KEY,
      JSON.stringify({ ...handoff, createdAt: Date.now() }),
    );
  } catch {
    // Ignore storage quota / privacy mode failures cleanly.
  }
}

export function consumeStudioToCodeLabHandoff(): StudioToCodeLabHandoff | null {
  try {
    const raw = sessionStorage.getItem(STUDIO_TO_CODE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STUDIO_TO_CODE_KEY);
    const parsed = JSON.parse(raw) as Partial<StudioToCodeLabHandoff>;
    if (typeof parsed.source === 'string' && typeof parsed.name === 'string') {
      return {
        name: parsed.name,
        source: parsed.source,
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function storeCodeLabToStudioHandoff(circuit: CanonicalCircuitIR): void {
  try {
    sessionStorage.setItem(CODE_TO_STUDIO_KEY, JSON.stringify({ circuit, createdAt: Date.now() }));
  } catch {
    // Ignore storage errors cleanly.
  }
}

export function consumeCodeLabToStudioHandoff(): CanonicalCircuitIR | null {
  try {
    const raw = sessionStorage.getItem(CODE_TO_STUDIO_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(CODE_TO_STUDIO_KEY);
    const parsed = JSON.parse(raw) as Partial<CodeLabToStudioHandoff>;
    if (parsed.circuit && typeof parsed.circuit.num_qubits === 'number') {
      return parsed.circuit;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSimulationHandoffs(): void {
  try {
    sessionStorage.removeItem(STUDIO_TO_CODE_KEY);
    sessionStorage.removeItem(CODE_TO_STUDIO_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
}

function stableSortJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableSortJson);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = stableSortJson((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/** Compute deterministic canonical JSON string matching backend `json.dumps(..., sort_keys=True, separators=(',',':'))`. */
export function canonicalJsonForFingerprint(circuit: CanonicalCircuitIR): string {
  return JSON.stringify(stableSortJson(JSON.parse(serializeCircuit(circuit))));
}

/** Compute SHA-256 hex digest using Web Crypto when available, falling back cleanly to canonical JSON key. */
export async function computeCircuitFingerprint(circuit: CanonicalCircuitIR): Promise<string> {
  const canonical = canonicalJsonForFingerprint(circuit);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const bytes = new TextEncoder().encode(canonical);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below in environments without subtle crypto
  }
  return canonical;
}
