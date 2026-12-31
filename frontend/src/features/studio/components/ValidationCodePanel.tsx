import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileJson,
  FlaskConical,
  RefreshCw,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, Tabs, useToast } from '../../../components/ui';
import type { CircuitCodegenResult, CircuitDiagnostic, CircuitSummary } from '../circuitIr';

interface ValidationCodePanelProps {
  activeTab: 'validation' | 'code' | 'simulation';
  onTabChange: (tab: 'validation' | 'code' | 'simulation') => void;
  valid: boolean;
  summary: CircuitSummary;
  diagnostics: readonly CircuitDiagnostic[];
  remoteValidating: boolean;
  remoteValidationError: string | null;
  codeResult: CircuitCodegenResult | null;
  codeLoading: boolean;
  codeError: string | null;
  serializedIr?: string;
  irFilename?: string;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onRefreshCode: () => void;
  onOpenInCodeLab?: () => void;
  onInspectOperation: (opId: string) => void;
  simulationLabel?: string;
  simulationContent?: ReactNode;
}

export function ValidationCodePanel({
  activeTab,
  onTabChange,
  valid,
  summary,
  diagnostics,
  remoteValidating,
  remoteValidationError,
  codeResult,
  codeLoading,
  codeError,
  serializedIr,
  irFilename = 'quriosity-circuit.qir.json',
  collapsed = false,
  onToggleCollapsed,
  onRefreshCode,
  onOpenInCodeLab,
  onInspectOperation,
  simulationLabel = 'Simulation',
  simulationContent,
}: ValidationCodePanelProps) {
  const { pushToast } = useToast();
  const [copied, setCopied] = useState(false);

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  async function handleCopy() {
    if (!codeResult?.code) return;
    try {
      await navigator.clipboard.writeText(codeResult.code);
      setCopied(true);
      pushToast({
        title: 'Copied Qiskit code',
        description: `${codeResult.filename} copied to clipboard.`,
        tone: 'success',
      });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({
        title: 'Copy unavailable',
        description: 'Clipboard permission was denied in this browser context.',
        tone: 'warning',
      });
    }
  }

  function handleDownload() {
    if (!codeResult?.code) return;
    const blob = new Blob([codeResult.code], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = codeResult.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleDownloadIr() {
    if (!serializedIr) return;
    const blob = new Blob([serializedIr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = irFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-label="Circuit validation and generated Qiskit code"
      className="rounded-[var(--q-radius-panel)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-4"
    >
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={valid ? 'success' : 'danger'}>
            {valid ? 'Valid Circuit IR' : `${errorCount} Blocking Error(s)`}
          </Badge>
          {warningCount > 0 && <Badge tone="warning">{warningCount} Warning(s)</Badge>}
          {remoteValidating && <Badge tone="info">Syncing server check…</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-[var(--q-text-secondary)]">
            Deterministic validator · {summary.gate_count} gates · {summary.measurement_count} meas
            · depth {summary.depth}
          </span>
          {onToggleCollapsed && (
            <Button
              variant="ghost"
              size="compact"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
              leadingIcon={
                collapsed ? (
                  <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <ChevronUp aria-hidden="true" className="h-3.5 w-3.5" />
                )
              }
            >
              {collapsed ? 'Expand panel' : 'Collapse'}
            </Button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="mt-3">
          <Tabs
            ariaLabel="Circuit validation, generated code, and simulation output"
            value={activeTab}
            onValueChange={(val) => onTabChange(val as 'validation' | 'code' | 'simulation')}
            items={[
              {
                value: 'validation',
                label: `Diagnostics (${diagnostics.length})`,
                content: (
                  <div className="space-y-3 pt-2">
                    {remoteValidationError && (
                      <Alert tone="warning" title="Server validation check unreachable">
                        {remoteValidationError} Showing deterministic local validation results.
                      </Alert>
                    )}

                    {diagnostics.length === 0 ? (
                      <p className="m-0 text-sm text-[var(--q-text-secondary)]">
                        No structural issues detected. Circuit is valid.
                      </p>
                    ) : (
                      <ul className="m-0 list-none space-y-2 p-0">
                        {diagnostics.map((d, idx) => (
                          <li
                            key={`${d.code}-${d.field_path}-${idx}`}
                            className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-base)] p-3"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  tone={
                                    d.severity === 'error'
                                      ? 'danger'
                                      : d.severity === 'warning'
                                        ? 'warning'
                                        : 'info'
                                  }
                                >
                                  {d.severity}
                                </Badge>
                                <code className="font-mono text-xs text-[var(--q-text-primary)]">
                                  {d.code}
                                </code>
                                <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                                  {d.field_path}
                                </span>
                              </div>
                              <p className="m-0 text-xs text-[var(--q-text-primary)]">
                                {d.message}
                              </p>
                              <p className="m-0 text-[11px] text-[var(--q-text-tertiary)]">
                                Suggestion: {d.suggested_action}
                              </p>
                            </div>
                            {d.operation_id && (
                              <Button
                                variant="ghost"
                                size="compact"
                                onClick={() => onInspectOperation(d.operation_id!)}
                              >
                                Inspect
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ),
              },
              {
                value: 'code',
                label: 'Generated Qiskit Code',
                content: (
                  <div className="space-y-3 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="info">Generated Python (Qiskit)</Badge>
                        <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                          Deterministic Python subset translation · runnable in Code Lab
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onOpenInCodeLab && (
                          <Button
                            variant="primary"
                            size="compact"
                            onClick={onOpenInCodeLab}
                            leadingIcon={
                              <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                            }
                          >
                            Open in Code Lab
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="compact"
                          onClick={onRefreshCode}
                          loading={codeLoading}
                          loadingLabel="Generating…"
                          leadingIcon={<RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />}
                        >
                          Regenerate
                        </Button>
                        <Button
                          variant="secondary"
                          size="compact"
                          disabled={!codeResult?.code}
                          onClick={() => void handleCopy()}
                          leadingIcon={
                            copied ? (
                              <Check aria-hidden="true" className="h-3.5 w-3.5" />
                            ) : (
                              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                            )
                          }
                        >
                          {copied ? 'Copied' : 'Copy code'}
                        </Button>
                        <Button
                          variant="secondary"
                          size="compact"
                          disabled={!codeResult?.code}
                          onClick={handleDownload}
                          leadingIcon={<Download aria-hidden="true" className="h-3.5 w-3.5" />}
                        >
                          Download .py
                        </Button>
                        {serializedIr && (
                          <Button
                            variant="secondary"
                            size="compact"
                            onClick={handleDownloadIr}
                            leadingIcon={<FileJson aria-hidden="true" className="h-3.5 w-3.5" />}
                          >
                            Export IR (.json)
                          </Button>
                        )}
                      </div>
                    </div>

                    {codeError ? (
                      <Alert tone="danger" title="Could not generate Qiskit code">
                        {codeError}
                      </Alert>
                    ) : codeResult ? (
                      <pre
                        aria-label="Generated Qiskit Python code"
                        className="m-0 max-h-80 overflow-auto rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11] p-3.5 font-mono text-xs leading-relaxed text-[#E2E8F0]"
                      >
                        <code>{codeResult.code}</code>
                      </pre>
                    ) : (
                      <p className="m-0 text-xs text-[var(--q-text-secondary)]">
                        Select Regenerate or toggle Qiskit Code to translate the active circuit IR.
                      </p>
                    )}
                  </div>
                ),
              },
              ...(simulationContent
                ? [
                    {
                      value: 'simulation' as const,
                      label: simulationLabel,
                      content: <div className="space-y-3 pt-2">{simulationContent}</div>,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
    </section>
  );
}
