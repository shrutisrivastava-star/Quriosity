let initPromise: Promise<void> | null = null;

export function ensureMonacoConfigured(): Promise<void> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return Promise.resolve();
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [, , monaco, workerMod, reactMonaco] = await Promise.all([
      import('monaco-editor/esm/vs/editor/edcore.main.js'),
      import('monaco-editor/esm/vs/basic-languages/python/python.contribution.js'),
      import('monaco-editor/esm/vs/editor/editor.api'),
      import('monaco-editor/esm/vs/editor/editor.worker.js?worker'),
      import('@monaco-editor/react'),
    ]);

    const EditorWorker = workerMod.default;
    const g = self as unknown as {
      MonacoEnvironment?: { getWorker: () => Worker };
    };
    g.MonacoEnvironment = {
      getWorker() {
        return new EditorWorker();
      },
    };

    monaco.editor.defineTheme('quriosity-pelagic', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '94A3B8', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'FA805B' },
        { token: 'string', foreground: '2DD4BF' },
        { token: 'number', foreground: 'FBBF24' },
      ],
      colors: {
        'editor.background': '#030D11',
        'editor.foreground': '#E2E8F0',
        'editorLineNumber.foreground': '#94A3B8',
        'editorLineNumber.activeForeground': '#2DD4BF',
        'editor.lineHighlightBackground': '#091B22',
        'editorCursor.foreground': '#FA805B',
        'editor.selectionBackground': '#164E63',
      },
    });

    reactMonaco.loader.config({
      monaco: monaco as unknown as Parameters<typeof reactMonaco.loader.config>[0]['monaco'],
    });
  })();

  return initPromise;
}
