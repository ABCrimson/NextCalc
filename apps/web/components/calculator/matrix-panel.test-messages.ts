/** English `matrixPanel` messages for tests that render before the catalogue carries them. */
export const matrixPanelMessages = {
  title: 'Matrix Operations',
  description:
    'Perform linear algebra operations with precision. Supports addition, multiplication, transpose, determinant, and inverse.',
  info: 'Each matrix has its own size, up to 10×10. Addition and subtraction need equal shapes, multiplication needs columns(A) = rows(B), and determinant, inverse, trace, LU and eigenvalues need a square matrix.',
  matrixLabel: 'Matrix {label}',
  preset: {
    button: 'Preset',
    aria: 'Matrix {label} preset options',
    menuLabel: 'Factory Methods',
    identity: 'Identity Matrix',
    zeros: 'Zero Matrix',
    ones: 'Ones Matrix',
    random: 'Random Matrix (0-9)',
  },
  rows: 'Rows',
  columns: 'Columns',
  rowsAria: 'Number of rows in matrix {label}',
  columnsAria: 'Number of columns in matrix {label}',
  cellAria: '{label} row {row} column {col}',
  reset: {
    button: 'Reset to Identity',
  },
  operations: {
    heading: 'Operations',
    addAria: 'Add matrix A and B',
    addNeedsSameShape: 'Addition requires matrices of the same size',
    subtractAria: 'Subtract matrix B from A',
    subtractNeedsSameShape: 'Subtraction requires matrices of the same size',
    multiplyAria: 'Multiply matrix A and B',
    multiplyNeedsCompatible: 'Multiplication requires columns of A to equal rows of B',
    transposeAria: 'Transpose matrix {label}',
    determinantAria: 'Calculate determinant of {label}',
    determinantNeedsSquare: 'Determinant requires square matrix',
    inverseAria: 'Calculate inverse of {label}',
    inverseNeedsSquare: 'Inverse requires square matrix',
  },
  advanced: {
    heading: 'Advanced Operations',
    properties: 'Matrix Properties',
    decompositions: 'Matrix Decompositions',
    eigen: 'Eigenvalues & Eigenvectors',
    subspaces: 'Subspaces',
  },
  hints: {
    trace: 'Sum of diagonal elements',
    traceNeedsSquare: 'Trace requires square matrix',
    rank: 'Number of linearly independent rows/columns',
    frobenius: 'Frobenius norm ||A||_F',
    condition: 'κ(A) - Numerical stability measure',
    conditionNeedsSquare: 'Condition number requires square matrix',
    qr: 'QR decomposition A = QR (shows Q and R)',
    lu: 'LU decomposition PA = LU (shows P, L and U)',
    luNeedsSquare: 'LU requires square matrix',
    gramSchmidt: 'Gram-Schmidt orthogonalization',
    eigenvalue: 'Eigenvalues of largest modulus, via the QR algorithm',
    eigenvalueNeedsSquare: 'Eigenvalues require square matrix',
    nullspace: 'Nullspace basis vectors',
    columnSpace: 'Column space basis vectors',
  },
  result: {
    heading: 'Result',
    label: 'Result:',
    copyAria: 'Copy result to clipboard',
    options: 'Result options',
    copyTo: 'Copy Result To',
    copyToClipboard: 'Copy to Clipboard',
    matrixAria: 'Result matrix',
    latex: 'LaTeX Representation',
    nullBasis: 'Basis of the null space',
    columnBasis: 'Basis of the column space',
    basisVector: 'Basis vector {index} of {count}',
  },
  errors: {
    operationFailed: 'Operation failed',
    copyFailed: 'Failed to copy to clipboard',
  },
  latex: {
    nullspaceTrivial: 'Nullspace: trivial (only the zero vector)',
    columnSpaceEmpty: 'Column space: empty',
  },
  help: {
    title: 'Matrix Operations Guide',
    basic: {
      heading: 'Basic Operations',
      addition:
        '<strong>Addition (A + B):</strong> Matrices must have same dimensions. Each corresponding element is added.',
      subtraction:
        '<strong>Subtraction (A − B):</strong> Matrices must have same dimensions. Each element of B is subtracted from corresponding element of A.',
      multiplication:
        '<strong>Multiplication (A × B):</strong> Columns of A must equal rows of B. Result has dimensions rows(A) × cols(B).',
      transpose:
        '<strong>Transpose (A<sup>T</sup>):</strong> Flips matrix over its diagonal. Result dimensions are cols(A) × rows(A).',
      determinant:
        '<strong>Determinant det(A):</strong> Only for square matrices. Measures scaling factor of linear transformation. Zero determinant indicates singular matrix.',
      inverse:
        '<strong>Inverse (A<sup>-1</sup>):</strong> Only for non-singular square matrices (det ≠ 0). A × A<sup>-1</sup> = I (identity).',
    },
    properties: {
      heading: 'Matrix Properties',
      trace:
        '<strong>Trace tr(A):</strong> Sum of diagonal elements. Only for square matrices. Invariant under change of basis. Equal to sum of eigenvalues.',
      rank: '<strong>Rank rank(A):</strong> Number of linearly independent rows or columns. Indicates dimension of column/row space. Maximum rank is min(rows, cols).',
      frobenius:
        '<strong>Frobenius Norm ||A||<sub>F</sub>:</strong> Square root of sum of squared elements. Measures matrix magnitude. Always non-negative.',
      condition:
        '<strong>Condition Number κ(A):</strong> Ratio of largest to smallest singular value. Measures numerical stability. κ = 1 for orthogonal matrices. Large κ indicates ill-conditioned matrix.',
    },
    decompositions: {
      heading: 'Matrix Decompositions',
      qr: '<strong>QR Decomposition QR(A):</strong> Factorizes A = QR where Q is orthogonal (Q<sup>T</sup>Q = I) and R is upper triangular. Used for solving least squares problems and eigenvalue algorithms.',
      lu: '<strong>LU Decomposition LU(A):</strong> Factorizes PA = LU where P is permutation, L is lower triangular, U is upper triangular. Efficient for solving linear systems. Only for square matrices.',
      gramSchmidt:
        '<strong>Gram-Schmidt GS(A):</strong> Orthogonalizes column vectors of A using classical Gram-Schmidt process. Produces orthonormal basis for column space.',
    },
    eigen: {
      heading: 'Eigenvalues & Eigenvectors',
      eigenvalue:
        '<strong>Eigenvalue λ(A):</strong> Computes every eigenvalue with the QR algorithm and shows those of largest modulus, real or complex (for example 1 and -1, or ±i). Square matrices only. λv = Av for eigenvector v.',
    },
    subspaces: {
      heading: 'Subspaces',
      nullspace:
        '<strong>Nullspace null(A):</strong> Set of all vectors v where Av = 0. Basis vectors span the kernel. Dimension is n - rank(A) where n is number of columns.',
      columnSpace:
        '<strong>Column Space col(A):</strong> Span of column vectors. Basis vectors are linearly independent columns. Dimension equals rank(A).',
    },
    shortcuts:
      '<strong>Keyboard Shortcuts:</strong> Tab/Shift+Tab to navigate cells, Arrow keys within grid, Enter to confirm input.',
  },
} as const;
