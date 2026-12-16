// Theme colors with an opacity. Herdr's themes give `#rgb`, `#rgba`,
// `#rrggbb` or `#rrggbbaa`; a theme color that already has an opacity can't
// take a second one as two more digits, so this multiplies them.

const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu;

// `color` at `alpha` (0 to 1) of its own opacity, as `#rrggbbaa`. Anything
// that isn't a hex color comes back unchanged.
export const withAlpha = (color, alpha) => {
  if (typeof color !== 'string' || !HEX.test(color)) return color;
  const hex = color.slice(1);
  const full =
    hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
  const own = full.length === 8 ? Number.parseInt(full.slice(6), 16) / 255 : 1;
  const value = Math.round(own * Math.min(Math.max(alpha, 0), 1) * 255);
  return `#${full.slice(0, 6)}${value.toString(16).padStart(2, '0')}`;
};
