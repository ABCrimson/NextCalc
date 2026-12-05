'use client';

import {
  ChevronRight,
  Info,
  Network,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { nextFreeLabel, spreadsheetLabel } from './graph-labels';
import { type GraphInteraction, PageRankGraphRenderer } from './PageRankGraphRenderer';
import {
  buildPageRankModel,
  initialRanks,
  iteratePageRank,
  maxRankChange,
  pageRankStep,
  ranksById,
} from './pagerank-step';
import { seededRandom } from './transformer-attention';
import {
  ANIMATION_DURATIONS,
  type AnimationSpeed,
  createEdgeId,
  createNodeId,
  createPageRankScore,
  type PageRankEdge,
  type PageRankGraph,
  type PageRankNode,
  type PageRankNodeId,
  type PageRankScore,
} from './types';

/**
 * Props for PageRankExplorer component
 */
export interface PageRankExplorerProps {
  /**
   * Initial graph configuration
   */
  initialGraph?: Partial<PageRankGraph>;

  /**
   * Whether to show educational explanations
   */
  showExplanations?: boolean;

  /**
   * Animation speed preset
   */
  animationSpeed?: AnimationSpeed;

  /**
   * Callback when PageRank computation completes
   */
  onRankComputed?: (ranks: Map<PageRankNodeId, PageRankScore>) => void;

  /**
   * Custom CSS class name
   */
  className?: string;
}

/**
 * Compute PageRank for a graph: `iterations` power-iteration steps from the
 * uniform start, with dangling-mass redistribution (see ./pagerank-step).
 * The animated path runs the same step, so both show the same ranks.
 */
function computePageRank(
  graph: PageRankGraph,
  iterations: number = 20,
): Map<PageRankNodeId, PageRankScore> {
  const model = buildPageRankModel(graph);
  return toScores(ranksById(model, iteratePageRank(model, iterations)));
}

function toScores(ranks: Map<PageRankNodeId, number>): Map<PageRankNodeId, PageRankScore> {
  const scores = new Map<PageRankNodeId, PageRankScore>();
  for (const [id, rank] of ranks) scores.set(id, createPageRankScore(rank));
  return scores;
}

/** Largest damping factor offered: d = 1 leaves PageRank undefined on reducible graphs. */
const MAX_DAMPING = 0.99;

function clampDamping(value: number): number {
  return Math.min(Math.max(value, 0), MAX_DAMPING);
}

/** A preset graph as labels plus index-based weighted edges. */
interface PresetGraph {
  dampingFactor: number;
  nodeLabels: string[];
  edgeList: Array<[number, number, number]>;
}

/**
 * Generate a large pseudo-random graph for stress testing. The same seed always
 * yields the same graph.
 */
function generateLargeGraph(
  numNodes: number,
  edgeProbability: number,
  seed: number,
): Pick<PresetGraph, 'nodeLabels' | 'edgeList'> {
  const random = seededRandom(seed);
  const nodeLabels: string[] = [];
  const edgeList: Array<[number, number, number]> = [];

  // Generate node labels: A..Z, AA, AB, ...
  for (let i = 0; i < numNodes; i++) {
    nodeLabels.push(spreadsheetLabel(i));
  }

  // Generate random edges
  for (let i = 0; i < numNodes; i++) {
    for (let j = 0; j < numNodes; j++) {
      if (i !== j && random() < edgeProbability) {
        edgeList.push([i, j, 1]);
      }
    }

    // Ensure each node has at least one outgoing edge
    if (!edgeList.some(([source]) => source === i)) {
      const target = (i + 1) % numNodes;
      edgeList.push([i, target, 1]);
    }
  }

  return { nodeLabels, edgeList };
}

/**
 * Preset graph templates
 */
const PRESET_GRAPHS: Record<string, { build: () => PresetGraph }> = {
  linear: {
    build: () => ({
      dampingFactor: 0.85,
      nodeLabels: ['A', 'B', 'C', 'D'],
      edgeList: [
        [0, 1, 1],
        [1, 2, 1],
        [2, 3, 1],
      ],
    }),
  },
  star: {
    build: () => ({
      dampingFactor: 0.85,
      nodeLabels: ['Hub', 'A', 'B', 'C', 'D'],
      edgeList: [
        [0, 1, 1],
        [0, 2, 1],
        [0, 3, 1],
        [0, 4, 1],
        [1, 0, 1],
        [2, 0, 1],
        [3, 0, 1],
        [4, 0, 1],
      ],
    }),
  },
  cycle: {
    build: () => ({
      dampingFactor: 0.85,
      nodeLabels: ['A', 'B', 'C', 'D', 'E'],
      edgeList: [
        [0, 1, 1],
        [1, 2, 1],
        [2, 3, 1],
        [3, 4, 1],
        [4, 0, 1],
      ],
    }),
  },
  web: {
    build: () => ({
      dampingFactor: 0.85,
      nodeLabels: ['Home', 'About', 'Blog', 'Contact', 'Products'],
      edgeList: [
        [0, 1, 1],
        [0, 2, 1],
        [0, 3, 1],
        [0, 4, 1],
        [1, 0, 1],
        [2, 0, 1],
        [2, 4, 1],
        [3, 0, 1],
        [4, 2, 1],
      ],
    }),
  },
  large50: {
    build: () => ({ dampingFactor: 0.85, ...generateLargeGraph(50, 0.08, 50) }),
  },
  large100: {
    build: () => ({ dampingFactor: 0.85, ...generateLargeGraph(100, 0.04, 100) }),
  },
};

/**
 * Interactive PageRank Explorer Component
 *
 * Build and visualize graphs with real-time PageRank computation
 * and interactive node/edge manipulation.
 *
 * @example
 * ```tsx
 * <PageRankExplorer
 *   showExplanations={true}
 *   animationSpeed="normal"
 *   onRankComputed={(ranks) => console.log('PageRank:', ranks)}
 * />
 * ```
 */
export function PageRankExplorer({
  initialGraph,
  showExplanations = true,
  animationSpeed = 'normal',
  onRankComputed,
  className,
}: PageRankExplorerProps) {
  const t = useTranslations('algorithms.pageRankExplorer');
  // Build the 'web' preset graph synchronously for the initial state so the
  // renderer has nodes on first mount and does not require a selection to appear.
  const [graph, setGraph] = useState<PageRankGraph>(() => {
    if (initialGraph?.nodes && initialGraph.nodes.length > 0) {
      return {
        nodes: initialGraph.nodes,
        edges: initialGraph.edges ?? [],
        dampingFactor: clampDamping(initialGraph.dampingFactor ?? 0.85),
      };
    }

    // Default: 'web' preset laid out on a 800x600 canvas
    const defaultWidth = 800;
    const defaultHeight = 600;
    const preset = PRESET_GRAPHS['web']?.build();

    // Guard: preset must exist (it always does, but the Record type is wide)
    if (!preset) {
      return { nodes: [], edges: [], dampingFactor: 0.85 };
    }

    const numNodes = preset.nodeLabels.length;
    const centerX = defaultWidth / 2;
    const centerY = defaultHeight / 2;
    const radius = Math.min(defaultWidth, defaultHeight) / 3;

    const defaultNodes: PageRankNode[] = preset.nodeLabels.map((label, i) => {
      const angle = (2 * Math.PI * i) / numNodes;
      return {
        id: createNodeId(`node-${i}`),
        label,
        rank: createPageRankScore(1 / numNodes),
        position: {
          x: centerX + radius * Math.cos(angle),
          y: centerY + radius * Math.sin(angle),
        },
      };
    });

    const defaultEdges: PageRankEdge[] = preset.edgeList.map(([source, target, weight], i) => ({
      id: createEdgeId(`edge-${i}`),
      source: defaultNodes[source]!.id,
      target: defaultNodes[target]!.id,
      weight,
    }));

    return {
      nodes: defaultNodes,
      edges: defaultEdges,
      dampingFactor: clampDamping(preset.dampingFactor),
    };
  });

  const [ranks, setRanks] = useState<Map<PageRankNodeId, PageRankScore>>(new Map());
  const [selectedNode, setSelectedNode] = useState<PageRankNodeId | null>(null);
  const [linkTarget, setLinkTarget] = useState<string>('');
  const [isAnimating, setIsAnimating] = useState<boolean>(false);
  const [currentIteration, setCurrentIteration] = useState<number>(0);
  const [iterations, setIterations] = useState<number>(20);
  const [convergenceHistory, setConvergenceHistory] = useState<
    Array<{ iteration: number; change: number }>
  >([]);
  const [rendererDimensions, setRendererDimensions] = useState<{ width: number; height: number }>({
    width: 800,
    height: 600,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const animationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Compute PageRank whenever graph changes (instant)
  const computeRanks = useCallback(() => {
    // A running animation would keep writing ranks for the previous graph.
    if (animationIntervalRef.current !== null) {
      clearInterval(animationIntervalRef.current);
      animationIntervalRef.current = null;
    }
    setIsAnimating(false);
    const newRanks = computePageRank(graph, iterations);
    setRanks(newRanks);
    setCurrentIteration(iterations);
    setConvergenceHistory([]);
    onRankComputed?.(newRanks);
  }, [graph, iterations, onRankComputed]);

  // Animate PageRank computation iteration by iteration
  const animateRanks = useCallback(() => {
    setIsAnimating(true);
    setCurrentIteration(0);
    setConvergenceHistory([]);

    // Initialize ranks
    const n = graph.nodes.length;
    if (n === 0) {
      setIsAnimating(false);
      return;
    }

    const model = buildPageRankModel(graph);
    let currentRanks = initialRanks(model);
    const convergence: Array<{ iteration: number; change: number }> = [];
    let iter = 0;

    // Clear any existing animation interval before starting a new one
    if (animationIntervalRef.current !== null) {
      clearInterval(animationIntervalRef.current);
    }

    const animationInterval = setInterval(() => {
      if (iter >= iterations) {
        setIsAnimating(false);
        clearInterval(animationInterval);
        animationIntervalRef.current = null;
        return;
      }

      // One step of the same iteration computePageRank runs
      const nextRanks = pageRankStep(model, currentRanks);
      convergence.push({ iteration: iter + 1, change: maxRankChange(currentRanks, nextRanks) });
      currentRanks = nextRanks;

      setRanks(toScores(ranksById(model, currentRanks)));
      setCurrentIteration(iter + 1);
      setConvergenceHistory([...convergence]);

      iter++;
    }, ANIMATION_DURATIONS[animationSpeed]);

    animationIntervalRef.current = animationInterval;
  }, [graph, iterations, animationSpeed]);

  // Stop animation: computeRanks clears the interval and shows the final ranks
  const stopAnimation = useCallback(() => {
    computeRanks();
  }, [computeRanks]);

  // Effects re-run on every show (preserving-ui-state.md:601): recompute for a new graph or iteration count, or to end an animation a hide cut off, never just because the page is shown again.
  const computedForRef = useRef<typeof computeRanks | null>(null);
  useEffect(() => {
    if (graph.nodes.length === 0) return;
    if (computedForRef.current === computeRanks && animationIntervalRef.current === null) return;
    computedForRef.current = computeRanks;
    computeRanks();
  }, [graph, computeRanks]);

  // Handle renderer interactions
  const handleGraphInteraction = useCallback((interaction: GraphInteraction) => {
    if (interaction.type === 'click' && interaction.nodeId) {
      setSelectedNode(interaction.nodeId);
      setLinkTarget('');
    }
  }, []);

  // Handle node position updates from renderer
  const handleNodePositionUpdate = useCallback(
    (nodeId: PageRankNodeId, position: { x: number; y: number }) => {
      setGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.map((node) => (node.id === nodeId ? { ...node, position } : node)),
      }));
    },
    [],
  );

  // Update renderer dimensions on container resize
  useEffect(() => {
    if (!containerRef.current) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setRendererDimensions({ width: Math.max(400, width), height: Math.max(300, height) });
      }
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  // Clears the animation interval on unmount and on every hide; a run a hide cut off ends on the final ranks when the page is shown (the auto-compute effect above).
  useEffect(() => {
    return () => {
      if (animationIntervalRef.current !== null) {
        clearInterval(animationIntervalRef.current);
      }
    };
  }, []);

  // Add node
  const addNode = useCallback(() => {
    // Ids never derive from the node count: after a deletion the count repeats.
    const nodeId = createNodeId(`node-${crypto.randomUUID()}`);
    const label = nextFreeLabel(graph.nodes.map((n) => n.label));

    const containerWidth = containerRef.current?.clientWidth ?? 600;
    const containerHeight = containerRef.current?.clientHeight ?? 400;

    const newNode: PageRankNode = {
      id: nodeId,
      label,
      rank: createPageRankScore(1 / (graph.nodes.length + 1)),
      position: {
        x: Math.random() * (containerWidth - 100) + 50,
        y: Math.random() * (containerHeight - 100) + 50,
      },
    };

    setGraph((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
    }));
  }, [graph.nodes]);

  // Remove node
  const removeNode = useCallback(
    (nodeId: PageRankNodeId) => {
      setGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== nodeId),
        edges: prev.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
      }));
      if (selectedNode === nodeId) {
        setSelectedNode(null);
      }
    },
    [selectedNode],
  );

  // Add edge
  const addEdge = useCallback(
    (source: PageRankNodeId, target: PageRankNodeId, weight: number = 1) => {
      if (source === target) return; // No self-loops

      const edgeId = createEdgeId(`edge-${crypto.randomUUID()}`);
      const newEdge: PageRankEdge = {
        id: edgeId,
        source,
        target,
        weight,
      };

      setGraph((prev) => ({
        ...prev,
        edges: [...prev.edges, newEdge],
      }));
    },
    [],
  );

  // Remove edge: the graph change recomputes the ranks through the effect on `graph`
  const removeEdge = useCallback((source: PageRankNodeId, target: PageRankNodeId) => {
    setGraph((prev) => ({
      ...prev,
      edges: prev.edges.filter((e) => !(e.source === source && e.target === target)),
    }));
  }, []);

  // Load preset graph
  const loadPreset = useCallback(
    (presetName: string) => {
      const preset = PRESET_GRAPHS[presetName]?.build();
      if (!preset) return;

      // Prefer measured container dimensions, fall back to renderer dimensions
      const containerWidth = containerRef.current?.clientWidth || rendererDimensions.width;
      const containerHeight = containerRef.current?.clientHeight || rendererDimensions.height;

      // Create nodes in circle layout
      const numNodes = preset.nodeLabels.length;
      const centerX = containerWidth / 2;
      const centerY = containerHeight / 2;
      const radius = Math.min(containerWidth, containerHeight) / 3;

      const nodes: PageRankNode[] = preset.nodeLabels.map((label, i) => {
        const angle = (2 * Math.PI * i) / numNodes;
        return {
          id: createNodeId(`node-${i}`),
          label,
          rank: createPageRankScore(1 / numNodes),
          position: {
            x: centerX + radius * Math.cos(angle),
            y: centerY + radius * Math.sin(angle),
          },
        };
      });

      const edges: PageRankEdge[] = preset.edgeList.map(([source, target, weight], i) => ({
        id: createEdgeId(`edge-${i}`),
        source: nodes[source]!.id,
        target: nodes[target]!.id,
        weight,
      }));

      setGraph({
        nodes,
        edges,
        dampingFactor: clampDamping(preset.dampingFactor),
      });
    },
    [rendererDimensions.width, rendererDimensions.height],
  );

  // Reset graph
  const reset = useCallback(() => {
    // Clear running animation interval before resetting state
    if (animationIntervalRef.current !== null) {
      clearInterval(animationIntervalRef.current);
      animationIntervalRef.current = null;
    }
    setIsAnimating(false);
    setCurrentIteration(0);
    setConvergenceHistory([]);
    setGraph({
      nodes: [],
      edges: [],
      dampingFactor: 0.85,
    });
    setRanks(new Map());
    setSelectedNode(null);
  }, []);

  // Get node by ID
  const getNode = useCallback(
    (nodeId: PageRankNodeId) => graph.nodes.find((n) => n.id === nodeId),
    [graph.nodes],
  );

  // Link-target candidates: only nodes the selection does not already link to
  const outgoingEdges = useMemo(
    () => graph.edges.filter((e) => e.source === selectedNode),
    [graph.edges, selectedNode],
  );
  const linkCandidates = useMemo(() => {
    const linked = new Set(outgoingEdges.map((e) => e.target));
    return graph.nodes.filter((n) => n.id !== selectedNode && !linked.has(n.id));
  }, [graph.nodes, outgoingEdges, selectedNode]);
  // A picked target stays valid only while it is still a candidate (a preset load or
  // a node deletion can invalidate it)
  const activeLinkTarget = linkCandidates.some((n) => n.id === linkTarget) ? linkTarget : '';

  // Calculate statistics
  const statistics = useMemo(() => {
    if (ranks.size === 0) {
      return { maxRank: 0, minRank: 0, avgRank: 0, totalNodes: 0, totalEdges: 0 };
    }

    const rankValues = Array.from(ranks.values()).map((r) => r as number);
    return {
      maxRank: Math.max(...rankValues),
      minRank: Math.min(...rankValues),
      avgRank: rankValues.reduce((sum, r) => sum + r, 0) / rankValues.length,
      totalNodes: graph.nodes.length,
      totalEdges: graph.edges.length,
    };
  }, [ranks, graph]);

  // Sort nodes by rank
  const sortedNodes = useMemo(() => {
    return [...graph.nodes].sort((a, b) => {
      const rankA = (ranks.get(a.id) as number) ?? 0;
      const rankB = (ranks.get(b.id) as number) ?? 0;
      return rankB - rankA;
    });
  }, [graph.nodes, ranks]);

  return (
    <div className={cn('w-full max-w-7xl mx-auto space-y-6', className)}>
      {/* Header */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <CardTitle className="text-3xl font-bold flex items-center gap-2">
                <Network className="size-8 text-primary" />
                PageRank Explorer
              </CardTitle>
              <CardDescription>
                Build interactive graphs and visualize PageRank algorithm in real-time
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Badge variant="secondary">{statistics.totalNodes} Nodes</Badge>
              <Badge variant="outline">{statistics.totalEdges} Edges</Badge>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Visualization Panel */}
        <div className="lg:col-span-2 space-y-6">
          {/* Graph Canvas */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="size-5" />
                Graph Visualization
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div
                ref={containerRef}
                className="relative w-full h-[600px] rounded-xl overflow-hidden"
                style={{
                  background:
                    'linear-gradient(135deg, oklch(0.13 0.02 264) 0%, oklch(0.10 0.015 250) 100%)',
                  border: '1px solid oklch(0.28 0.04 264 / 0.6)',
                }}
              >
                {graph.nodes.length === 0 ? (
                  <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                    <div className="text-center">
                      <Network className="size-16 mx-auto mb-4 opacity-30" />
                      <p className="text-sm">No nodes in graph. Add nodes or load a preset.</p>
                    </div>
                  </div>
                ) : (
                  <PageRankGraphRenderer
                    nodes={graph.nodes}
                    edges={graph.edges}
                    ranks={ranks}
                    selectedNode={selectedNode}
                    config={{
                      width: rendererDimensions.width,
                      height: rendererDimensions.height,
                      enablePhysics: !isAnimating,
                      nodeSizeScale: 1.0,
                      edgeOpacity: 0.55,
                      showLabels: true,
                      backgroundColor: '#0d0f1a',
                      minZoom: 0.25,
                      maxZoom: 4.0,
                    }}
                    onInteraction={handleGraphInteraction}
                    onNodePositionUpdate={handleNodePositionUpdate}
                    className="size-full"
                  />
                )}
              </div>

              {/* Selected Node Actions */}
              {selectedNode && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">
                    {t('selected', { label: getNode(selectedNode)?.label ?? '' })}
                  </Badge>
                  <Select
                    value={activeLinkTarget}
                    onValueChange={setLinkTarget}
                    disabled={isAnimating}
                  >
                    <SelectTrigger aria-label={t('linkTarget')} className="w-40">
                      <SelectValue placeholder={t('linkTarget')} />
                    </SelectTrigger>
                    <SelectContent>
                      {linkCandidates.map((node) => (
                        <SelectItem key={node.id} value={node.id}>
                          {node.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      addEdge(selectedNode, createNodeId(activeLinkTarget));
                      setLinkTarget('');
                    }}
                    disabled={isAnimating || activeLinkTarget === ''}
                  >
                    {t('addLink')}
                  </Button>
                  <div className="basis-full space-y-1">
                    <p className="text-sm font-medium">{t('outgoingLinks')}</p>
                    {outgoingEdges.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t('noOutgoingLinks')}</p>
                    ) : (
                      <ul className="flex flex-wrap gap-2">
                        {outgoingEdges.map((edge) => {
                          const label = getNode(edge.target)?.label ?? '';
                          return (
                            <li key={edge.id} className="flex items-center gap-1 text-sm">
                              <span>{label}</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="size-6 p-0"
                                onClick={() => removeEdge(edge.source, edge.target)}
                                disabled={isAnimating}
                                aria-label={t('removeLink', { label })}
                              >
                                <X className="size-3" aria-hidden="true" />
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Rankings Table */}
          <Card>
            <CardHeader>
              <CardTitle>Node Rankings</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {sortedNodes.map((node, index) => {
                  const rank = (ranks.get(node.id) as number) ?? 0;
                  const maxRank = statistics.maxRank;
                  const barWidth =
                    maxRank > 0 && Number.isFinite(rank / maxRank) ? (rank / maxRank) * 100 : 0;

                  return (
                    <m.div
                      key={node.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.05 }}
                      className="flex items-center gap-3"
                    >
                      <div className="w-8 text-sm font-bold text-muted-foreground">
                        #{index + 1}
                      </div>
                      <div className="w-12 text-sm font-semibold">{node.label}</div>
                      <div className="flex-1">
                        <div className="relative h-8 bg-muted rounded overflow-hidden">
                          <m.div
                            className="absolute inset-y-0 left-0 bg-linear-to-r/oklab from-primary/80 to-primary"
                            initial={{ width: 0 }}
                            animate={{ width: `${barWidth}%` }}
                            transition={{ duration: 0.5 }}
                          />
                          <div className="absolute inset-0 flex items-center px-3">
                            <span className="text-xs font-mono font-semibold mix-blend-difference text-white">
                              {rank.toFixed(4)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeNode(node.id)}
                        disabled={isAnimating}
                        aria-label={t('removeNode', { label: node.label })}
                        className="size-8 p-0"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </m.div>
                  );
                })}
              </div>

              {graph.nodes.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">No nodes to display</div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Control Panel */}
        <div className="space-y-6">
          {/* Graph Building */}
          <Card>
            <CardHeader>
              <CardTitle>Build Graph</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button className="w-full" onClick={addNode} disabled={isAnimating}>
                <Plus className="size-4 mr-2" />
                Add Node
              </Button>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label id="damping-label" htmlFor="damping">
                    Damping Factor
                  </Label>
                  <span className="text-sm font-mono text-muted-foreground">
                    {graph.dampingFactor.toFixed(2)}
                  </span>
                </div>
                <Slider
                  id="damping"
                  aria-labelledby="damping-label"
                  min={0}
                  max={MAX_DAMPING}
                  step={0.01}
                  value={[graph.dampingFactor]}
                  onValueChange={([value]: number[]) =>
                    setGraph((prev) => ({ ...prev, dampingFactor: clampDamping(value ?? 0.85) }))
                  }
                  disabled={isAnimating}
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label id="pagerank-iterations-label" htmlFor="pagerank-iterations">
                    Iterations
                  </Label>
                  <span className="text-sm font-mono text-muted-foreground">{iterations}</span>
                </div>
                <Slider
                  id="pagerank-iterations"
                  aria-labelledby="pagerank-iterations-label"
                  min={5}
                  max={50}
                  step={5}
                  value={[iterations]}
                  onValueChange={([value]: number[]) => setIterations(value ?? 20)}
                  disabled={isAnimating}
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label>Animation</Label>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    variant={isAnimating ? 'destructive' : 'default'}
                    onClick={isAnimating ? stopAnimation : animateRanks}
                    disabled={graph.nodes.length === 0}
                  >
                    {isAnimating ? (
                      <>
                        <Pause className="size-4 mr-2" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Play className="size-4 mr-2" />
                        Animate
                      </>
                    )}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={computeRanks}
                    disabled={isAnimating || graph.nodes.length === 0}
                    aria-label={t('recompute')}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                  </Button>
                </div>
                {isAnimating && (
                  <div className="text-xs text-muted-foreground text-center">
                    Iteration {currentIteration} / {iterations}
                  </div>
                )}
              </div>

              {/* Convergence Chart */}
              {convergenceHistory.length > 0 && (
                <>
                  <Separator />
                  <Card className="bg-muted/30">
                    <CardHeader>
                      <CardTitle className="text-sm">Convergence</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="h-32 flex items-end gap-1">
                        {convergenceHistory.map((point) => {
                          const maxChange = Math.max(...convergenceHistory.map((p) => p.change));
                          const height = maxChange > 0 ? (point.change / maxChange) * 100 : 0;
                          return (
                            <m.div
                              key={point.iteration}
                              className="flex-1 bg-primary rounded-t"
                              initial={{ height: 0 }}
                              animate={{ height: `${height}%` }}
                              transition={{ duration: 0.2 }}
                              title={`Iteration ${point.iteration}: ${point.change.toFixed(6)}`}
                            />
                          );
                        })}
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground text-center">
                        Max change:{' '}
                        {convergenceHistory[convergenceHistory.length - 1]?.change.toFixed(6) ??
                          '0'}
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}

              <Separator />

              <Button variant="outline" className="w-full" onClick={reset}>
                <RotateCcw className="size-4 mr-2" />
                Clear Graph
              </Button>
            </CardContent>
          </Card>

          {/* Preset Graphs */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Preset Graphs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {Object.keys(PRESET_GRAPHS).map((key) => {
                const isLarge = key.startsWith('large');
                const displayName =
                  key === 'large50'
                    ? 'Large (50 nodes)'
                    : key === 'large100'
                      ? 'Large (100 nodes)'
                      : key.charAt(0).toUpperCase() + key.slice(1);

                return (
                  <Button
                    key={key}
                    variant="outline"
                    className="w-full justify-start"
                    onClick={() => loadPreset(key)}
                    disabled={isAnimating}
                  >
                    <ChevronRight className="size-4 mr-2" />
                    {displayName}
                    {isLarge && (
                      <Badge variant="secondary" className="ml-auto text-xs">
                        Performance Test
                      </Badge>
                    )}
                  </Button>
                );
              })}
            </CardContent>
          </Card>

          {/* Statistics */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Statistics</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Max Rank:</span>
                <span className="font-mono font-semibold">{statistics.maxRank.toFixed(4)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Min Rank:</span>
                <span className="font-mono font-semibold">{statistics.minRank.toFixed(4)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Avg Rank:</span>
                <span className="font-mono font-semibold">{statistics.avgRank.toFixed(4)}</span>
              </div>
              <Separator />
              <div className="flex justify-between">
                <span className="text-muted-foreground">Density:</span>
                <span className="font-mono font-semibold">
                  {statistics.totalNodes > 1
                    ? (
                        statistics.totalEdges /
                        (statistics.totalNodes * (statistics.totalNodes - 1))
                      ).toFixed(3)
                    : '0.000'}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Educational Explanation */}
      {showExplanations && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Info className="size-5" />
              Understanding PageRank
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="concept">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="concept">Concept</TabsTrigger>
                <TabsTrigger value="algorithm">Algorithm</TabsTrigger>
                <TabsTrigger value="interpretation">Interpretation</TabsTrigger>
                <TabsTrigger value="tips">Tips</TabsTrigger>
              </TabsList>

              <TabsContent value="concept" className="space-y-3 text-sm break-words">
                <p className="break-words overflow-wrap-break-word">
                  <strong>PageRank</strong> is the algorithm Google used to rank web pages. It
                  measures the importance of nodes based on the link structure of the graph.
                </p>
                <ul className="list-disc list-inside space-y-1 ml-4 break-words">
                  <li className="break-words">
                    A node is important if it's linked to by important nodes
                  </li>
                  <li className="break-words">Links from high-rank nodes carry more weight</li>
                  <li className="break-words">
                    The algorithm simulates a random surfer clicking links
                  </li>
                  <li className="break-words">Node size represents PageRank score</li>
                </ul>
              </TabsContent>

              <TabsContent value="algorithm" className="space-y-3 text-sm font-mono break-words">
                <p className="break-words">
                  <strong>PageRank Formula:</strong>
                </p>
                <div className="bg-muted p-4 rounded-lg text-xs break-words overflow-x-auto">
                  <code className="break-words">PR(A) = (1-d)/N + d × Σ(PR(Ti)/C(Ti))</code>
                </div>
                <ul className="list-disc list-inside space-y-1 ml-4 text-xs break-words">
                  <li className="break-words">d = damping factor (typically 0.85)</li>
                  <li className="break-words">N = total number of nodes</li>
                  <li className="break-words">Ti = nodes that link to A</li>
                  <li className="break-words">C(Ti) = number of outbound links from Ti</li>
                </ul>
              </TabsContent>

              <TabsContent value="interpretation" className="space-y-3 text-sm break-words">
                <p className="break-words">
                  <strong>What the ranks mean:</strong>
                </p>
                <ul className="list-disc list-inside space-y-1 ml-4 break-words">
                  <li className="break-words">
                    <strong>High rank:</strong> Central, authoritative, well-connected
                  </li>
                  <li className="break-words">
                    <strong>Low rank:</strong> Peripheral, less referenced
                  </li>
                  <li className="break-words">
                    <strong>Damping factor:</strong> Probability of following a link vs. random jump
                  </li>
                  <li className="break-words">Rankings are relative within the graph</li>
                </ul>
              </TabsContent>

              <TabsContent value="tips" className="space-y-3 text-sm break-words">
                <p className="break-words">
                  <strong>Try these experiments:</strong>
                </p>
                <ul className="list-disc list-inside space-y-1 ml-4 break-words">
                  <li className="break-words">
                    Load the Star graph to see how a hub becomes highly ranked
                  </li>
                  <li className="break-words">Create a cycle and observe equal distribution</li>
                  <li className="break-words">
                    Add a node that links to everyone but receives no links
                  </li>
                  <li className="break-words">
                    Adjust damping factor to see its effect on rankings
                  </li>
                  <li className="break-words">
                    Build a simple web structure with bidirectional links
                  </li>
                </ul>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
