import { ArrowUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Container } from '../components/layout';
import { scrollToTop } from '../lib/motion';
import { PRIMARY_NAV_ITEMS, QuriosityMark } from './navigation';

export function Footer() {
  return (
    <footer
      className="border-t border-[var(--q-border-subtle)] py-10"
      style={{ paddingInline: 'var(--q-gutter)' }}
    >
      <Container width="content">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 font-display text-base font-medium text-[var(--q-text-primary)]"
            >
              <QuriosityMark />
              <span>Quriosity</span>
            </Link>
            <p className="mt-2 font-sans text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
              Explore. Experiment. Understand.
            </p>
            <p className="mt-1 font-mono text-[11px] text-[var(--q-text-tertiary)]">
              Quantum learning and simulation platform · Single-qubit theory preview live
            </p>
          </div>

          <div className="flex flex-col items-start gap-4 md:items-end">
            <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="font-sans text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)] transition-colors hover:text-[var(--q-coral)]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 font-mono text-[11px] tracking-[0.08em] text-[var(--q-text-tertiary)] uppercase transition-colors hover:text-[var(--q-coral)]"
            >
              <span>Back to top</span>
              <ArrowUp aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </Container>
    </footer>
  );
}
