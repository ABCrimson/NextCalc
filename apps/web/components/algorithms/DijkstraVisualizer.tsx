'use client';

/**
 * Dijkstra's Algorithm Visualizer
 *
 * Interactive visualization of Dijkstra's shortest path algorithm.
 * Renders through the Canvas 2D graph renderer and steps through the search
 * with a shared step player; after a run, clicking a node makes it the start.
 *
 * Algorithm Complexity:
 * - Time: O((V + E) log V) with a binary heap; this demo re-sorts an array queue on each pop
 * - Space: O(V)
 *
 * @example
 * ```tsx
 * <DijkstraVisualizer />
 * ```
 */

import { Info, Zap } from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { GraphLegend } from './GraphLegend';
import { DIJKSTRA_PRESETS, runDijkstra } from './graph-algorithms';
import { StepPlayerControls } from './StepPlayerControls';
import {
  type GraphEdge,
  type GraphNode,
  type NodeId,
  UnifiedGraphRenderer,
} from './UnifiedGraphRenderer';
import { useStepPlayer } from './use-step-player';

export function DijkstraVisualizer() {
  const t = useTranslations('algorithms');
  const instructionsId = useId();
  const presetLabelId = useId();
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [speed, setSpeed] = useState(500);
  const [startNode, setStartNode] = useState<NodeId>(DIJKSTRA_PRESETS[0].start);
  const [endNode, setEndNode] = useState<NodeId>(DIJKSTRA_PRESETS[0].end);

  const preset = DIJKSTRA_PRESETS[selectedPreset] ?? DIJKSTRA_PRESETS[0];

  const algorithmSteps = useMemo(
    () => runDijkstra(preset.nodes, preset.edges, startNode, endNode),
    [preset, startNode, endNode],
  );

  const player = useStepPlayer({ total: algorithmSteps.length, intervalMs: speed });
  const algorithmState = algorithmSteps[Math.min(player.step, algorithmSteps.length - 1)] ?? null;

  const visualNodes: GraphNode[] = useMemo(() => {
    const pathNodes = new Set(algorithmState?.path);

    return preset.nodes.map((node) => {
      let state: GraphNode['state'] = 'unvisited';

      if (pathNodes.has(node.id)) {
        state = 'path';
      } else if (node.id === algorithmState?.current) {
        state = 'current';
      } else if (algorithmState?.visited.has(node.id)) {
        state = 'visited';
      } else if (Number.isFinite(algorithmState?.distances.get(node.id) ?? Infinity)) {
        state = 'frontier';
      }

      // Override for start/end nodes
      if (node.id === startNode) state = 'start';
      if (node.id === endNode) state = 'end';

      const distance = algorithmState?.distances.get(node.id);

      return {
        ...node,
        state,
        ...(distance !== undefined && { distance }),
      };
    });
  }, [preset.nodes, algorithmState, startNode, endNode]);

  const visualEdges: GraphEdge[] = useMemo(() => {
    if (!algorithmState) return preset.edges;

    // Both orientations of every consecutive path pair, built once per state.
    const pathEdges = new Set<string>();
    for (let i = 0; i < algorithmState.path.length - 1; i++) {
      const a = algorithmState.path[i];
      const b = algorithmState.path[i + 1];
      pathEdges.add(`${a}-${b}`);
      pathEdges.add(`${b}-${a}`);
    }

    return preset.edges.map((edge) => {
      let state: GraphEdge['state'] = 'unvisited';

      if (pathEdges.has(`${edge.source}-${edge.target}`)) {
        state = 'path';
      } else if (
        algorithmState.visited.has(edge.source) ||
        algorithmState.visited.has(edge.target)
      ) {
        state = 'visited';
      }

      return { ...edge, state };
    });
  }, [preset.edges, algorithmState]);

  const handleNodeClick = (nodeId: NodeId) => {
    // After a run finishes, clicking any node other than the current start
    // or end makes it the new start node.
    if (algorithmState?.finished && nodeId !== startNode && nodeId !== endNode) {
      setStartNode(nodeId);
      player.reset();
    }
  };

  const totalDistance = algorithmState?.distances.get(endNode);

  const statusText = algorithmState?.finished
    ? algorithmState.path.length > 0
      ? t('dijkstra.viz.pathFound', { distance: totalDistance ?? 0 })
      : t('dijkstra.viz.noPath')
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
        className="space-y-4"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-3xl font-bold bg-linear-to-r/oklab from-blue-600 to-purple-600 bg-clip-text text-transparent">
              {t('dijkstra.title')}
            </h2>
            <p className="text-muted-foreground mt-2">{t('dijkstra.viz.subtitle')}</p>
          </div>

          <div className="flex gap-2">
            <Badge variant="outline" className="bg-blue-500/10 text-blue-700 dark:text-blue-300">
              <Zap className="size-3 mr-1" aria-hidden="true" />
              O((V+E) log V)
            </Badge>
          </div>
        </div>
      </m.div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Visualization */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('player.interactiveVisualization')}</CardTitle>
            <CardDescription>{statusText}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p id={instructionsId} className="text-sm text-muted-foreground">
              {t('dijkstra.viz.instructions')}
            </p>
            <div className="w-full h-[600px] rounded-lg border bg-linear-to-br/oklab from-background to-blue-50 dark:from-background dark:to-blue-950">
              <UnifiedGraphRenderer
                nodes={visualNodes}
                edges={visualEdges}
                config={{
                  showLabels: true,
                  showEdgeWeights: true,
                  showArrows: false,
                  enablePhysics: false,
                }}
                onNodeClick={handleNodeClick}
                ariaLabel={t('dijkstra.viz.canvasLabel')}
                ariaDescribedBy={instructionsId}
              />
            </div>
            <GraphLegend
              states={['unvisited', 'frontier', 'current', 'visited', 'path', 'start', 'end']}
            />
          </CardContent>
        </Card>

        {/* Controls and Info */}
        <div className="space-y-4">
          {/* Controls */}
          <Card>
            <CardHeader>
              <CardTitle>{t('player.controls')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Preset Selection */}
              <div className="space-y-2">
                <span id={presetLabelId} className="text-sm font-medium">
                  {t('player.graphPreset')}
                </span>
                <ToggleGroup
                  type="single"
                  value={selectedPreset.toString()}
                  onValueChange={(v) => {
                    const index = Number.parseInt(v, 10);
                    const next = DIJKSTRA_PRESETS[index];
                    if (!next) return;
                    setSelectedPreset(index);
                    setStartNode(next.start);
                    setEndNode(next.end);
                    player.reset();
                  }}
                  aria-labelledby={presetLabelId}
                  className="grid w-full grid-cols-3"
                >
                  {DIJKSTRA_PRESETS.map((graph, i) => (
                    <ToggleGroupItem
                      key={graph.key}
                      value={i.toString()}
                      aria-label={t(`dijkstra.viz.presets.${graph.key}.name`)}
                    >
                      {i + 1}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="text-sm text-muted-foreground">
                  {t(`dijkstra.viz.presets.${preset.key}.description`)}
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

          {/* Algorithm Info */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="size-5" aria-hidden="true" />
                {t('player.status')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {algorithmState && (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">
                        {t('dijkstra.viz.currentNode')}
                      </span>
                      <Badge variant="outline">
                        {algorithmState.current ?? t('dijkstra.viz.none')}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">
                        {t('dijkstra.viz.visitedNodes')}
                      </span>
                      <Badge variant="outline">{algorithmState.visited.size}</Badge>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">
                        {t('dijkstra.viz.queueSize')}
                      </span>
                      <Badge variant="outline">{algorithmState.queue.length}</Badge>
                    </div>

                    {totalDistance !== undefined && totalDistance !== Infinity && (
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-muted-foreground">
                          {t('dijkstra.viz.totalDistance')}
                        </span>
                        <Badge className="bg-green-500/10 text-green-700 dark:text-green-300">
                          {totalDistance.toFixed(1)}
                        </Badge>
                      </div>
                    )}
                  </div>

                  <Separator />

                  {/* Path */}
                  {algorithmState.path.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-sm font-medium">{t('dijkstra.viz.shortestPath')}</span>
                      <div className="flex flex-wrap gap-1">
                        {algorithmState.path.map((nodeId, i) => (
                          <div key={nodeId} className="flex items-center">
                            <Badge variant="outline" className="bg-green-500/10">
                              {nodeId}
                            </Badge>
                            {i < algorithmState.path.length - 1 && (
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
        </div>
      </div>
    </div>
  );
}
