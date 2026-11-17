/**
 * MPFR/GMP bindings for WebAssembly.
 *
 * Every export carries the `nc_mpfr_` prefix: MPFR reserves the `mpfr_`
 * names (and defines some of them, such as `mpfr_abs` and `mpfr_sgn`, as
 * macros), so an `extern "C"` export of the same name cannot compile.
 *
 * Numbers are heap contexts addressed by pointer. Every operation that
 * produces a number takes the result precision in bits (`prec`) and a
 * rounding code (`rnd`: 0 nearest, 1 toward zero, 2 toward +Inf,
 * 3 toward -Inf) and returns a new context, or nullptr when `prec` or `rnd`
 * is out of range or the context struct cannot be allocated. No state is
 * shared between calls. MPFR allocates the significand through GMP, whose
 * allocator aborts the module when memory runs out.
 */

#include <mpfr.h>
#include <gmp.h>
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#else
// Lets the native syntax check (g++ -fsyntax-only) compile without Emscripten.
#define EMSCRIPTEN_KEEPALIVE __attribute__((used))
#endif
#include <cstdlib>
#include <cstring>
#include <new>
#include <optional>

#include "mpfr_string.hpp"

namespace {

struct MPFRContext {
  mpfr_t value;
};

std::optional<mpfr_rnd_t> to_rounding(int code) {
  switch (code) {
    case 0:
      return MPFR_RNDN;
    case 1:
      return MPFR_RNDZ;
    case 2:
      return MPFR_RNDU;
    case 3:
      return MPFR_RNDD;
    default:
      return std::nullopt;
  }
}

/** A context of `prec` bits holding +0, or nullptr for a bad precision or when the struct cannot be allocated. */
MPFRContext* new_context(mpfr_prec_t prec) {
  if (prec < MPFR_PREC_MIN || prec > MPFR_PREC_MAX) {
    return nullptr;
  }
  auto* ctx = new (std::nothrow) MPFRContext();
  if (ctx == nullptr) {
    return nullptr;
  }
  mpfr_init2(ctx->value, prec);
  mpfr_set_zero(ctx->value, 1);
  return ctx;
}

void free_context(MPFRContext* ctx) {
  mpfr_clear(ctx->value);
  delete ctx;
}

const MPFRContext* as_context(const void* ptr) {
  return static_cast<const MPFRContext*>(ptr);
}

/** Run `op(result, rnd)` on a fresh context of `prec` bits. */
template <typename Op>
void* compute(mpfr_prec_t prec, int rnd, Op op) {
  const auto mode = to_rounding(rnd);
  if (!mode) {
    return nullptr;
  }
  MPFRContext* result = new_context(prec);
  if (result == nullptr) {
    return nullptr;
  }
  op(result->value, *mode);
  return result;
}

}  // namespace

