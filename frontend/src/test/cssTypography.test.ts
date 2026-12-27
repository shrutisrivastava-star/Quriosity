// @vitest-environment node
import { compile } from '@tailwindcss/node';
import { describe, expect, it } from 'vitest';
import globalsCss from '../styles/globals.css?raw';
import tokensCss from '../styles/tokens.css?raw';

const sourceFiles = import.meta.glob<string>('../**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('CSS typography utility regression', () => {
  it('contains zero arbitrary font-family utility declarations in frontend/src', () => {
    const offenders: Array<{ file: string; match: string }> = [];
    // Construct dynamically so Tailwind Oxide does not scan the literal test token as a CSS candidate.
    const forbiddenFontUtility = new RegExp('font-\\[var\\(--q-' + 'font-[^\\]]+\\)\\]', 'g');

    for (const [file, content] of Object.entries(sourceFiles)) {
      if (file.endsWith('cssTypography.test.ts')) {
        continue;
      }
      const matches = content.match(forbiddenFontUtility);
      if (matches) {
        for (const match of matches) {
          offenders.push({ file, match });
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('compiles font-display, font-sans, and font-mono to font-family declarations', async () => {
    expect(tokensCss).toContain("--q-font-display: 'Space Grotesk'");
    expect(tokensCss).toContain("--q-font-body: 'DM Sans'");
    expect(tokensCss).toContain("--q-font-mono: 'IBM Plex Mono'");

    const stylesBase = new URL('../styles', import.meta.url).pathname.replace(
      /^\/([A-Za-z]:)/,
      '$1',
    );
    const compiler = await compile(globalsCss, {
      base: stylesBase,
      onDependency: () => {},
    });

    const compiledCss = compiler.build(['font-display', 'font-sans', 'font-mono']);

    expect(compiledCss).toMatch(/\.font-display\s*\{[^}]*font-family:\s*var\(--q-font-display\)/);
    expect(compiledCss).toMatch(/\.font-sans\s*\{[^}]*font-family:\s*var\(--q-font-body\)/);
    expect(compiledCss).toMatch(/\.font-mono\s*\{[^}]*font-family:\s*var\(--q-font-mono\)/);
    expect(compiledCss).not.toMatch(/font-weight:\s*var\(--q-font-/);
  });
});
