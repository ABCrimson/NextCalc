'use client';

import {
  BarChart3,
  BookOpen,
  Check,
  Circle,
  Copy,
  FunctionSquare,
  Grid3x3,
  Infinity as InfinityIcon,
  Search,
  Triangle,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { type Messages, useTranslations } from 'next-intl';
import type { ComponentType } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MathRenderer } from '@/components/ui/math-renderer';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Union of all formula category identifiers.
 * Used as branded discriminant for category-specific styling.
 */
type FormulaCategory =
  | 'algebra'
  | 'trigonometry'
  | 'calculus'
  | 'linear-algebra'
  | 'statistics'
  | 'physics'
  | 'geometry';

/**
 * A single formula entry in the library. The visible name and description live
 * in the message catalogue under `formulas.items.<id>.{name,description}`.
 */
interface FormulaEntry {
  /** Stable unique ID (React key, clipboard anchor and message key under formulas.items) */
  id: keyof Messages['formulas']['items'];
  /** LaTeX string for KaTeX rendering */
  latex: string;
  /** Plain-text expression for clipboard copy */
  expression: string;
  /** Category this formula belongs to */
  category: FormulaCategory;
  /** Optional English search aliases, matched in addition to the translated name, description and category */
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Formula Data
// ---------------------------------------------------------------------------

const FORMULAS: FormulaEntry[] = [
  // --- Algebra ---------------------------------------------------------------
  {
    id: 'quadratic-formula',
    latex: 'x = \\dfrac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    expression: 'x = (-b ± sqrt(b² - 4ac)) / (2a)',
    category: 'algebra',
    tags: ['quadratic', 'roots', 'discriminant'],
  },
  {
    id: 'binomial-theorem',
    latex: '(x+y)^n = \\sum_{k=0}^{n} \\binom{n}{k} x^{n-k} y^k',
    expression: '(x + y)^n = Σ C(n,k) x^(n-k) y^k',
    category: 'algebra',
    tags: ['expansion', 'combinatorics', 'Pascal'],
  },
  {
    id: 'geometric-series',
    latex: 'S_n = a \\cdot \\dfrac{1 - r^n}{1 - r}, \\quad r \\neq 1',
    expression: 'S_n = a(1 - r^n) / (1 - r)',
    category: 'algebra',
    tags: ['series', 'sum', 'ratio'],
  },
  {
    id: 'arithmetic-series',
    latex: 'S_n = \\dfrac{n}{2}(a_1 + a_n)',
    expression: 'S_n = n(a₁ + aₙ) / 2',
    category: 'algebra',
    tags: ['series', 'sum', 'arithmetic'],
  },
  {
    id: 'difference-of-squares',
    latex: 'a^2 - b^2 = (a+b)(a-b)',
    expression: 'a² - b² = (a+b)(a-b)',
    category: 'algebra',
    tags: ['factorisation', 'identity'],
  },
  {
    id: 'logarithm-change-base',
    latex: '\\log_b a = \\dfrac{\\log_c a}{\\log_c b}',
    expression: 'log_b(a) = log(a) / log(b)',
    category: 'algebra',
    tags: ['logarithm', 'base'],
  },
  {
    id: 'exponent-product',
    latex: 'a^m \\cdot a^n = a^{m+n}',
    expression: 'a^m · a^n = a^(m+n)',
    category: 'algebra',
    tags: ['exponents', 'product'],
  },
  {
    id: 'perfect-square-trinomial',
    latex: '(a \\pm b)^2 = a^2 \\pm 2ab + b^2',
    expression: '(a ± b)² = a² ± 2ab + b²',
    category: 'algebra',
    tags: ['factorisation', 'square', 'identity'],
  },
  {
    id: 'sum-of-cubes',
    latex: 'a^3 \\pm b^3 = (a \\pm b)(a^2 \\mp ab + b^2)',
    expression: 'a³ ± b³ = (a ± b)(a² ∓ ab + b²)',
    category: 'algebra',
    tags: ['factorisation', 'cubes'],
  },
  {
    id: 'infinite-geometric-series',
    latex: 'S = \\dfrac{a}{1 - r}, \\quad |r| < 1',
    expression: 'S = a / (1 - r), |r| < 1',
    category: 'algebra',
    tags: ['series', 'infinite', 'convergence'],
  },

  // --- Trigonometry ----------------------------------------------------------
  {
    id: 'pythagorean-identity',
    latex: '\\sin^2\\theta + \\cos^2\\theta = 1',
    expression: 'sin²θ + cos²θ = 1',
    category: 'trigonometry',
    tags: ['identity', 'pythagorean'],
  },
  {
    id: 'double-angle-sin',
    latex: '\\sin 2\\theta = 2\\sin\\theta\\cos\\theta',
    expression: 'sin(2θ) = 2 sin(θ) cos(θ)',
    category: 'trigonometry',
    tags: ['double angle', 'identity'],
  },
  {
    id: 'double-angle-cos',
    latex: '\\cos 2\\theta = \\cos^2\\theta - \\sin^2\\theta = 1 - 2\\sin^2\\theta',
    expression: 'cos(2θ) = cos²θ - sin²θ = 1 - 2sin²θ',
    category: 'trigonometry',
    tags: ['double angle', 'identity'],
  },
  {
    id: 'law-of-cosines',
    latex: 'c^2 = a^2 + b^2 - 2ab\\cos C',
    expression: 'c² = a² + b² - 2ab cos(C)',
    category: 'trigonometry',
    tags: ['triangle', 'law of cosines'],
  },
  {
    id: 'law-of-sines',
    latex: '\\dfrac{a}{\\sin A} = \\dfrac{b}{\\sin B} = \\dfrac{c}{\\sin C}',
    expression: 'a/sin(A) = b/sin(B) = c/sin(C)',
    category: 'trigonometry',
    tags: ['triangle', 'law of sines'],
  },
  {
    id: 'angle-addition-sin',
    latex: '\\sin(\\alpha \\pm \\beta) = \\sin\\alpha\\cos\\beta \\pm \\cos\\alpha\\sin\\beta',
    expression: 'sin(α ± β) = sin(α)cos(β) ± cos(α)sin(β)',
    category: 'trigonometry',
    tags: ['angle addition', 'identity'],
  },
  {
    id: 'product-to-sum',
    latex: '\\sin A \\cos B = \\tfrac{1}{2}[\\sin(A+B)+\\sin(A-B)]',
    expression: 'sin(A)cos(B) = [sin(A+B) + sin(A-B)] / 2',
    category: 'trigonometry',
    tags: ['product to sum', 'identity'],
  },
  {
    id: 'euler-formula',
    latex: 'e^{i\\theta} = \\cos\\theta + i\\sin\\theta',
    expression: 'e^(iθ) = cos(θ) + i·sin(θ)',
    category: 'trigonometry',
    tags: ['complex', 'Euler', 'exponential'],
  },
  {
    id: 'half-angle-sin',
    latex:
      '\\sin\\tfrac{\\theta}{2} = \\pm\\sqrt{\\tfrac{1-\\cos\\theta}{2}}, \\quad \\cos\\tfrac{\\theta}{2} = \\pm\\sqrt{\\tfrac{1+\\cos\\theta}{2}}',
    expression: 'sin(θ/2) = ±√((1-cos θ)/2), cos(θ/2) = ±√((1+cos θ)/2)',
    category: 'trigonometry',
    tags: ['half angle', 'identity'],
  },
  {
    id: 'sum-to-product',
    latex: '\\sin A + \\sin B = 2\\sin\\!\\tfrac{A+B}{2}\\cos\\!\\tfrac{A-B}{2}',
    expression: 'sin(A) + sin(B) = 2 sin((A+B)/2) cos((A-B)/2)',
    category: 'trigonometry',
    tags: ['sum to product', 'identity'],
  },

  // --- Calculus -------------------------------------------------------------
  {
    id: 'power-rule',
    latex: '\\dfrac{d}{dx}\\,x^n = n x^{n-1}',
    expression: 'd/dx [x^n] = n·x^(n-1)',
    category: 'calculus',
    tags: ['differentiation', 'derivative'],
  },
  {
    id: 'chain-rule',
    latex: "\\dfrac{d}{dx}[f(g(x))] = f'(g(x))\\,g'(x)",
    expression: "d/dx [f(g(x))] = f'(g(x)) · g'(x)",
    category: 'calculus',
    tags: ['differentiation', 'composite'],
  },
  {
    id: 'product-rule',
    latex: "\\dfrac{d}{dx}[u\\,v] = u'v + u\\,v'",
    expression: "d/dx [u·v] = u'·v + u·v'",
    category: 'calculus',
    tags: ['differentiation', 'product'],
  },
  {
    id: 'integration-by-parts',
    latex: '\\int u\\,dv = uv - \\int v\\,du',
    expression: '∫ u dv = u·v - ∫ v du',
    category: 'calculus',
    tags: ['integration', 'product'],
  },
  {
    id: 'fundamental-theorem',
    latex: '\\dfrac{d}{dx}\\int_a^x f(t)\\,dt = f(x)',
    expression: 'd/dx ∫_a^x f(t) dt = f(x)',
    category: 'calculus',
    tags: ['integral', 'derivative', 'FTC'],
  },
  {
    id: 'taylor-series',
    latex: 'f(x) = \\sum_{n=0}^{\\infty} \\dfrac{f^{(n)}(a)}{n!}(x-a)^n',
    expression: 'f(x) = Σ f^(n)(a)/n! · (x-a)^n',
    category: 'calculus',
    tags: ['series', 'approximation', 'Taylor', 'Maclaurin'],
  },
  {
    id: 'lhopital-rule',
    latex: "\\lim_{x \\to c}\\frac{f(x)}{g(x)} = \\lim_{x \\to c}\\frac{f'(x)}{g'(x)}",
    expression: "lim f(x)/g(x) = lim f'(x)/g'(x)  [0/0 or ∞/∞ forms]",
    category: 'calculus',
    tags: ["L'Hôpital", 'limits', 'indeterminate'],
  },
  {
    id: 'gaussian-integral',
    latex: '\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
    expression: '∫_{-∞}^{∞} e^(-x²) dx = √π',
    category: 'calculus',
    tags: ['Gaussian', 'integral', 'probability'],
  },
  {
    id: 'u-substitution',
    latex: "\\int f(g(x))\\,g'(x)\\,dx = \\int f(u)\\,du,\\quad u = g(x)",
    expression: "∫ f(g(x)) g'(x) dx = ∫ f(u) du",
    category: 'calculus',
    tags: ['integration', 'substitution'],
  },
  {
    id: 'epsilon-delta',
    latex:
      '\\lim_{x \\to a} f(x) = L \\iff \\forall\\varepsilon>0\\,\\exists\\delta>0:\\,0<|x-a|<\\delta\\Rightarrow|f(x)-L|<\\varepsilon',
    expression: 'lim f(x) = L iff for all ε>0 ∃δ>0: 0<|x-a|<δ → |f(x)-L|<ε',
    category: 'calculus',
    tags: ['limits', 'epsilon-delta', 'formal definition'],
  },

  // --- Linear Algebra -------------------------------------------------------
  {
    id: 'matrix-determinant-2x2',
    latex: '\\det\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix} = ad - bc',
    expression: 'det([[a,b],[c,d]]) = ad - bc',
    category: 'linear-algebra',
    tags: ['determinant', 'matrix'],
  },
  {
    id: 'matrix-inverse-2x2',
    latex: 'A^{-1} = \\dfrac{1}{ad-bc}\\begin{pmatrix}d&-b\\\\-c&a\\end{pmatrix}',
    expression: 'A^(-1) = 1/(ad-bc) · [[d,-b],[-c,a]]',
    category: 'linear-algebra',
    tags: ['inverse', 'matrix'],
  },
  {
    id: 'eigenvalue-equation',
    latex: 'A\\mathbf{v} = \\lambda\\mathbf{v}',
    expression: 'A·v = λ·v',
    category: 'linear-algebra',
    tags: ['eigenvalue', 'eigenvector'],
  },
  {
    id: 'characteristic-polynomial',
    latex: '\\det(A - \\lambda I) = 0',
    expression: 'det(A - λI) = 0',
    category: 'linear-algebra',
    tags: ['eigenvalue', 'characteristic polynomial'],
  },
  {
    id: 'dot-product',
    latex:
      '\\mathbf{a}\\cdot\\mathbf{b} = \\sum_{i} a_i b_i = |\\mathbf{a}||\\mathbf{b}|\\cos\\theta',
    expression: 'a·b = Σ aᵢbᵢ = |a||b| cos(θ)',
    category: 'linear-algebra',
    tags: ['dot product', 'vectors'],
  },
  {
    id: 'cross-product',
    latex: '|\\mathbf{a}\\times\\mathbf{b}| = |\\mathbf{a}||\\mathbf{b}|\\sin\\theta',
    expression: '|a × b| = |a| |b| sin(θ)',
    category: 'linear-algebra',
    tags: ['cross product', 'vectors'],
  },
  {
    id: 'gram-schmidt',
    latex:
      '\\text{proj}_{\\mathbf{v}}\\mathbf{u} = \\dfrac{\\mathbf{u}\\cdot\\mathbf{v}}{\\mathbf{v}\\cdot\\mathbf{v}}\\mathbf{v}',
    expression: 'proj_v(u) = (u·v / v·v) · v',
    category: 'linear-algebra',
    tags: ['projection', 'orthogonalisation', 'Gram-Schmidt'],
  },
  {
    id: 'matrix-product',
    latex: '(AB)_{ij} = \\sum_{k} A_{ik} B_{kj}',
    expression: '(AB)_ij = Σ_k A_ik · B_kj',
    category: 'linear-algebra',
    tags: ['matrix', 'multiplication'],
  },
  {
    id: 'trace',
    latex: '\\text{tr}(A) = \\sum_i A_{ii} = \\sum_i \\lambda_i',
    expression: 'tr(A) = Σ A_ii = Σ λᵢ',
    category: 'linear-algebra',
    tags: ['trace', 'eigenvalue'],
  },
  {
    id: 'rank-nullity',
    latex: '\\text{rank}(A) + \\text{nullity}(A) = n',
    expression: 'rank(A) + nullity(A) = n',
    category: 'linear-algebra',
    tags: ['rank', 'nullity'],
  },

  // --- Statistics ------------------------------------------------------------
  {
    id: 'mean',
    latex: '\\bar{x} = \\dfrac{1}{n}\\sum_{i=1}^{n} x_i',
    expression: 'x̄ = (1/n) Σ xᵢ',
    category: 'statistics',
    tags: ['mean', 'average', 'descriptive'],
  },
  {
    id: 'variance',
    latex: 's^2 = \\dfrac{1}{n-1}\\sum_{i=1}^{n}(x_i - \\bar{x})^2',
    expression: 's² = Σ(xᵢ - x̄)² / (n-1)',
    category: 'statistics',
    tags: ['variance', 'spread', 'Bessel'],
  },
  {
    id: 'standard-deviation',
    latex: 's = \\sqrt{\\dfrac{1}{n-1}\\sum_{i=1}^{n}(x_i - \\bar{x})^2}',
    expression: 's = √(Σ(xᵢ - x̄)² / (n-1))',
    category: 'statistics',
    tags: ['standard deviation', 'spread'],
  },
  {
    id: 'normal-distribution',
    latex:
      'f(x) = \\dfrac{1}{\\sigma\\sqrt{2\\pi}}\\exp\\!\\left(-\\dfrac{(x-\\mu)^2}{2\\sigma^2}\\right)',
    expression: 'f(x) = 1/(σ√(2π)) · exp(-(x-μ)² / (2σ²))',
    category: 'statistics',
    tags: ['normal distribution', 'Gaussian', 'PDF'],
  },
  {
    id: 'bayes-theorem',
    latex: 'P(H|E) = \\dfrac{P(E|H)\\,P(H)}{P(E)}',
    expression: 'P(H|E) = P(E|H) P(H) / P(E)',
    category: 'statistics',
    tags: ['Bayes', 'conditional probability', 'posterior'],
  },
  {
    id: 'correlation-coefficient',
    latex:
      'r = \\dfrac{\\sum(x_i-\\bar{x})(y_i-\\bar{y})}{\\sqrt{\\sum(x_i-\\bar{x})^2\\sum(y_i-\\bar{y})^2}}',
    expression: 'r = Σ(xᵢ-x̄)(yᵢ-ȳ) / √(Σ(xᵢ-x̄)² Σ(yᵢ-ȳ)²)',
    category: 'statistics',
    tags: ['correlation', 'Pearson', 'regression'],
  },
  {
    id: 'binomial-distribution',
    latex: 'P(X=k) = \\binom{n}{k}p^k(1-p)^{n-k}',
    expression: 'P(X=k) = C(n,k) p^k (1-p)^(n-k)',
    category: 'statistics',
    tags: ['binomial', 'PMF', 'discrete'],
  },
  {
    id: 'central-limit-theorem',
    latex:
      '\\bar{X} \\xrightarrow{d} N\\!\\left(\\mu,\\,\\dfrac{\\sigma^2}{n}\\right) \\text{ as } n\\to\\infty',
    expression: 'X̄ → N(μ, σ²/n) as n → ∞',
    category: 'statistics',
    tags: ['CLT', 'sampling distribution'],
  },
  {
    id: 'confidence-interval',
    latex: '\\bar{x} \\pm z_{\\alpha/2}\\dfrac{s}{\\sqrt{n}}',
    expression: 'CI = x̄ ± z_(α/2) · s/√n',
    category: 'statistics',
    tags: ['confidence interval', 'estimation'],
  },
  {
    id: 'poisson-distribution',
    latex: 'P(X=k) = \\dfrac{\\lambda^k e^{-\\lambda}}{k!}',
    expression: 'P(X=k) = λ^k e^(-λ) / k!',
    category: 'statistics',
    tags: ['Poisson', 'PMF', 'rate'],
  },

  // --- Physics ---------------------------------------------------------------
  {
    id: 'newtons-second-law',
    latex: '\\mathbf{F} = m\\mathbf{a}',
    expression: 'F = m·a',
    category: 'physics',
    tags: ['Newton', 'force', 'mechanics'],
  },
  {
    id: 'kinetic-energy',
    latex: 'K = \\dfrac{1}{2}mv^2',
    expression: 'K = (1/2) m v²',
    category: 'physics',
    tags: ['energy', 'kinetic', 'mechanics'],
  },
  {
    id: 'coulombs-law',
    latex: 'F = k_e\\dfrac{q_1 q_2}{r^2}',
    expression: 'F = k_e q₁ q₂ / r²',
    category: 'physics',
    tags: ['Coulomb', 'electrostatics', 'charge'],
  },
  {
    id: 'schrodinger-equation',
    latex: 'i\\hbar\\dfrac{\\partial\\psi}{\\partial t} = \\hat{H}\\psi',
    expression: 'iℏ ∂ψ/∂t = H·ψ',
    category: 'physics',
    tags: ['quantum mechanics', 'Schrödinger', 'wave function'],
  },
  {
    id: 'mass-energy-equivalence',
    latex: 'E = mc^2',
    expression: 'E = m·c²',
    category: 'physics',
    tags: ['relativity', 'Einstein', 'energy'],
  },
  {
    id: 'gravitational-force',
    latex: 'F = G\\dfrac{m_1 m_2}{r^2}',
    expression: 'F = G m₁ m₂ / r²',
    category: 'physics',
    tags: ['gravity', 'Newton', 'force'],
  },
  {
    id: 'maxwell-faraday',
    latex: '\\mathcal{E} = -\\dfrac{d\\Phi_B}{dt}',
    expression: 'EMF = -dΦ_B/dt',
    category: 'physics',
    tags: ['electromagnetism', 'Faraday', 'Maxwell'],
  },
  {
    id: 'ideal-gas-law',
    latex: 'PV = nRT',
    expression: 'P·V = n·R·T',
    category: 'physics',
    tags: ['thermodynamics', 'gas', 'pressure'],
  },
  {
    id: 'wave-equation',
    latex: 'v = f\\lambda',
    expression: 'v = f · λ',
    category: 'physics',
    tags: ['wave', 'frequency', 'wavelength'],
  },
  {
    id: 'de-broglie',
    latex: '\\lambda = \\dfrac{h}{p}',
    expression: 'λ = h / p',
    category: 'physics',
    tags: ['quantum mechanics', 'de Broglie', 'wave-particle duality'],
  },

  // --- Geometry -------------------------------------------------------------
  {
    id: 'pythagorean-theorem',
    latex: 'a^2 + b^2 = c^2',
    expression: 'a² + b² = c²',
    category: 'geometry',
    tags: ['right triangle', 'Pythagoras'],
  },
  {
    id: 'circle-area',
    latex: 'A = \\pi r^2',
    expression: 'A = π · r²',
    category: 'geometry',
    tags: ['circle', 'area'],
  },
  {
    id: 'circle-circumference',
    latex: 'C = 2\\pi r = \\pi d',
    expression: 'C = 2π·r = π·d',
    category: 'geometry',
    tags: ['circle', 'perimeter'],
  },
  {
    id: 'sphere-volume',
    latex: 'V = \\dfrac{4}{3}\\pi r^3',
    expression: 'V = (4/3) π r³',
    category: 'geometry',
    tags: ['sphere', 'volume'],
  },
  {
    id: 'sphere-surface',
    latex: 'S = 4\\pi r^2',
    expression: 'S = 4π·r²',
    category: 'geometry',
    tags: ['sphere', 'surface area'],
  },
  {
    id: 'heron-formula',
    latex: 'A = \\sqrt{s(s-a)(s-b)(s-c)},\\quad s=\\tfrac{a+b+c}{2}',
    expression: 'A = √(s(s-a)(s-b)(s-c)), s = (a+b+c)/2',
    category: 'geometry',
    tags: ['triangle', 'area', 'Heron'],
  },
  {
    id: 'cylinder-volume',
    latex: 'V = \\pi r^2 h',
    expression: 'V = π r² h',
    category: 'geometry',
    tags: ['cylinder', 'volume'],
  },
  {
    id: 'cone-volume',
    latex: 'V = \\dfrac{1}{3}\\pi r^2 h',
    expression: 'V = (1/3) π r² h',
    category: 'geometry',
    tags: ['cone', 'volume'],
  },
  {
    id: 'distance-formula',
    latex: 'd = \\sqrt{(x_2-x_1)^2 + (y_2-y_1)^2}',
    expression: 'd = √((x₂-x₁)² + (y₂-y₁)²)',
    category: 'geometry',
    tags: ['distance', 'Euclidean'],
  },
  {
    id: 'ellipse-area',
    latex: 'A = \\pi a b',
    expression: 'A = π·a·b',
    category: 'geometry',
    tags: ['ellipse', 'area'],
  },
];

// ---------------------------------------------------------------------------
// Category Metadata
// ---------------------------------------------------------------------------

interface CategoryMeta {
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  gradient: string;
  border: string;
  chip: string;
  glow: string;
  text: string;
}

const CATEGORY_META: Record<FormulaCategory, CategoryMeta> = {
  algebra: {
    icon: FunctionSquare,
    gradient: 'from-blue-950/40 to-blue-900/40',
    border: 'border-blue-500/40 hover:border-blue-400/60',
    chip: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.6231_0.188_259.81_/_0.3)]',
    text: 'text-blue-300',
  },
  trigonometry: {
    icon: Triangle,
    gradient: 'from-purple-950/40 to-purple-900/40',
    border: 'border-purple-500/40 hover:border-purple-400/60',
    chip: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.6268_0.2325_303.9_/_0.3)]',
    text: 'text-purple-300',
  },
  calculus: {
    icon: InfinityIcon,
    gradient: 'from-emerald-950/40 to-emerald-900/40',
    border: 'border-emerald-500/40 hover:border-emerald-400/60',
    chip: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.6959_0.1491_162.48_/_0.3)]',
    text: 'text-emerald-300',
  },
  'linear-algebra': {
    icon: Grid3x3,
    gradient: 'from-amber-950/40 to-amber-900/40',
    border: 'border-amber-500/40 hover:border-amber-400/60',
    chip: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.7686_0.1647_70.08_/_0.3)]',
    text: 'text-amber-300',
  },
  statistics: {
    icon: BarChart3,
    gradient: 'from-cyan-950/40 to-cyan-900/40',
    border: 'border-cyan-500/40 hover:border-cyan-400/60',
    chip: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.7148_0.1257_215.22_/_0.3)]',
    text: 'text-cyan-300',
  },
  physics: {
    icon: Zap,
    gradient: 'from-rose-950/40 to-rose-900/40',
    border: 'border-rose-500/40 hover:border-rose-400/60',
    chip: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.645_0.2154_16.44_/_0.3)]',
    text: 'text-rose-300',
  },
  geometry: {
    icon: Circle,
    gradient: 'from-orange-950/40 to-orange-900/40',
    border: 'border-orange-500/40 hover:border-orange-400/60',
    chip: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
    glow: 'hover:shadow-[0_0_24px_oklch(0.7049_0.1867_47.6_/_0.3)]',
    text: 'text-orange-300',
  },
} satisfies Record<FormulaCategory, CategoryMeta>;

