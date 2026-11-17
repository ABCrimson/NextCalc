/**
 * Native round-trip test for mpfr_string.hpp against the system MPFR.
 *
 * Run from this directory (Linux or WSL with libmpfr-dev and libgmp-dev):
 *   g++ -std=c++20 -Wall -Wextra -Werror mpfr_string.test.cpp -o mpfr_string_test -lmpfr -lgmp
 *   ./mpfr_string_test
 *
 * Exit status 0 means every check passed; each failure prints its case.
 */

#include "mpfr_string.hpp"

#include <cstdio>
#include <string>

namespace {

int failures = 0;

void expect_format(const char* label, mpfr_srcptr value, int base, size_t n_digits,
                   const std::string& expected) {
  const auto actual = nextcalc::format_mpfr(value, base, n_digits);
  if (!actual || *actual != expected) {
    ++failures;
    std::printf("FAIL %s: expected \"%s\", got \"%s\"\n", label, expected.c_str(),
                actual ? actual->c_str() : "<nullopt>");
  }
}

void expect_true(const char* label, bool condition) {
  if (!condition) {
    ++failures;
    std::printf("FAIL %s\n", label);
  }
}

}  // namespace

int main() {
  mpfr_t v;
  mpfr_t back;
  mpfr_init2(v, 256);
  mpfr_init2(back, 256);

  // Published value: pi = 3.14159265358979323846..., rounded to 20 significant digits.
  mpfr_const_pi(v, MPFR_RNDN);
  expect_format("pi, 20 digits", v, 10, 20, "3.1415926535897932385");

  mpfr_set_d(v, 0.5, MPFR_RNDN);
  expect_format("0.5", v, 10, 20, "0.5");

  mpfr_set_d(v, -2.5, MPFR_RNDN);
  expect_format("-2.5", v, 10, 17, "-2.5");

  mpfr_set_ui(v, 1, MPFR_RNDN);
  mpfr_div_ui(v, v, 3, MPFR_RNDN);
  expect_format("1/3, 10 digits", v, 10, 10, "0.3333333333");

  mpfr_set_ui(v, 12345, MPFR_RNDN);
  expect_format("integer 12345", v, 10, 50, "12345");
  expect_format("integer 12345, n=0", v, 10, 0, "12345");

  mpfr_set_str(v, "1e-10", 10, MPFR_RNDN);
  expect_format("1e-10", v, 10, 17, "1e-10");

  mpfr_set_str(v, "0.00125", 10, MPFR_RNDN);
  expect_format("0.00125", v, 10, 17, "0.00125");

  mpfr_set_str(v, "6.02214076e23", 10, MPFR_RNDN);
  expect_format("Avogadro, 9 digits", v, 10, 9, "6.02214076e23");

  // 2^200 is exact at 256 bits; with n=0 MPFR prints enough digits to show it whole.
  mpfr_set_ui_2exp(v, 1, 200, MPFR_RNDN);
  expect_format("2^200, n=0", v, 10, 0,
                "1606938044258990275541962092341162602522202993782792835301376");

  mpfr_set_d(v, 255.5, MPFR_RNDN);
  expect_format("255.5 base 16", v, 16, 10, "ff.8");

  mpfr_set_ui_2exp(v, 1, 160, MPFR_RNDN);
  expect_format("2^160 base 16, 5 digits", v, 16, 5, "1@40");

  mpfr_set_nan(v);
  expect_format("NaN", v, 10, 20, "NaN");
  mpfr_set_inf(v, 1);
  expect_format("+Inf", v, 10, 20, "Infinity");
  mpfr_set_inf(v, -1);
  expect_format("-Inf", v, 10, 20, "-Infinity");
  mpfr_set_zero(v, 1);
  expect_format("+0", v, 10, 20, "0");
  mpfr_set_zero(v, -1);
  expect_format("-0", v, 10, 20, "-0");

  expect_true("invalid base 1 yields nullopt", !nextcalc::format_mpfr(v, 1, 10));
  expect_true("invalid base 63 yields nullopt", !nextcalc::format_mpfr(v, 63, 10));

  // Parse failures are reported instead of silently producing a number.
  expect_true("parse rejects \"abc\"", !nextcalc::parse_mpfr(v, "abc", 10));
  expect_true("parse rejects \"\"", !nextcalc::parse_mpfr(v, "", 10));
  expect_true("parse rejects trailing junk", !nextcalc::parse_mpfr(v, "1.5x", 10));
  expect_true("parse rejects null", !nextcalc::parse_mpfr(v, nullptr, 10));
  expect_true("parse rejects base 1", !nextcalc::parse_mpfr(v, "1", 1));
  expect_true("parse accepts 1.5e3",
              nextcalc::parse_mpfr(v, "1.5e3", 10) && mpfr_cmp_ui(v, 1500) == 0);

  // Every formatted spelling, including the specials, parses back to the same value.
  const char* round_trip[] = {"3.1415926535897932385", "-2.5", "1e-10", "6.02214076e23",
                              "NaN", "Infinity", "-Infinity", "-0"};
  for (const char* text : round_trip) {
    const bool parsed = nextcalc::parse_mpfr(v, text, 10);
    const auto formatted = parsed ? nextcalc::format_mpfr(v, 10, 0) : std::nullopt;
    const bool reparsed = formatted && nextcalc::parse_mpfr(back, formatted->c_str(), 10);
    const bool same = reparsed && (mpfr_nan_p(v) ? mpfr_nan_p(back) != 0
                                                  : mpfr_equal_p(v, back) != 0 &&
                                                        mpfr_signbit(v) == mpfr_signbit(back));
    if (!same) {
      ++failures;
      std::printf("FAIL round trip \"%s\" -> \"%s\"\n", text,
                  formatted ? formatted->c_str() : "<nullopt>");
    }
  }

  mpfr_clear(v);
  mpfr_clear(back);
  mpfr_free_cache();

  if (failures == 0) {
    std::printf("mpfr_string: all checks passed\n");
    return 0;
  }
  std::printf("mpfr_string: %d check(s) failed\n", failures);
  return 1;
}
