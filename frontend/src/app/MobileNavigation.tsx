import { useEffect, useRef, useState } from 'react';
import * as RadixDialog from '@radix-ui/react-dialog';
import { LogOut, X } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Button, useToast } from '../components/ui';
import { useAuth } from '../lib/auth/useAuth';
import { cn } from '../lib/cn';
import { PRIMARY_NAV_ITEMS, QuriosityMark } from './navigation';

export interface MobileNavigationProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

export function MobileNavigation({ open, onOpenChange, triggerRef }: MobileNavigationProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, logout } = useAuth();
  const { pushToast } = useToast();
  const [signingOut, setSigningOut] = useState(false);
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      onOpenChange(false);
    }
  }, [pathname, onOpenChange]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      onOpenChange(false);
      pushToast({
        title: 'Signed out',
        description: 'Your session has been closed across tabs.',
        tone: 'info',
      });
      navigate('/auth/login', { replace: true });
    } catch {
      onOpenChange(false);
      navigate('/auth/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[var(--q-z-dialog)] bg-[rgba(2,10,13,0.76)] backdrop-blur-[3px] lg:hidden" />
        <RadixDialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (triggerRef.current && triggerRef.current.isConnected) {
              event.preventDefault();
              triggerRef.current.focus();
            }
          }}
          className="fixed inset-y-0 right-0 z-[var(--q-z-dialog)] flex w-[min(340px,100vw)] flex-col overflow-y-auto border-l border-[var(--q-border-strong)] bg-[var(--q-bg-page)] p-6 shadow-[var(--q-shadow-overlay)] lg:hidden"
        >
          <div className="flex items-center justify-between gap-4 border-b border-[var(--q-border-subtle)] pb-4">
            <RadixDialog.Title className="inline-flex items-center gap-2.5 font-display text-base font-medium text-[var(--q-text-primary)]">
              <QuriosityMark />
              <span>Quriosity</span>
            </RadixDialog.Title>
            <RadixDialog.Close
              aria-label="Close navigation menu"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] text-[var(--q-text-primary)] transition-colors hover:border-[var(--q-coral)] hover:text-[var(--q-coral)]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </RadixDialog.Close>
          </div>

          <nav aria-label="Mobile navigation" className="mt-6 flex flex-1 flex-col gap-1">
            {PRIMARY_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => onOpenChange(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[44px] flex-col justify-center rounded-[var(--q-radius-small)] border-l-2 px-3.5 py-2.5 transition-colors',
                    isActive
                      ? 'border-[var(--q-coral)] bg-[var(--q-surface-raised)] text-[var(--q-text-primary)]'
                      : 'border-transparent text-[var(--q-text-secondary)] hover:bg-[var(--q-surface-raised)] hover:text-[var(--q-text-primary)]',
                  )
                }
              >
                <span className="font-display text-base font-medium">{item.label}</span>
                <span className="font-mono text-[11px] text-[var(--q-text-tertiary)]">
                  {item.description}
                </span>
              </NavLink>
            ))}
          </nav>

          <div className="mt-6 flex flex-col gap-3 border-t border-[var(--q-border-subtle)] pt-4">
            {isAuthenticated && user ? (
              <div className="flex flex-col gap-3 rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] p-3">
                <div className="min-w-0">
                  <p className="m-0 truncate font-display text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)]">
                    {user.display_name}
                  </p>
                  <p className="m-0 truncate font-mono text-[11px] text-[var(--q-text-tertiary)]">
                    {user.email}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="compact"
                  loading={signingOut}
                  loadingLabel="Signing out…"
                  leadingIcon={<LogOut aria-hidden="true" className="h-3.5 w-3.5" />}
                  onClick={() => {
                    void handleSignOut();
                  }}
                >
                  Sign out
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  to="/auth/login"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-raised)] px-3 font-sans text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-primary)] transition-colors hover:border-[var(--q-coral)]"
                >
                  Sign in
                </Link>
                <Link
                  to="/auth/register"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-3 font-sans text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-action-primary-fg)] transition-colors hover:bg-[var(--q-action-primary-hover)]"
                >
                  Create account
                </Link>
              </div>
            )}

            <p className="font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase">
              Explore. Experiment. Understand.
            </p>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
