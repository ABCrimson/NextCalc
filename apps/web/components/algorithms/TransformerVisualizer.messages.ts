/**
 * English strings for `algorithms.transformer`, mirroring the i18n request
 * .claude/run/2026-11-16/i18n-requests/B-webcomp-04.json. Tests pass them through
 * the provider until `messages/en.json` carries the namespace.
 */
export const transformerMessages = {
  title: 'Transformer Attention Visualizer',
  subtitle: 'Explore multi-head self-attention mechanism with interactive visualization',
  headBadge: 'Head {current}/{total}',
  sentence: {
    title: 'Custom Sentence Input',
    description:
      'Type a sentence to tokenize it and update the attention visualization. The first {count, plural, one {# token} other {# tokens}} will be used.',
    placeholder: 'e.g. The quick brown fox jumps over the lazy dog',
    inputLabel: 'Input sentence for tokenization',
    applyLabel: 'Apply sentence as tokens',
    apply: 'Tokenize',
    empty: 'Please enter a sentence.',
    tokensLabel: 'Current tokens',
  },
  matrix: {
    title: 'Attention Matrix',
    play: 'Play animation',
    pause: 'Pause animation',
    export: 'Export attention pattern as PNG',
    selectHead: 'Select attention head {number}',
    head: 'Head {number}',
    flowBadge: 'Attention Flow — Head {number}',
    flowFrom: 'Showing flows from "{token}"',
    heatmapLabel: 'Attention scores heatmap',
    cornerLabel: 'Query token / key token',
    cellLabel: 'Attention from "{from}" to "{to}": {score}',
    low: 'Low',
    high: 'High',
    scaleLabel: 'Attention intensity color scale from low to high',
    hover:
      '<strong>Attention Flow:</strong> <flow>“{from}” → “{to}”</flow> with score <code>{score}</code>',
  },
  config: {
    title: 'Configuration',
    heads: 'Number of Heads',
    headsLabel: 'Number of attention heads',
    dModel: 'Model Dimension (d_model)',
    dModelLabel: 'Model dimension',
    sequenceLength: 'Sequence Length',
    sequenceLengthLabel: 'Sequence length',
    showHeatmap: 'Show Heatmap Colors',
    heatmapToggleLabel: 'Toggle heatmap visualization',
    reset: 'Reset to Default',
  },
  tokens: {
    title: 'Edit Tokens',
    description: 'Edit individual tokens or use the sentence input above.',
    tokenLabel: 'Token {number}',
    apply: 'Apply Token Edits',
  },
  explain: {
    title: 'How Self-Attention Works',
    tabs: {
      overview: 'Overview',
      math: 'Mathematics',
      multihead: 'Multi-Head',
      tips: 'Tips',
    },
    overview: {
      intro:
        '<strong>Self-attention</strong> allows each token in a sequence to attend to all other tokens, learning contextual relationships.',
      embeddings:
        'Token embeddings come from a seeded hash of each token plus sinusoidal positions. The projection matrices W_Q and W_K are fixed random weights, not trained, so the patterns show how attention is computed, not what a trained model has learned. [PAD] tokens are masked and receive zero attention.',
      reading:
        'Each cell in the matrix shows how much attention token (row) pays to token (column). Higher values (vivid violet/rose) indicate stronger attention.',
      diagonal: 'Diagonal cells show self-attention (token attending to itself)',
      offDiagonal: 'Off-diagonal cells show cross-attention between different tokens',
      rowSum: 'Each row sums to 1.0 (softmax normalization)',
    },
    math: {
      title: 'Scaled Dot-Product Attention:',
      query: 'Q = Queries (what we’re looking for)',
      key: 'K = Keys (what we’re looking at)',
      value: 'V = Values (what we retrieve)',
      dk: 'd_k = dimension of key vectors (prevents gradient saturation)',
    },
    multihead: {
      intro:
        '<strong>Multi-head attention</strong> runs multiple attention mechanisms in parallel, allowing the model to attend to different aspects simultaneously.',
      patterns: 'Each head learns different attention patterns',
      headDim: 'Head dimension: d_k = d_model / num_heads (currently {dk})',
      concat: 'Outputs are concatenated and linearly transformed',
      diverse: 'More heads = more diverse attention patterns',
    },
    tips: {
      title: 'Try these experiments:',
      sentence: 'Type a sentence above and click “Tokenize” to use your own words',
      heads: 'Increase heads to see how attention patterns diversify',
      hover:
        'Hover over or focus cells (arrow keys move between them) to see exact attention scores and flow arcs',
      animate: 'Use animation to compare all heads quickly',
      export: 'Export the pattern to PNG for offline analysis',
      keyboard:
        '<strong>Keyboard shortcut:</strong> Press Enter in the sentence field to tokenize. Hover or focus any heatmap cell to highlight that query’s attention arcs in the flow diagram.',
    },
  },
} as const;
