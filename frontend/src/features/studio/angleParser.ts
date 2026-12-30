import { CIRCUIT_LIMITS } from './circuitIr';

export interface AnglePreset {
  label: string;
  expr: string;
  radians: number;
}

export const ANGLE_PRESETS: readonly AnglePreset[] = [
  { label: '−π', expr: '-pi', radians: -Math.PI },
  { label: '−π/2', expr: '-pi/2', radians: -Math.PI / 2 },
  { label: '−π/4', expr: '-pi/4', radians: -Math.PI / 4 },
  { label: 'π/4', expr: 'pi/4', radians: Math.PI / 4 },
  { label: 'π/2', expr: 'pi/2', radians: Math.PI / 2 },
  { label: 'π', expr: 'pi', radians: Math.PI },
  { label: '2π', expr: '2*pi', radians: 2 * Math.PI },
];

type Token =
  | { type: 'num'; value: number }
  | { type: 'pi' }
  | { type: 'tau' }
  | { type: 'op'; op: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeAngle(input: string): Token[] {
  const tokens: Token[] = [];
  const src = input.trim();
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === 'π') {
      tokens.push({ type: 'pi' });
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', op: ch });
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const rest = src.slice(i);
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
      if (!match) {
        throw new Error(`Invalid numeric literal near "${rest.slice(0, 8)}".`);
      }
      const num = Number(match[0]);
      if (!Number.isFinite(num)) {
        throw new Error('Number must be finite.');
      }
      tokens.push({ type: 'num', value: num });
      i += match[0].length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const rest = src.slice(i);
      const identMatch = /^[a-zA-Z]+/.exec(rest);
      const ident = identMatch ? identMatch[0].toLowerCase() : '';
      if (ident === 'pi') {
        tokens.push({ type: 'pi' });
        i += ident.length;
        continue;
      }
      if (ident === 'tau') {
        tokens.push({ type: 'tau' });
        i += ident.length;
        continue;
      }
      throw new Error(`Unsupported symbol "${identMatch?.[0] ?? ch}". Use numbers and π / pi.`);
    }
    throw new Error(`Unexpected character "${ch}" in angle expression.`);
  }

  return tokens;
}

/** Safe, non-eval recursive-descent parser for finite radian expressions (numbers, pi, +, -, *, /, ()). */
export function parseRadianExpression(
  raw: string,
): { ok: true; radians: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a finite radian angle (for example, pi/2 or 1.5708).' };
  }
  if (trimmed.length > 64) {
    return { ok: false, error: 'Angle expression must be 64 characters or fewer.' };
  }

  let tokens: Token[];
  try {
    tokens = tokenizeAngle(trimmed);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid angle syntax.' };
  }
  if (tokens.length === 0) {
    return { ok: false, error: 'Enter a finite radian angle.' };
  }

  let pos = 0;

  function peek(): Token | undefined {
    return tokens[pos];
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) {
      throw new Error('Unexpected end of expression.');
    }
    if (t.type === 'num') {
      pos += 1;
      return t.value;
    }
    if (t.type === 'pi') {
      pos += 1;
      return Math.PI;
    }
    if (t.type === 'tau') {
      pos += 1;
      return 2 * Math.PI;
    }
    if (t.type === 'lparen') {
      pos += 1;
      const inner = parseExpr();
      const close = peek();
      if (!close || close.type !== 'rparen') {
        throw new Error('Missing closing parenthesis ")".');
      }
      pos += 1;
      return inner;
    }
    throw new Error('Expected a number, pi, or parenthesized expression.');
  }

  function parseFactor(): number {
    const t = peek();
    if (t && t.type === 'op' && (t.op === '+' || t.op === '-')) {
      pos += 1;
      const sub = parseFactor();
      return t.op === '-' ? -sub : sub;
    }
    return parsePrimary();
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (true) {
      const t = peek();
      // Support implicit multiplication such as 2pi or 3(pi/2).
      if (t && (t.type === 'pi' || t.type === 'tau' || t.type === 'lparen')) {
        val *= parseFactor();
        continue;
      }
      if (!t || t.type !== 'op' || (t.op !== '*' && t.op !== '/')) {
        break;
      }
      pos += 1;
      const rhs = parseFactor();
      if (t.op === '/') {
        if (rhs === 0) {
          throw new Error('Division by zero is not allowed.');
        }
        val /= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  }

  function parseExpr(): number {
    let val = parseTerm();
    while (true) {
      const t = peek();
      if (!t || t.type !== 'op' || (t.op !== '+' && t.op !== '-')) {
        break;
      }
      pos += 1;
      const rhs = parseTerm();
      val = t.op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  try {
    const result = parseExpr();
    if (pos < tokens.length) {
      return { ok: false, error: 'Unexpected trailing tokens in angle expression.' };
    }
    if (!Number.isFinite(result)) {
      return { ok: false, error: 'Angle must evaluate to a finite real number.' };
    }
    if (Math.abs(result) > CIRCUIT_LIMITS.max_abs_angle_radians) {
      return {
        ok: false,
        error: `Angle magnitude cannot exceed ${CIRCUIT_LIMITS.max_abs_angle_radians} radians.`,
      };
    }
    return { ok: true, radians: result === 0 ? 0 : result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid angle expression.' };
  }
}

export function formatAngleForInput(theta: number): string {
  const clean = theta === 0 ? 0 : theta;
  for (const preset of ANGLE_PRESETS) {
    if (clean === preset.radians) {
      return preset.expr;
    }
  }
  return String(clean);
}

export function formatAngleRadians(theta: number): string {
  const clean = theta === 0 ? 0 : theta;
  for (const preset of ANGLE_PRESETS) {
    if (clean === preset.radians) {
      return preset.label;
    }
  }
  if (clean === 0) {
    return '0';
  }
  if (Math.abs(clean) < 1e-4) {
    return clean.toExponential(2);
  }
  return Number(clean.toFixed(4)).toString();
}
