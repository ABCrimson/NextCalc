import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ProfilePage from './page';

vi.mock('./profile-client', () => ({ ProfileClient: () => <h1>profile</h1> }));

describe('ProfilePage', () => {
  it('renders no <main>; the locale layout owns the page landmark', () => {
    const { container } = render(<ProfilePage />);
    expect(container.querySelector('main')).toBeNull();
    expect(container.querySelector('h1')).not.toBeNull();
  });
});
