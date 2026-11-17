import { notFound } from 'next/navigation';
import { describe, expect, it } from 'vitest';
import CatchAllPage from './page';

describe('locale catch-all route', () => {
  it('calls notFound() so the localized 404 renders', () => {
    (CatchAllPage as () => void)();
    expect(notFound).toHaveBeenCalledTimes(1);
  });
});
