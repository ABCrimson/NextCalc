import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Alert, AlertDescription, AlertTitle } from './alert';

describe('Alert', () => {
  it('has no live-region role by default', () => {
    render(<Alert>static</Alert>);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('maps live="assertive" to role=alert and live="polite" to role=status', () => {
    render(
      <>
        <Alert live="assertive">bad</Alert>
        <Alert live="polite">ok</Alert>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('bad');
    expect(screen.getByRole('status')).toHaveTextContent('ok');
  });

  it('lets an explicit role win', () => {
    render(
      <Alert live="polite" role="alert">
        x
      </Alert>,
    );
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('renders the title as a div, not a heading', () => {
    render(
      <Alert>
        <AlertTitle>Title</AlertTitle>
        <AlertDescription>Body</AlertDescription>
      </Alert>,
    );
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText('Title').tagName).toBe('DIV');
  });
});
