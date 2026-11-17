'use client';

/**
 * Graph Traversal Visualizer (BFS & DFS)
 *
 * Interactive visualization comparing Breadth-First Search and Depth-First Search
 * on directed presets, rendered through the Canvas 2D graph renderer and
 * stepped with a shared step player; clicking a node restarts from it.
 *
 * Algorithms:
 * - BFS: O(V + E) time, O(V) space
 * - DFS: O(V + E) time, O(V) space
 *
 * @example
 * ```tsx
 * <GraphTraversalVisualizer />
 * ```
 */

import { GitBranch, Info, Layers, TrendingDown } from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { GraphLegend } from './GraphLegend';
import { runTraversal, TRAVERSAL_PRESETS, type TraversalType } from './graph-algorithms';
import { StepPlayerControls } from './StepPlayerControls';
import {
  type GraphEdge,
  type GraphNode,
  type NodeId,
  UnifiedGraphRenderer,
} from './UnifiedGraphRenderer';
import { useStepPlayer } from './use-step-player';

export function GraphTraversalVisualizer() {
  const t = useTranslations('algorithms');
  const instructionsId = useId();
  const algorithmLabelId = useId();
  const structureLabelId = useId();
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [traversalType, setTraversalType] = useState<TraversalType>('bfs');
  const [speed, setSpeed] = useState(500);
  const [startNode, setStartNode] = useState<NodeId>(TRAVERSAL_PRESETS[0].start);

  const preset = TRAVERSAL_PRESETS[selectedPreset] ?? TRAVERSAL_PRESETS[0];

  const algorithmSteps = useMemo(
    () => runTraversal(traversalType, preset.edges, startNode),
    [preset, startNode, traversalType],
  );

  const player = useStepPlayer({ total: algorithmSteps.length, intervalMs: speed });
  const algorithmState = algorithmSteps[Math.min(player.step, algorithmSteps.length - 1)] ?? null;

  const visualNodes: GraphNode[] = useMemo(() => {
    if (!algorithmState) return preset.nodes;

    return preset.nodes.map((node) => {
      let state: GraphNode['state'] = 'unvisited';

      if (node.id === algorithmState.current) {
        state = 'current';
      } else if (algorithmState.visited.has(node.id)) {
        state = 'visited';
      } else if (algorithmState.queue.includes(node.id)) {
        state = 'frontier';
      }

      if (node.id === startNode) state = 'start';

      const visitIndex = algorithmState.order.indexOf(node.id);
      return {
        ...node,
        state,
        ...(visitIndex !== -1 && { badge: `(${visitIndex + 1})` }),
      };
    });
  }, [preset.nodes, algorithmState, startNode]);

  const visualEdges: GraphEdge[] = useMemo(() => {
    if (!algorithmState) return preset.edges;

    return preset.edges.map((edge) => {
      let state: GraphEdge['state'] = 'unvisited';

      if (algorithmState.visited.has(edge.source) && algorithmState.visited.has(edge.target)) {
        state = 'visited';
      } else if (algorithmState.current === edge.source || algorithmState.current === edge.target) {
        state = 'current';
      }

      return { ...edge, state };
    });
  }, [preset.edges, algorithmState]);

  const handleNodeClick = (nodeId: NodeId) => {
    setStartNode(nodeId);
    player.reset();
  };

  const statusText = algorithmState?.finished
    ? t('graphTraversal.viz.complete', { count: algorithmState.visited.size })
    : t('player.stepOf', { current: player.step + 1, total: algorithmSteps.length });

  return (
    <div className="w-full space-y-6">
      <p role="status" aria-live="polite" className="sr-only">
        {statusText}
      </p>

      {/* Header */}
      <m.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-3xl font-bold bg-linear-to-r/oklab from-green-600 to-teal-600 bg-clip-text text-transparent">
              {t('graphTraversal.title')}
            </h2>
            <p className="text-muted-foreground mt-2">{t('graphTraversal.viz.subtitle')}</p>
          </div>

          <div className="flex gap-2">
            <Badge variant="outline" className="bg-green-500/10 text-green-700 dark:text-green-300">
              {traversalType === 'bfs' ? (
                <>
                  <Layers className="size-3 mr-1" aria-hidden="true" />
                  BFS
                </>
              ) : (
                <>
                  <TrendingDown className="size-3 mr-1" aria-hidden="true" />
                  DFS
                </>
              )}
            </Badge>
          </div>
        </div>
      </m.div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Visualization */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              {traversalType === 'bfs'
                ? t('graphTraversal.viz.bfsTitle')
                : t('graphTraversal.viz.dfsTitle')}
            </CardTitle>
            <CardDescription>{statusText}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p id={instructionsId} className="text-sm text-muted-foreground">
              {t('graphTraversal.viz.instructions')}
            </p>
            <div className="w-full h-[600px] rounded-lg border bg-linear-to-br/oklab from-green-50 to-teal-50 dark:from-green-950 dark:to-teal-950">
              <UnifiedGraphRenderer
                nodes={visualNodes}
                edges={visualEdges}
                config={{
                  showLabels: true,
                  showEdgeWeights: false,
                  showArrows: true,
                  enablePhysics: false,
                }}
                onNodeClick={handleNodeClick}
                ariaLabel={t('graphTraversal.viz.canvasLabel')}
                ariaDescribedBy={instructionsId}
              />
            </div>
            <GraphLegend states={['unvisited', 'frontier', 'current', 'visited', 'start']} />
          </CardContent>
        </Card>

        {/* Controls */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('player.controls')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Algorithm Selection */}
              <div className="space-y-2">
                <span id={algorithmLabelId} className="text-sm font-medium">
                  {t('graphTraversal.viz.algorithm')}
                </span>
                <ToggleGroup
                  type="single"
                  value={traversalType}
                  onValueChange={(v) => {
                    if (v !== 'bfs' && v !== 'dfs') return;
                    setTraversalType(v);
                    player.reset();
                  }}
                  aria-labelledby={algorithmLabelId}
                  className="grid w-full grid-cols-2"
                >
                  <ToggleGroupItem value="bfs">
                    <Layers className="size-4 mr-2" aria-hidden="true" />
                    BFS
                  </ToggleGroupItem>
                  <ToggleGroupItem value="dfs">
                    <TrendingDown className="size-4 mr-2" aria-hidden="true" />
                    DFS
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              {/* Graph Preset */}
              <div className="space-y-2">
                <span id={structureLabelId} className="text-sm font-medium">
                  {t('graphTraversal.viz.structure')}
                </span>
                <ToggleGroup
                  type="single"
                  value={selectedPreset.toString()}
                  onValueChange={(v) => {
                    const index = Number.parseInt(v, 10);
                    const next = TRAVERSAL_PRESETS[index];
                    if (!next) return;
                    setSelectedPreset(index);
                    setStartNode(next.start);
                    player.reset();
                  }}
                  aria-labelledby={structureLabelId}
                  className="grid w-full grid-cols-3"
                >
                  {TRAVERSAL_PRESETS.map((graph, i) => (
                    <ToggleGroupItem
                      key={graph.key}
                      value={i.toString()}
                      aria-label={t(`graphTraversal.viz.presets.${graph.key}.name`)}
                    >
                      {i + 1}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="text-sm text-muted-foreground">
                  {t(`graphTraversal.viz.presets.${preset.key}.description`)}
                </p>
              </div>

              <Separator />

              <StepPlayerControls
                player={player}
                total={algorithmSteps.length}
                speedMs={speed}
                onSpeedChange={setSpeed}
                speedRange={{ min: 100, max: 2000, step: 100 }}
              />
            </CardContent>
          </Card>

          {/* Statistics */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="size-5" aria-hidden="true" />
                {t('player.statistics')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {algorithmState && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {t('graphTraversal.viz.visitedNodes')}
                    </span>
                    <Badge variant="outline">{algorithmState.visited.size}</Badge>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {traversalType === 'bfs'
                        ? t('graphTraversal.viz.queueSize')
                        : t('graphTraversal.viz.stackSize')}
                    </span>
                    <Badge variant="outline">{algorithmState.queue.length}</Badge>
                  </div>

                  {traversalType === 'bfs' && algorithmState.level !== undefined && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">
                        {t('graphTraversal.viz.currentLevel')}
                      </span>
                      <Badge variant="outline">{algorithmState.level}</Badge>
                    </div>
                  )}

                  <Separator />

                  {/* Traversal Order */}
                  {algorithmState.order.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-sm font-medium">{t('graphTraversal.viz.order')}</span>
                      <div className="flex flex-wrap gap-1">
                        {algorithmState.order.map((nodeId, i) => (
                          <div key={nodeId} className="flex items-center">
                            <Badge variant="outline" className="bg-green-500/10">
                              {nodeId}
                            </Badge>
                            {i < algorithmState.order.length - 1 && (
                              <span className="mx-1 text-muted-foreground" aria-hidden="true">
                                →
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Algorithm Comparison */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="size-5" aria-hidden="true" />
                {t('graphTraversal.viz.comparison')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <Layers className="size-4 mt-1 text-green-600" aria-hidden="true" />
                  <div>
                    <p className="font-medium text-sm">{t('graphTraversal.viz.bfsName')}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('graphTraversal.viz.bfsSummary')}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <TrendingDown className="size-4 mt-1 text-teal-600" aria-hidden="true" />
                  <div>
                    <p className="font-medium text-sm">{t('graphTraversal.viz.dfsName')}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('graphTraversal.viz.dfsSummary')}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
