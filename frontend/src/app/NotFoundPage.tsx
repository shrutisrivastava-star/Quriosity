import { Stack } from '../components/layout';
import { PageHeading, TextLink } from '../components/ui';

export function NotFoundPage() {
  return (
    <section aria-labelledby="not-found-title" className="q-fade-in max-w-[54ch]">
      <Stack gap={6}>
        <PageHeading
          id="not-found-title"
          eyebrow="404 · Route not found"
          title="Page unavailable"
          lead="This route is not part of the active application foundation."
        />
        <div>
          <TextLink to="/">Return home</TextLink>
        </div>
      </Stack>
    </section>
  );
}
