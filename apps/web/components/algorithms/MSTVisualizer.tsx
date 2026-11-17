'use client';

/**
 * Minimum Spanning Tree Visualizer (Kruskal's Algorithm)
 *
 * Interactive visualization of Kruskal's algorithm for finding the
 * minimum spanning tree of a weighted undirected graph, rendered through the
 * Canvas 2D graph renderer and stepped with a shared step player.
 *
 * Algorithm Complexity:
 * - Time: O(E log E) due to edge sorting
 * - Space: O(V) for union-find structure
 *
 * @example
 * ```tsx
 * <MSTVisualizer />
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
import { cn } from '@/lib/utils';
import { MST_PRESETS, runKruskal } from './graph-algorithms';
import { StepPlayerControls } from './StepPlayerControls';
import { type GraphEdge, type GraphNode, UnifiedGraphRenderer } from './UnifiedGraphRenderer';
import { useStepPlayer } from './use-step-player';

export function MSTVisualizer() {
  const t = useTranslations('algorithms');
  const instructionsId = useId();
  const presetLabelId = useId();
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [speed, setSpeed] = useState(800);

  const preset = MST_PRESETS[selectedPreset] ?? MST_PRESETS[0];

  const algorithmSteps = useMemo(() => runKruskal(preset.nodes, preset.edges), [preset]);

  const player = useStepPlayer({ total: algorithmSteps.length, intervalMs: speed });
  const algorithmState = algorithmSteps[Math.min(player.step, algorithmSteps.length - 1)] ?? null;

  // Every node ends up in the spanning tree.
  const visualNodes: GraphNode[] = useMemo(
    () => preset.nodes.map((node) => ({ ...node, state: 'visited' as const })),
    [preset.nodes],
  );

  const visualEdges: GraphEdge[] = useMemo(() => {
    if (!algorithmState) return preset.edges;

    return preset.edges.map((edge) => {
      let state: GraphEdge['state'] = 'unvisited';

      if (algorithmState.mstEdges.has(edge.id)) {
        state = 'path'; // Green for MST edges
      } else if (edge.id === algorithmState.currentEdge) {
        state = 'current'; // Yellow for current edge
      } else if (algorithmState.rejectedEdges.has(edge.id)) {
        state = 'visited'; // Purple for rejected edges
      }

      return { ...edge, state };
    });
  }, [preset.edges, algorithmState]);

  const statusText = algorithmState?.finished
    ? t('mst.viz.complete', { weight: algorithmState.totalWeight })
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
            <h2 className="text-3xl font-bold bg-linear-to-r/oklab from-emerald-600 to-green-600 bg-clip-text text-transparent">
              {t('mst.title')}
            </h2>
            <p className="text-muted-foreground mt-2">{t('mst.viz.subtitle')}</p>
          </div>

          <div className="flex gap-2">
            <Badge
              variant="outline"
              className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            >
              <Zap className="size-3 mr-1" aria-hidden="true" />
              O(E log E)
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
              {t('mst.viz.instructions')}
            </p>
            <div className="w-full h-[600px] rounded-lg border bg-linear-to-br/oklab from-emerald-50 to-green-50 dark:from-emerald-950 dark:to-green-950">
              <UnifiedGraphRenderer
                nodes={visualNodes}
                edges={visualEdges}
                config={{
                  showLabels: true,
                  showEdgeWeights: true,
                  showArrows: false,
                  enablePhysics: false,
                }}
                ariaLabel={t('mst.viz.canvasLabel')}
                ariaDescribedBy={instructionsId}
              />
            </div>
          </CardContent>
        </Card>

        {/* Controls */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('player.controls')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Graph Preset */}
              <div className="space-y-2">
                <span id={presetLabelId} className="text-sm font-medium">
                  {t('player.graphPreset')}
                </span>
                <ToggleGroup
                  type="single"
                  value={selectedPreset.toString()}
                  onValueChange={(v) => {
                    // Pressing the selected item again reports ''; the selection stays
                    if (v === '') return;
                    setSelectedPreset(Number.parseInt(v, 10));
                    player.reset();
                  }}
                  aria-labelledby={presetLabelId}
                  className="grid w-full grid-cols-3"
                >
                  {MST_PRESETS.map((graph, i) => (
                    <ToggleGroupItem
                      key={graph.key}
                      value={i.toString()}
                      aria-label={t(`mst.viz.presets.${graph.key}.name`)}
                    >
                      {i + 1}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="text-sm text-muted-foreground">
                  {t(`mst.viz.presets.${preset.key}.description`)}
                </p>
              </div>

              <Separator />

              <StepPlayerControls
                player={player}
                total={algorithmSteps.length}
                speedMs={speed}
                onSpeedChange={setSpeed}
                speedRange={{ min: 200, max: 2000, step: 100 }}
              />
            </CardContent>
          </Card>

          {/* Statistics */}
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
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('mst.viz.mstEdges')}</span>
                    <Badge variant="outline">{algorithmState.mstEdges.size}</Badge>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {t('mst.viz.rejectedEdges')}
                    </span>
                    <Badge variant="outline">{algorithmState.rejectedEdges.size}</Badge>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {t('mst.viz.totalWeight')}
                    </span>
                    <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      {algorithmState.totalWeight.toFixed(1)}
                    </Badge>
                  </div>

                  <Separator />

                  {/* Edge List */}
                  {algorithmState.sortedEdges.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-sm font-medium">{t('mst.viz.sortedEdges')}</span>
                      <div className="max-h-[200px] overflow-y-auto space-y-1">
                        {algorithmState.sortedEdges.map((edge) => {
                          const inMST = algorithmState.mstEdges.has(edge.id);
                          const rejected = algorithmState.rejectedEdges.has(edge.id);
                          const current = algorithmState.currentEdge === edge.id;

                          return (
                            <div
                              key={edge.id}
                              className={cn(
                                'flex items-center justify-between p-2 rounded text-sm',
                                current && 'bg-amber-500/20 ring-2 ring-amber-500',
                                inMST && !current && 'bg-emerald-500/10',
                                rejected && !current && 'bg-purple-500/10 opacity-60',
                              )}
                            >
                              <span className="font-mono">
                                {edge.source} - {edge.target}
                              </span>
                              <Badge variant="outline" className="ml-2">
                                {edge.weight?.toFixed(1)}
                              </Badge>
                            </div>
                          );
                        })}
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