extern "C" {

/** A new context of `prec` bits holding +0. */
EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_init(mpfr_prec_t prec) {
  return new_context(prec);
}

/**
 * Parse `str` in `base` into a new context of `prec` bits, rounding with `rnd`.
 *
 * Returns nullptr when `str` is not a valid number in `base` (the whole
 * string must parse), so the caller can raise an error instead of using a
 * silently wrong value.
 */
EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_from_string(const char* str, int base, mpfr_prec_t prec, int rnd) {
  const auto mode = to_rounding(rnd);
  if (!mode) {
    return nullptr;
  }
  MPFRContext* ctx = new_context(prec);
  if (ctx == nullptr) {
    return nullptr;
  }
  // Same contract as nextcalc::parse_mpfr, with the caller's rounding mode.
  const bool valid_base = base == 0 || (base >= 2 && base <= 62);
  if (str == nullptr || !valid_base || mpfr_set_str(ctx->value, str, base, *mode) != 0) {
    free_context(ctx);
    return nullptr;
  }
  return ctx;
}

/**
 * Convert a context to a malloc'd string the caller frees.
 *
 * Positional or scientific notation with an explicit radix point, and
 * `NaN` / `Infinity` / `-Infinity` for the special values (see
 * mpfr_string.hpp). Returns nullptr for an invalid base or allocation failure.
 */
EMSCRIPTEN_KEEPALIVE
char* nc_mpfr_to_string(void* ptr, int base, size_t n_digits) {
  const auto formatted = nextcalc::format_mpfr(as_context(ptr)->value, base, n_digits);
  if (!formatted) {
    return nullptr;
  }
  char* output = static_cast<char*>(std::malloc(formatted->size() + 1));
  if (output == nullptr) {
    return nullptr;
  }
  std::memcpy(output, formatted->c_str(), formatted->size() + 1);
  return output;
}

/**
 * The value truncated toward zero, as a malloc'd base-10 integer string the
 * caller frees. Exact at any precision (no printing round trip). Returns
 * nullptr for NaN, the infinities, or allocation failure.
 */
EMSCRIPTEN_KEEPALIVE
char* nc_mpfr_trunc_to_string(void* ptr) {
  mpfr_srcptr v = as_context(ptr)->value;
  if (!mpfr_number_p(v)) {
    return nullptr;
  }
  mpz_t z;
  mpz_init(z);
  mpfr_get_z(z, v, MPFR_RNDZ);
  char* out = static_cast<char*>(std::malloc(mpz_sizeinbase(z, 10) + 2));
  if (out != nullptr) {
    mpz_get_str(out, 10, z);
  }
  mpz_clear(z);
  return out;
}

/** Release a context. */
EMSCRIPTEN_KEEPALIVE
void nc_mpfr_free_context(void* ptr) {
  free_context(static_cast<MPFRContext*>(ptr));
}

// Predicates

/** -1, 0 or 1 by the sign of the value; 0 for zero and NaN. */
EMSCRIPTEN_KEEPALIVE
int nc_mpfr_sgn(void* ptr) {
  const int sign = mpfr_sgn(as_context(ptr)->value);
  return (sign > 0) - (sign < 0);
}

/** 1 when the value is an integer (false for NaN and infinities), else 0. */
EMSCRIPTEN_KEEPALIVE
int nc_mpfr_is_integer(void* ptr) {
  return mpfr_integer_p(as_context(ptr)->value) != 0 ? 1 : 0;
}

/** 1 when the value is NaN, else 0. */
EMSCRIPTEN_KEEPALIVE
int nc_mpfr_is_nan(void* ptr) {
  return mpfr_nan_p(as_context(ptr)->value) != 0 ? 1 : 0;
}

// Arithmetic

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_add(void* a, void* b, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) {
    mpfr_add(r, as_context(a)->value, as_context(b)->value, m);
  });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_sub(void* a, void* b, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) {
    mpfr_sub(r, as_context(a)->value, as_context(b)->value, m);
  });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_mul(void* a, void* b, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) {
    mpfr_mul(r, as_context(a)->value, as_context(b)->value, m);
  });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_div(void* a, void* b, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) {
    mpfr_div(r, as_context(a)->value, as_context(b)->value, m);
  });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_pow(void* base, void* exponent, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) {
    mpfr_pow(r, as_context(base)->value, as_context(exponent)->value, m);
  });
}

// Elementary functions

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_sin(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_sin(r, as_context(x)->value, m); });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_cos(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_cos(r, as_context(x)->value, m); });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_tan(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_tan(r, as_context(x)->value, m); });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_exp(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_exp(r, as_context(x)->value, m); });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_log(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_log(r, as_context(x)->value, m); });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_sqrt(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_sqrt(r, as_context(x)->value, m); });
}

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_abs(void* x, mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [&](mpfr_ptr r, mpfr_rnd_t m) { mpfr_abs(r, as_context(x)->value, m); });
}

// Constants

EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_const_pi(mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [](mpfr_ptr r, mpfr_rnd_t m) { mpfr_const_pi(r, m); });
}

/** e = exp(1), correctly rounded in one step (1 is exact at any precision). */
EMSCRIPTEN_KEEPALIVE
void* nc_mpfr_const_e(mpfr_prec_t prec, int rnd) {
  return compute(prec, rnd, [](mpfr_ptr r, mpfr_rnd_t m) {
    mpfr_set_ui(r, 1, MPFR_RNDN);
    mpfr_exp(r, r, m);
  });
}

}  // extern "C"
