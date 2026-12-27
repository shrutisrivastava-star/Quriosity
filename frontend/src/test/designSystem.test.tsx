import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { StrictMode, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  ErrorState,
  FormField,
  Input,
  Popover,
  RadioGroup,
  Switch,
  Tabs,
  ToastProvider,
  Tooltip,
  TooltipProvider,
  useToast,
} from '../components/ui';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Quriosity design system primitives', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents duplicate clicks when Button is loading or disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    const { rerender } = render(
      <Button variant="primary" onClick={onClick}>
        Run
      </Button>,
    );

    await user.click(screen.getByRole('button', { name: 'Run' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="primary" loading loadingLabel="Running…" onClick={onClick}>
        Run
      </Button>,
    );

    const loadingBtn = screen.getByRole('button', { name: 'Running…' });
    expect(loadingBtn).toBeDisabled();
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true');
    await user.click(loadingBtn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button variant="secondary" disabled onClick={onClick}>
        Disabled
      </Button>,
    );
    await user.click(screen.getByRole('button', { name: 'Disabled' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('connects FormField labels, helper text, and error messages accessibly', () => {
    render(
      <FormField
        id="angle-input"
        label="Rotation angle"
        helperText="Radians are canonical."
        error="Must be numeric."
        required
      >
        {(props) => <Input {...props} defaultValue="abc" />}
      </FormField>,
    );

    const input = screen.getByLabelText(/Rotation angle/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Must be numeric. Radians are canonical.');
    expect(screen.getByRole('alert')).toHaveTextContent('Must be numeric.');
  });

  it('toggles Checkbox, RadioGroup, and Switch controls', async () => {
    const user = userEvent.setup();

    function ControlsHarness() {
      const [checked, setChecked] = useState(false);
      const [mode, setMode] = useState('statevector');
      const [enabled, setEnabled] = useState(false);

      return (
        <div>
          <Checkbox
            label="Include measurement"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          <RadioGroup
            name="mode"
            legend="Mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'statevector', label: 'Statevector' },
              { value: 'shots', label: 'Shots' },
            ]}
          />
          <Switch label="Compact labels" checked={enabled} onCheckedChange={setEnabled} />
        </div>
      );
    }

    render(<ControlsHarness />);

    const checkbox = screen.getByRole('checkbox', { name: 'Include measurement' });
    await user.click(checkbox);
    expect(checkbox).toBeChecked();

    const shotsRadio = screen.getByRole('radio', { name: 'Shots' });
    await user.click(shotsRadio);
    expect(shotsRadio).toBeChecked();

    const toggle = screen.getByRole('switch', { name: 'Compact labels' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('opens Dialog, closes on Escape, and restores focus to trigger', async () => {
    const user = userEvent.setup();

    function DialogHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Launch dialog</Button>
          <Dialog
            open={open}
            onOpenChange={setOpen}
            title="Test dialog"
            description="Focusable dialog body."
          >
            <Button onClick={() => setOpen(false)}>Inner action</Button>
          </Dialog>
        </>
      );
    }

    render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: 'Launch dialog' });
    await user.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Test dialog' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Test dialog' })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });

  it('fires onConfirm and closes ConfirmDialog', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    function ConfirmHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <Button onClick={() => setOpen(true)}>Reset</Button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title="Confirm reset"
            description="Resets example values."
            confirmLabel="Confirm reset"
            onConfirm={onConfirm}
          />
        </>
      );
    }

    render(<ConfirmHarness />);
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reset' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Confirm reset' })).not.toBeInTheDocument();
  });

  it('supports keyboard ArrowRight/ArrowLeft navigation in Tabs', async () => {
    const user = userEvent.setup();

    render(
      <Tabs
        ariaLabel="Sample tabs"
        items={[
          { value: 'first', label: 'First', content: <p>First panel</p> },
          { value: 'second', label: 'Second', content: <p>Second panel</p> },
        ]}
      />,
    );

    const firstTab = screen.getByRole('tab', { name: 'First' });
    await act(async () => {
      firstTab.focus();
    });
    await user.keyboard('{ArrowRight}');

    expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Second panel')).toBeVisible();

    await user.keyboard('{ArrowLeft}');
    expect(firstTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('First panel')).toBeVisible();
  });

  it('opens Popover and displays Tooltip on focus', async () => {
    const user = userEvent.setup();

    render(
      <TooltipProvider>
        <Popover trigger={<Button>Info</Button>} title="Details">
          <p>Contextual help body</p>
        </Popover>
        <Tooltip content="Shortcut hint">
          <Button>Action</Button>
        </Tooltip>
      </TooltipProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Info' }));
    expect(screen.getByText('Contextual help body')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    const actionBtn = screen.getByRole('button', { name: 'Action' });
    await act(async () => {
      actionBtn.focus();
    });
    await waitFor(() => {
      expect(screen.getByRole('tooltip')).toHaveTextContent('Shortcut hint');
    });
  });

  it('announces and dismisses Toast notifications and runs ErrorState retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    function ToastTrigger() {
      const { pushToast } = useToast();
      return (
        <Button
          onClick={() =>
            pushToast({ tone: 'success', title: 'Updated', description: 'Toast body.' })
          }
        >
          Notify
        </Button>
      );
    }

    render(
      <ToastProvider>
        <ToastTrigger />
        <ErrorState title="Failed" message="Service unreachable." onRetry={onRetry} />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Notify' }));
    expect(screen.getByRole('status')).toHaveTextContent('Updated');

    await user.click(screen.getByRole('button', { name: 'Dismiss Updated' }));
    expect(screen.queryByText('Toast body.')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('bounds simultaneous toasts and keeps higher-severity notifications', async () => {
    const user = userEvent.setup();

    function FloodTrigger() {
      const { pushToast } = useToast();
      return (
        <Button
          onClick={() => {
            pushToast({ tone: 'danger', title: 'Critical warning' });
            pushToast({ tone: 'info', title: 'Notice 1' });
            pushToast({ tone: 'info', title: 'Notice 2' });
            pushToast({ tone: 'info', title: 'Notice 3' });
            pushToast({ tone: 'info', title: 'Notice 4' });
            pushToast({ tone: 'info', title: 'Notice 5' });
          }}
        >
          Flood
        </Button>
      );
    }

    render(
      <ToastProvider maxToasts={4}>
        <FloodTrigger />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Flood' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Critical warning');
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.queryByText('Notice 1')).not.toBeInTheDocument();
    expect(screen.getByText('Notice 5')).toBeInTheDocument();
  });

  it('enforces priority eviction, non-eviction of alerts, deduplication, dismissal, and custom capacity in ToastProvider', async () => {
    const user = userEvent.setup();

    function ScenarioControls() {
      const { pushToast } = useToast();
      return (
        <div>
          <Button
            onClick={() => {
              pushToast({ tone: 'info', title: 'Info A' });
              pushToast({ tone: 'info', title: 'Info B' });
              pushToast({ tone: 'info', title: 'Info C' });
              pushToast({ tone: 'info', title: 'Info D' });
              pushToast({ tone: 'danger', title: 'Error 1' });
            }}
          >
            Four info then error
          </Button>
          <Button
            onClick={() => {
              pushToast({ tone: 'warning', title: 'Warn 1' });
              pushToast({ tone: 'warning', title: 'Warn 2' });
              pushToast({ tone: 'warning', title: 'Warn 3' });
              pushToast({ tone: 'warning', title: 'Warn 4' });
              pushToast({ tone: 'info', title: 'Ignored low priority' });
            }}
          >
            Four warn then info
          </Button>
          <Button
            onClick={() => {
              pushToast({ tone: 'danger', title: 'Err 1' });
              pushToast({ tone: 'danger', title: 'Err 2' });
              pushToast({ tone: 'danger', title: 'Err 3' });
              pushToast({ tone: 'danger', title: 'Err 4' });
              pushToast({ tone: 'success', title: 'Ignored success' });
            }}
          >
            Four error then success
          </Button>
          <Button
            onClick={() => {
              pushToast({ tone: 'info', title: 'Repeated notice', description: 'Same text' });
              pushToast({ tone: 'info', title: 'Repeated notice', description: 'Same text' });
            }}
          >
            Repeat same
          </Button>
        </div>
      );
    }

    const s1 = render(
      <ToastProvider maxToasts={4}>
        <ScenarioControls />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Four info then error' }));
    expect(screen.queryByText('Info A')).not.toBeInTheDocument();
    expect(screen.getByText('Info B')).toBeInTheDocument();
    expect(screen.getByText('Error 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss Info B' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss Error 1' }));
    expect(screen.queryByText('Error 1')).not.toBeInTheDocument();
    s1.unmount();

    const s2 = render(
      <ToastProvider maxToasts={4}>
        <ScenarioControls />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Four warn then info' }));
    expect(screen.getAllByRole('alert')).toHaveLength(4);
    expect(screen.queryByText('Ignored low priority')).not.toBeInTheDocument();
    s2.unmount();

    const s3 = render(
      <ToastProvider maxToasts={4}>
        <ScenarioControls />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Four error then success' }));
    expect(screen.getAllByRole('alert')).toHaveLength(4);
    expect(screen.queryByText('Ignored success')).not.toBeInTheDocument();
    s3.unmount();

    const s4 = render(
      <ToastProvider maxToasts={2}>
        <ScenarioControls />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Repeat same' }));
    expect(screen.getAllByText('Repeated notice')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Four info then error' }));
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Info D');
    expect(screen.getByRole('alert')).toHaveTextContent('Error 1');
    s4.unmount();
  });

  it('assigns distinct sequential IDs in a single batched act and works in StrictMode', () => {
    let pushFn: ((input: { tone: 'info' | 'warning'; title: string }) => string) | null = null;
    let dismissFn: ((id: string) => void) | null = null;

    function BatchHarness() {
      const { pushToast, dismissToast } = useToast();
      pushFn = pushToast;
      dismissFn = dismissToast;
      return null;
    }

    render(
      <StrictMode>
        <ToastProvider maxToasts={3}>
          <BatchHarness />
        </ToastProvider>
      </StrictMode>,
    );

    const ids: string[] = [];
    act(() => {
      ids.push(pushFn!({ tone: 'warning', title: 'Batched 1' }));
      ids.push(pushFn!({ tone: 'warning', title: 'Batched 2' }));
      ids.push(pushFn!({ tone: 'warning', title: 'Batched 3' }));
    });

    expect(ids).toEqual(['toast-1', 'toast-2', 'toast-3']);
    expect(screen.getAllByRole('alert')).toHaveLength(3);

    let dupId = '';
    let rejectedId = 'non-empty';
    act(() => {
      dupId = pushFn!({ tone: 'warning', title: 'Batched 2' });
      rejectedId = pushFn!({ tone: 'info', title: 'Rejected low priority' });
    });
    expect(dupId).toBe('toast-2');
    expect(rejectedId).toBe('');
    expect(screen.getAllByRole('alert')).toHaveLength(3);

    act(() => {
      dismissFn!(ids[1]);
    });
    expect(screen.queryByText('Batched 2')).not.toBeInTheDocument();
    expect(screen.getByText('Batched 1')).toBeInTheDocument();
    expect(screen.getByText('Batched 3')).toBeInTheDocument();
  });

  it('renders /__design in dev mode and falls back to 404 when disabled', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/__design']}>
        <App enableDevRoutes={true} />
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Quriosity Design System' }),
        ).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    unmount();

    render(
      <MemoryRouter initialEntries={['/__design']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Page unavailable' })).toBeInTheDocument();
  });

  it('passes automated axe-core checks on LandingPage, /workspace, /__health, and /__design', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/session-token')) {
        return new Response(
          JSON.stringify({
            data: null,
            meta: { request_id: 'axe-guest', timestamp: '2026-12-26T00:00:00Z' },
            error: { code: 'AUTH_COOKIE_MISSING', message: 'Missing.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/health/live')) {
        return jsonResponse({
          data: { status: 'alive', service: 'quriosity-api' },
          meta: { request_id: 'axe-live', timestamp: '2026-12-25T12:00:00Z' },
          error: null,
        });
      }
      return jsonResponse({
        data: {
          status: 'ready',
          service: 'quriosity-api',
          environment: 'development',
          dependencies: {
            database: { status: 'not_configured', required: false, detail: 'Phase 0A.' },
          },
        },
        meta: { request_id: 'axe-ready', timestamp: '2026-12-25T12:00:00Z' },
        error: null,
      });
    });

    const home = render(
      <MemoryRouter initialEntries={['/']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /Explore the quantum world/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
    });

    // jsdom lacks computed color contrast engine; run structural/ARIA/label rules.
    const homeResults = await axe.run(home.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(homeResults.violations).toEqual([]);
    home.unmount();

    const workspace = render(
      <MemoryRouter initialEntries={['/workspace']}>
        <App enableDevRoutes={false} />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: /Sign in to Quriosity/i });
    const workspaceResults = await axe.run(workspace.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(workspaceResults.violations).toEqual([]);
    workspace.unmount();

    const health = render(
      <MemoryRouter initialEntries={['/__health']}>
        <App enableDevRoutes={true} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('API connected')).toBeInTheDocument();
    });

    const healthResults = await axe.run(health.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(healthResults.violations).toEqual([]);
    health.unmount();

    const ref = render(
      <MemoryRouter initialEntries={['/__design']}>
        <App enableDevRoutes={true} />
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', { name: 'Quriosity Design System' }),
        ).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const refResults = await axe.run(ref.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(refResults.violations).toEqual([]);
  }, 15_000);
});
