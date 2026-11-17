import { describe, expect, it } from 'vitest';
import { getTierFromRole } from './forum-shared';

describe('getTierFromRole', () => {
  it('gives regular users no icon', () => {
    const badge = getTierFromRole('USER');
    expect(badge.icon).toBeNull();
    expect(badge.label).toBe('Member');
  });

  it('gives moderators and admins distinct non-null icons', () => {
    const moderator = getTierFromRole('MODERATOR');
    const admin = getTierFromRole('ADMIN');
    expect(moderator.icon).not.toBeNull();
    expect(admin.icon).not.toBeNull();
    expect(moderator.icon).not.toBe(admin.icon);
    expect(moderator.label).toBe('Moderator');
    expect(admin.label).toBe('Admin');
  });

  it('treats unknown roles as members', () => {
    expect(getTierFromRole('SOMETHING')).toBe(getTierFromRole('USER'));
  });

  it('carries no glow field', () => {
    for (const role of ['USER', 'MODERATOR', 'ADMIN']) {
      expect('glow' in getTierFromRole(role)).toBe(false);
    }
  });
});