const ALL_CATEGORIES: FormulaCategory[] = [
  'algebra',
  'trigonometry',
  'calculus',
  'linear-algebra',
  'statistics',
  'physics',
  'geometry',
];

// ---------------------------------------------------------------------------
// FormulaCard sub-component
// ---------------------------------------------------------------------------

interface FormulaCardProps {
  formula: FormulaEntry;
  index: number;
}

function FormulaCard({ formula, index }: FormulaCardProps) {
  const t = useTranslations('formulas');
  const name = t(`items.${formula.id}.name`);
  const description = t(`items.${formula.id}.description`);
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meta = CATEGORY_META[formula.category];
  const CategoryIcon = meta.icon;

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(formula.expression);
      setCopied(true);
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        setCopied(false);
        timeoutRef.current = null;
      }, 2000);
    } catch {
      // Clipboard API not available; silent fail
    }
  }, [formula.expression]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return (
    <m.article
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.96 }}
      transition={{
        duration: 0.28,
        delay: Math.min(index * 0.04, 0.32),
        ease: 'easeOut',
      }}
      className={cn(
        'group relative flex flex-col gap-3 p-5 rounded-xl border transition-all duration-300 overflow-hidden cursor-pointer',
        `bg-linear-to-br/oklab ${meta.gradient}`,
        meta.border,
        meta.glow,
        'shadow-[0_2px_8px_oklch(0_0_0_/_0.25)]',
      )}
      onClick={handleCopy}
      role="button"
      tabIndex={0}
      aria-label={t('ui.cardAria', { name, description })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void handleCopy();
        }
      }}
    >
      {/* Top row: category chip + copy icon */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border',
            meta.chip,
          )}
          aria-hidden="true"
        >
          <CategoryIcon className="size-3" aria-hidden="true" />
          {t(`categories.${formula.category}`)}
        </span>

        <m.div
          aria-hidden="true"
          initial={false}
          animate={{ scale: copied ? 1.15 : 1 }}
          className={cn(
            'shrink-0 flex items-center justify-center size-7 rounded-lg transition-colors duration-200',
            copied
              ? 'bg-emerald-500/20 text-emerald-400'
              : 'bg-muted/20 text-muted-foreground group-hover:text-foreground group-hover:bg-muted/40',
          )}
        >
          {copied ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : (
            <Copy className="size-3.5" aria-hidden="true" />
          )}
        </m.div>
      </div>

      {/* Formula name */}
      <h3 className={cn('text-sm font-semibold leading-tight', meta.text)}>{name}</h3>

      {/* KaTeX rendered formula */}
      <div
        className="rounded-lg bg-background/40 backdrop-blur-sm border border-border/30 px-3 py-3 overflow-x-auto"
        aria-hidden="true"
      >
        <MathRenderer
          expression={formula.latex}
          displayMode
          className="text-base pointer-events-none select-none"
          ariaLabel={name}
        />
      </div>

      {/* Description */}
      <p className="text-xs text-foreground/70 leading-relaxed line-clamp-2">{description}</p>

      {/* Copied feedback overlay */}
      <AnimatePresence>
        {copied && (
          <m.div
            key="copied-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 flex items-center justify-center bg-emerald-950/60 backdrop-blur-sm rounded-xl pointer-events-none"
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="flex items-center gap-2 px-4 py-2 bg-emerald-900/80 border border-emerald-500/40 rounded-full text-emerald-300 text-sm font-medium">
              <Check className="size-4" aria-hidden="true" />
              {t('ui.copied')}
            </span>
          </m.div>
        )}
      </AnimatePresence>
    </m.article>
  );
}

