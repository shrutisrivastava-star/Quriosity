import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Menu, User } from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Container } from '../components/layout';
import { Button, Popover, useToast } from '../components/ui';
import { useAuth } from '../lib/auth/useAuth';
import { cn } from '../lib/cn';
import { MobileNavigation } from './MobileNavigation';
import { PRIMARY_NAV_ITEMS, QuriosityMark } from './navigation';

export function SiteHeader() {
  const navigate = useNavigate();
  const { isAuthenticated, isInitializing, user, logout } = useAuth();
  const { pushToast } = useToast();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 12;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      pushToast({
        title: 'Signed out',
        description: 'Your session has been closed across tabs.',
        tone: 'info',
      });
      navigate('/auth/login', { replace: true });
    } catch {
      pushToast({
        title: 'Signed out locally',
        description: 'Local access cleared, though server confirmation was unavailable.',
        tone: 'warning',
      });
      navigate('/auth/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-[var(--q-z-header)] border-b transition-colors duration-[var(--q-duration-hover)]',
          scrolled
            ? 'border-[var(--q-border-subtle)] bg-[rgba(4,25,30,0.92)] backdrop-blur-[6px]'
            : 'border-transparent bg-transparent',
        )}
        style={{ paddingInline: 'var(--q-gutter)' }}
      >
        <Container
          width="content"
          className="flex h-[var(--q-header-h)] items-center justify-between gap-4"
        >
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-2.5 font-display text-lg font-medium tracking-[-0.01em] text-[var(--q-text-primary)]"
          >
            <QuriosityMark />
            <span>Quriosity</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-5 lg:flex xl:gap-6">
            {PRIMARY_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'relative whitespace-nowrap py-2 font-sans text-[length:var(--q-text-body-sm)] font-medium transition-colors duration-[var(--q-duration-hover)]',
                    isActive
                      ? 'text-[var(--q-text-primary)] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[2px] after:bg-[var(--q-coral)]'
                      : 'text-[var(--q-text-secondary)] hover:text-[var(--q-text-primary)]',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
            {isAuthenticated && user ? (
              <Popover
                align="end"
                title={user.display_name}
                trigger={
                  <button
                    type="button"
                    aria-label={`Account menu for ${user.display_name}`}
                    className="inline-flex h-[var(--q-control-h-compact)] cursor-pointer items-center gap-2 rounded-[var(--q-radius-small)] border border-[var(--q-border-strong)] bg-[var(--q-surface-raised)] px-2.5 font-sans text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)] transition-colors hover:border-[var(--q-coral)]"
                  >
                    <User
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-[var(--q-sea-green)]"
                    />
                    <span className="max-w-[140px] truncate">{user.display_name}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className="h-3.5 w-3.5 text-[var(--q-text-tertiary)]"
                    />
                  </button>
                }
              >
                <div className="flex flex-col gap-3">
                  <p className="m-0 truncate font-mono text-[11px] text-[var(--q-text-tertiary)]">
                    {user.email}
                  </p>
                  <div className="flex flex-col gap-2 border-t border-[var(--q-border-subtle)] pt-3">
                    <Link
                      to="/workspace"
                      className="inline-flex min-h-[34px] items-center gap-2 rounded-[var(--q-radius-small)] px-2.5 text-[length:var(--q-text-body-sm)] text-[var(--q-text-primary)] transition-colors hover:bg-[var(--q-surface-interactive)]"
                    >
                      <User aria-hidden="true" className="h-4 w-4 text-[var(--q-sea-green)]" />
                      <span>My Workspace</span>
                    </Link>
                    <Button
                      variant="ghost"
                      size="compact"
                      loading={signingOut}
                      loadingLabel="Signing out…"
                      leadingIcon={<LogOut aria-hidden="true" className="h-3.5 w-3.5" />}
                      onClick={() => {
                        void handleSignOut();
                      }}
                      className="justify-start"
                    >
                      Sign out
                    </Button>
                  </div>
                </div>
              </Popover>
            ) : (
              !isInitializing && (
                <>
                  <Link
                    to="/auth/login"
                    className="inline-flex min-h-[var(--q-control-h-compact)] items-center rounded-[var(--q-radius-small)] px-3 font-sans text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-text-secondary)] transition-colors hover:bg-[var(--q-surface-raised)] hover:text-[var(--q-text-primary)]"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/auth/register"
                    className="inline-flex min-h-[var(--q-control-h-compact)] items-center rounded-[var(--q-radius-small)] bg-[var(--q-action-primary-bg)] px-3 font-sans text-[length:var(--q-text-body-sm)] font-medium text-[var(--q-action-primary-fg)] transition-colors hover:bg-[var(--q-action-primary-hover)]"
                  >
                    Create account
                  </Link>
                </>
              )
            )}
          </div>

          <button
            ref={menuButtonRef}
            type="button"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[var(--q-surface-raised)] text-[var(--q-text-primary)] transition-colors hover:border-[var(--q-coral)] hover:text-[var(--q-coral)] lg:hidden"
          >
            <Menu aria-hidden="true" className="h-5 w-5" />
          </button>
        </Container>
      </header>

      <MobileNavigation open={mobileOpen} onOpenChange={setMobileOpen} triggerRef={menuButtonRef} />
    </>
  );
}
