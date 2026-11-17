/**
 * String conversion between MPFR values and the text the TypeScript layer
 * reads (`parseFloat`, `BigInt`, `isInteger`).
 *
 * `mpfr_get_str` returns bare significand digits with an implicit radix point
 * before the first digit (value = 0.d1d2...dn x base^exp) and spells special
 * values as `@NaN@` / `@Inf@`. `format_mpfr` turns that into ordinary
 * positional or scientific notation and maps the specials to the spellings
 * JavaScript parses (`NaN`, `Infinity`, `-Infinity`), all of which
 * `mpfr_set_str` also reads back for bases up to 16.
 *
 * Header-only so the native round-trip test (mpfr_string.test.cpp) compiles
 * it against the system MPFR without Emscripten.
 */

#pragma once

#include <mpfr.h>

#include <optional>
#include <string>

namespace nextcalc {

/** Largest integer-part length printed positionally when the significand is short. */
inline constexpr mpfr_exp_t kMinPositionalDigits = 21;

/** Values below base^-kSmallExponentLimit switch to scientific notation. */
inline constexpr mpfr_exp_t kSmallExponentLimit = 6;

/**
 * Format `value` in `base` (2..62) with `n_digits` significant digits
 * (0 lets MPFR pick enough digits to round-trip the value).
 *
 * Integers whose magnitude fits in the produced significand are printed
 * positionally (`12345`, never `1.2345e4`), so integer-valued results keep
 * no radix point and no exponent. Trailing fractional zeros are dropped.
 * The exponent marker is `e` for bases up to 10 and `@` above, matching
 * what `mpfr_set_str` accepts.
 *
 * @returns the text, or std::nullopt for an invalid base or an MPFR failure
 */
inline std::optional<std::string> format_mpfr(mpfr_srcptr value, int base, size_t n_digits) {
  if (base < 2 || base > 62) {
    return std::nullopt;
  }
  if (mpfr_nan_p(value)) {
    return std::string("NaN");
  }
  const bool negative = mpfr_signbit(value) != 0;
  if (mpfr_inf_p(value)) {
    return std::string(negative ? "-Infinity" : "Infinity");
  }
  if (mpfr_zero_p(value)) {
    return std::string(negative ? "-0" : "0");
  }

  mpfr_exp_t exp = 0;
  char* raw = mpfr_get_str(nullptr, &exp, base, n_digits, value, MPFR_RNDN);
  if (raw == nullptr) {
    return std::nullopt;
  }
  std::string digits(raw[0] == '-' ? raw + 1 : raw);
  mpfr_free_str(raw);

  // Positional width the requested precision supports, measured before trimming.
  const auto significand_width = static_cast<mpfr_exp_t>(digits.size());
  // The value is non-zero, so at least one digit is not '0'.
  digits.erase(digits.find_last_not_of('0') + 1);
  const auto len = static_cast<mpfr_exp_t>(digits.size());

  std::string out = negative ? "-" : "";
  const mpfr_exp_t max_positional = significand_width > kMinPositionalDigits
                                        ? significand_width
                                        : kMinPositionalDigits;

  if (exp >= 1 && exp <= max_positional) {
    // Radix point after the first `exp` digits; pad an integer with zeros.
    if (exp >= len) {
      out += digits;
      out.append(static_cast<size_t>(exp - len), '0');
    } else {
      out += digits.substr(0, static_cast<size_t>(exp));
      out += '.';
      out += digits.substr(static_cast<size_t>(exp));
    }
    return out;
  }

  if (exp <= 0 && exp > -kSmallExponentLimit) {
    // 0.000ddd: `-exp` zeros between the radix point and the digits.
    out += "0.";
    out.append(static_cast<size_t>(-exp), '0');
    out += digits;
    return out;
  }

  // Scientific: d1.d2...dn x base^(exp - 1).
  out += digits[0];
  if (len > 1) {
    out += '.';
    out += digits.substr(1);
  }
  out += base <= 10 ? 'e' : '@';
  out += std::to_string(static_cast<long long>(exp) - 1);
  return out;
}

/**
 * Parse `text` in `base` (0 for MPFR's prefix detection, or 2..62) into
 * `target`, rounding to nearest.
 *
 * @returns true only when the whole string is a valid number; `target` is
 *          unspecified on failure
 */
inline bool parse_mpfr(mpfr_ptr target, const char* text, int base) {
  if (text == nullptr || base < 0 || base == 1 || base > 62) {
    return false;
  }
  return mpfr_set_str(target, text, base, MPFR_RNDN) == 0;
}

}  // namespace nextcalc