// ---------------------------------------------------------------------------
// Main Page Component
// ---------------------------------------------------------------------------

/**
 * Formula Library Page
 *
 * A searchable, filterable reference library of 60+ mathematical and physics
 * formulas rendered with KaTeX. Each card is clickable to copy the plain-text
 * expression to the clipboard.
 *
 * Features:
 * - Full-text search across name, description, and tags
 * - Category chip filters (multi-select)
 * - Animated card grid: cards fade and slide in and out via AnimatePresence
 * - KaTeX LaTeX rendering via MathRenderer component
 * - Clipboard copy with visual feedback
 * - Keyboard accessible (Tab + Enter/Space to copy)
 * - Responsive: 1 col mobile → 2 col tablet → 3 col desktop
 * - Respects prefers-reduced-motion
 *
 * Accessibility:
 * - All interactive elements have ARIA labels
 * - role="status" live region announces result counts
 * - Keyboard navigation for category chips and formula cards
 * - Focus rings on all interactive elements
 * - Screen-reader-only copy state announcements
 */
export default function FormulasPage() {
  const t = useTranslations('formulas');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategories, setActiveCategories] = useState<FormulaCategory[]>([]);

  const toggleCategory = useCallback((cat: FormulaCategory) => {
    setActiveCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  }, []);

  const clearFilters = useCallback(() => {
    setSearchQuery('');
    setActiveCategories([]);
  }, []);

  const hasActiveFilters = searchQuery.length > 0 || activeCategories.length > 0;

  const filteredFormulas = useMemo(() => {
    const query = searchQuery.toLowerCase().trim();
    return FORMULAS.filter((formula) => {
      // Category filter
      if (activeCategories.length > 0 && !activeCategories.includes(formula.category)) {
        return false;
      }
      // Text search
      if (query) {
        const haystack = [
          t(`items.${formula.id}.name`),
          t(`items.${formula.id}.description`),
          t(`categories.${formula.category}`),
          ...(formula.tags ?? []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(query);
      }
      return true;
    });
  }, [searchQuery, activeCategories, t]);

  // Group filtered formulas by category for the count summary
  const countByCategory = useMemo(() => {
    const counts: Partial<Record<FormulaCategory, number>> = {};
    for (const f of filteredFormulas) {
      counts[f.category] = (counts[f.category] ?? 0) + 1;
    }
    return counts;
  }, [filteredFormulas]);

  return (
    <div className="min-h-screen">
      {/* ------------------------------------------------------------------ */}
      {/* Hero                                                                */}
      {/* ------------------------------------------------------------------ */}
      <section className="relative overflow-hidden py-14 px-4">
        {/* Decorative background blobs */}
        <div
          className="absolute inset-0 -z-10 pointer-events-none overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute top-12 left-8 size-80 bg-blue-500/5 rounded-full blur-3xl animate-pulse" />
          <div
            className="absolute bottom-8 right-12 size-96 bg-purple-500/5 rounded-full blur-3xl animate-pulse"
            style={{ animationDelay: '1.2s' }}
          />
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-emerald-500/3 rounded-full blur-3xl animate-pulse"
            style={{ animationDelay: '2.4s' }}
          />
        </div>

        <div className="max-w-7xl mx-auto text-center">
          <m.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            {/* Badge */}
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary border border-primary/20 mb-6">
              <BookOpen className="size-4" aria-hidden="true" />
              <span className="text-sm font-medium">{t('ui.badge')}</span>
            </div>

            <h1 className="text-5xl md:text-6xl font-bold mb-5 bg-linear-to-r/oklab from-blue-400 via-purple-400 to-emerald-400 bg-clip-text text-transparent">
              {t('ui.title')}
            </h1>

            <p className="text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed mb-8">
              {t('ui.subtitle', { count: FORMULAS.length, categories: ALL_CATEGORIES.length })}
            </p>

            {/* Category highlight pills */}
            <div
              className="flex flex-wrap items-center justify-center gap-3 text-sm"
              aria-hidden="true"
            >
              {ALL_CATEGORIES.map((cat) => {
                const meta = CATEGORY_META[cat];
                const Icon = meta.icon;
                return (
                  <span
                    key={cat}
                    className={cn(
                      'flex items-center gap-1.5 px-3 py-1.5 rounded-full border',
                      meta.chip,
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {t(`categories.${cat}`)}
                  </span>
                );
              })}
            </div>
          </m.div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Filters + Grid                                                       */}
      {/* ------------------------------------------------------------------ */}
      <section className="max-w-7xl mx-auto px-4 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Sidebar filters */}
          <aside className="lg:col-span-1" aria-label={t('ui.filtersAria')}>
            <div className="sticky top-24 flex flex-col gap-4 p-5 rounded-xl border border-border bg-card/50 backdrop-blur-sm">
              {/* Header */}
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">{t('ui.filters')}</h2>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    aria-label={t('ui.clearAllAria')}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                    {t('ui.clearAll')}
                  </button>
                )}
              </div>

              {/* Search input */}
              <div>
                <label htmlFor="formula-search" className="sr-only">
                  {t('ui.searchLabel')}
                </label>
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="formula-search"
                    type="search"
                    placeholder={t('ui.searchPlaceholder')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className={cn(
                      'w-full pl-9 pr-9 py-2 rounded-lg border border-border bg-background text-sm text-foreground',
                      'placeholder:text-muted-foreground',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                      'transition-colors',
                    )}
                    aria-label={t('ui.searchAria')}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-ring rounded"
                      aria-label={t('ui.clearSearch')}
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Category filter chips */}
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wider">
                  {t('ui.categories')}
                </p>
                <div className="flex flex-col gap-1.5">
                  {ALL_CATEGORIES.map((cat) => {
                    const meta = CATEGORY_META[cat];
                    const Icon = meta.icon;
                    const isActive = activeCategories.includes(cat);
                    const count = countByCategory[cat] ?? 0;
                    return (
                      <button
                        type="button"
                        key={cat}
                        onClick={() => toggleCategory(cat)}
                        aria-pressed={isActive}
                        aria-label={t(isActive ? 'ui.filterByActive' : 'ui.filterBy', {
                          category: t(`categories.${cat}`),
                        })}
                        className={cn(
                          'flex items-center justify-between w-full px-3 py-2 rounded-lg text-sm font-medium',
                          'border transition-all duration-200',
                          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                          isActive
                            ? cn(meta.chip, 'border-transparent shadow-sm')
                            : 'bg-background border-border text-foreground hover:border-border/80 hover:bg-muted/30',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="size-3.5" aria-hidden="true" />
                          {t(`categories.${cat}`)}
                        </span>
                        <span
                          className={cn(
                            'text-xs px-1.5 py-0.5 rounded-full',
                            isActive ? 'bg-white/10' : 'bg-muted/50 text-muted-foreground',
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active filter summary */}
              {hasActiveFilters && (
                <div className="pt-3 border-t border-border">
                  <p className="text-xs text-muted-foreground">
                    {t.rich(activeCategories.length > 0 ? 'ui.summaryInCategories' : 'ui.summary', {
                      shown: filteredFormulas.length,
                      total: FORMULAS.length,
                      categories: activeCategories.length,
                      strong: (chunks) => (
                        <span className="font-semibold text-foreground">{chunks}</span>
                      ),
                    })}
                  </p>
                </div>
              )}
            </div>
          </aside>

          {/* Main grid area */}
          <div className="lg:col-span-3">
            {/* Result count header */}
            <div className="mb-6 flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="text-xl font-semibold">
                  {hasActiveFilters ? t('ui.filteredResults') : t('ui.allFormulas')}
                </h2>
                <p
                  className="text-sm text-muted-foreground mt-0.5"
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {searchQuery
                    ? t.rich('ui.resultCountMatching', {
                        count: filteredFormulas.length,
                        query: searchQuery,
                        strong: (chunks) => (
                          <span className="font-medium text-foreground">{chunks}</span>
                        ),
                      })
                    : t('ui.resultCount', { count: filteredFormulas.length })}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">{t('ui.copyHint')}</p>
            </div>

            {/* Formula grid */}
            {filteredFormulas.length > 0 ? (
              <m.div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                <AnimatePresence mode="popLayout">
                  {filteredFormulas.map((formula, index) => (
                    <FormulaCard key={formula.id} formula={formula} index={index} />
                  ))}
                </AnimatePresence>
              </m.div>
            ) : (
              /* Empty state */
              <m.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col items-center justify-center py-20 text-center"
                role="status"
                aria-live="polite"
              >
                <div className="mb-4 p-4 rounded-full bg-muted/20">
                  <Search className="size-10 text-muted-foreground/40" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-semibold mb-2">{t('ui.emptyTitle')}</h3>
                <p className="text-sm text-muted-foreground mb-6 max-w-xs">{t('ui.emptyBody')}</p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {t('ui.clearAllAria')}
                </button>
              </m.div>
            )}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* Educational callout                                                  */}
      {/* ------------------------------------------------------------------ */}
      <section className="max-w-7xl mx-auto px-4 pb-16" aria-label={t('ui.tipAria')}>
        <m.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="p-7 rounded-xl bg-linear-to-br/oklab from-primary/10 to-purple-500/10 border border-primary/20"
        >
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-lg bg-primary/20 shrink-0" aria-hidden="true">
              <BookOpen className="size-6 text-primary" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-semibold mb-1">{t('ui.tipTitle')}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{t('ui.tipBody')}</p>
            </div>
          </div>
        </m.div>
      </section>
    </div>
  );
}
