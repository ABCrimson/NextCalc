/**
 * Level -> OKLCH hue: the single source of truth for level colour.
 *
 * `components/profile/level-utils.ts` (badges, XP bars) and `palette.ts` (the
 * level icons) both read it, so every surface agrees. It lives in `lib/`
 * because `lib/level-icons` may not import `components/`.
 */

/**
 * Returns an OKLCH hue value (0-360) for a level, cycling through
 * the full spectrum so each tier has a distinct hue band.
 *
 * L1-10:   0-36   (gray → warm gray)
 * L11-20:  140-160 (green)
 * L21-30:  220-240 (blue)
 * L31-40:  255-270 (indigo)
 * L41-50:  280-300 (purple)
 * L51-60:  295-310 (violet)
 * L61-70:  55-75   (amber)
 * L71-80:  40-55   (orange)
 * L81-90:  15-30   (red)
 * L91-100: full sweep (rainbow)
 * L101:    45 (golden)
 */
export function getLevelHue(level: number): number {
  if (level >= 101) return 45;
  if (level >= 91) return ((level - 91) / 10) * 360; // rainbow sweep
  if (level >= 81) return 15 + ((level - 81) / 10) * 15;
  if (level >= 71) return 40 + ((level - 71) / 10) * 15;
  if (level >= 61) return 55 + ((level - 61) / 10) * 20;
  if (level >= 51) return 295 + ((level - 51) / 10) * 15;
  if (level >= 41) return 280 + ((level - 41) / 10) * 20;
  if (level >= 31) return 255 + ((level - 31) / 10) * 15;
  if (level >= 21) return 220 + ((level - 21) / 10) * 20;
  if (level >= 11) return 140 + ((level - 11) / 10) * 20;
  return (level / 10) * 36;
}
