import { describe, expect, it } from 'vitest';
import { ROLE_HIERARCHY } from '@/lib/auth/roles';

describe('ROLE_HIERARCHY', () => {
  it('ranks USER below MODERATOR below ADMIN', () => {
    expect(ROLE_HIERARCHY).toEqual({ USER: 1, MODERATOR: 2, ADMIN: 3 });
  });
});
