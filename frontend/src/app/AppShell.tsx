import type { ReactNode } from 'react';
import { Container, PageFrame } from '../components/layout';
import { Footer } from './Footer';
import { SiteHeader } from './SiteHeader';

interface AppShellProps {
  children: ReactNode;
  width?: 'content' | 'reading' | 'wide';
  flush?: boolean;
  compact?: boolean;
}

export function AppShell({
  children,
  width = 'content',
  flush = false,
  compact = false,
}: AppShellProps) {
  return (
    <PageFrame>
      <a href="#main-content" className="q-skip-link">
        Skip to content
      </a>

      <SiteHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className={
          flush
            ? 'flex-1 outline-none'
            : compact
              ? 'flex-1 py-4 outline-none sm:py-6'
              : 'flex-1 py-12 outline-none sm:py-16'
        }
        style={flush ? undefined : { paddingInline: 'var(--q-gutter)' }}
      >
        {flush ? children : <Container width={width}>{children}</Container>}
      </main>

      <Footer />
    </PageFrame>
  );
}
