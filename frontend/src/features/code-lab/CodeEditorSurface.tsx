import Editor, { type OnMount } from '@monaco-editor/react';
import type * as monacoNs from 'monaco-editor/esm/vs/editor/editor.api';
import { useEffect, useRef, useState } from 'react';
import type { SubsetSyntaxDiagnostic } from '../../lib/api/simulation';
import { ensureMonacoConfigured } from './monacoSetup';

interface CodeEditorSurfaceProps {
  value: string;
  onChange: (nextValue: string) => void;
  diagnostics: readonly SubsetSyntaxDiagnostic[];
  readOnly?: boolean;
  ariaLabel?: string;
}

export function CodeEditorSurface({
  value,
  onChange,
  diagnostics,
  readOnly = false,
  ariaLabel = 'Qiskit Python circuit editor',
}: CodeEditorSurfaceProps) {
  const editorRef = useRef<monacoNs.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof monacoNs | null>(null);
  const [monacoReady, setMonacoReady] = useState(
    () => typeof window === 'undefined' || typeof Worker === 'undefined',
  );

  useEffect(() => {
    let cancelled = false;
    void ensureMonacoConfigured().then(() => {
      if (!cancelled) setMonacoReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const monaco = monacoRef.current;
    const model = editorRef.current?.getModel();
    if (!monaco || !model) return;

    const markers: monacoNs.editor.IMarkerData[] = diagnostics.map((diag) => ({
      severity:
        diag.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
      message: diag.suggested_alternative
        ? `${diag.message} (${diag.suggested_alternative})`
        : diag.message,
      code: diag.code,
      startLineNumber: Math.max(1, diag.line || 1),
      startColumn: Math.max(1, diag.column || 1),
      endLineNumber: Math.max(1, diag.end_line ?? diag.line ?? 1),
      endColumn: Math.max(2, diag.end_column ?? (diag.column || 1) + 4),
    }));
    monaco.editor.setModelMarkers(model, 'quriosity-subset', markers);
  }, [diagnostics]);

  const handleMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco as unknown as typeof monacoNs;
  };

  return (
    <div
      data-testid="code-editor-surface"
      className="relative overflow-hidden rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[#030D11]"
    >
      {!monacoReady ? (
        <div className="flex h-[380px] items-center justify-center font-mono text-xs text-[var(--q-text-secondary)]">
          Loading Python editor…
        </div>
      ) : (
        <Editor
          height="380px"
          defaultLanguage="python"
          language="python"
          theme="quriosity-pelagic"
          value={value}
          onChange={(next) => onChange(next ?? '')}
          onMount={handleMount}
          loading={
            <div className="flex h-[380px] items-center justify-center font-mono text-xs text-[var(--q-text-secondary)]">
              Loading Python editor…
            </div>
          }
          options={{
            readOnly,
            minimap: { enabled: false },
            fontSize: 13,
            lineHeight: 21,
            fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace",
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 4,
            insertSpaces: true,
            wordWrap: 'on',
            padding: { top: 12, bottom: 12 },
            ariaLabel,
          }}
        />
      )}
    </div>
  );
}
