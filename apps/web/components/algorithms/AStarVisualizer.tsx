'use client';

/**
 * A* Search Algorithm Visualizer
 *
 * Interactive visualization of the A* pathfinding algorithm on grid presets.
 * Renders through the Canvas 2D graph renderer and steps through the search
 * with a shared step player; the statistics card shows the open- and
 * closed-set sizes and the path length.
 *
 * Algorithm Complexity:
 * - Time: O(b^d) where b is branching factor, d is depth
 * - Space: O(b^d)
 *
 * @example
 * ```tsx
 * <AStarVisualizer />
 * ```
 */

import { Compass, Info } from 'lucide-react';
import { m } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { GraphLegend } from './GraphLegend';
import {
  ASTAR_SCENARIOS,
  generateGridGraph,
  HEURISTIC_TYPES,
  type HeuristicType,
  runAStar,
} from './graph-algorithms';
import { StepPlayerControls } from './StepPlayerControls';
import { type GraphEdge, type GraphNode, UnifiedGraphRenderer } from './UnifiedGraphRenderer';
import { useStepPlayer } from './use-step-player';

function isHeuristicType(value: string): value is HeuristicType {
  return (HEURISTIC_TYPES as readonly string[]).includes(value);
}

export function AStarVisualizer() {
  const t = useTranslations('algorithms');
  const instructionsId = useId();
  const heuristicId = useId();
  const scenarioLabelId = useId();
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [heuristicType, setHeuristicType] = useState<HeuristicType>('manhattan');
  const [speed, setSpeed] = useState(300);

  const scenario = ASTAR_SCENARIOS[selectedPreset] ?? ASTAR_SCENARIOS[0];
  const { nodes, edges } = useMemo(
    () => generateGridGraph(scenario.rows, scenario.cols, scenario.obstacles),
    [scenario],
  );

  const algorithmSteps = useMemo(
    () => runAStar(nodes, edges, scenario.start, scenario.end, heuristicType),
    [nodes, edges, scenario, heuristicType],
  );

  const player = useStepPlayer({ total: algorithmSteps.length, intervalMs: speed });
  const algorithmState = algorithmSteps[Math.min(player.step, algorithmSteps.length - 1)] ?? null;

  const visualNodes: GraphNode[] = useMemo(() => {
    if (!algorithmState) return nodes;

    const pathNodes = new Set(algorithmState.path);

    return nodes.map((node) => {
      let state: GraphNode['state'] = 'unvisited';

      if (pathNodes.has(node.id)) {
        state = 'path';
      } else if (node.id === algorithmState.current) {
        state = 'current';
      } else if (algorithmState.closedSet.has(node.id)) {
        state = 'visited';
      } else if (algorithmState.openSet.has(node.id)) {
        state = 'frontier';
      }

      if (node.id === scenario.start) state = 'start';
      if (node.id === scenario.end) state = 'end';

      const fScore = algorithmState.fScore.get(node.id);
      const gScore = algorithmState.gScore.get(node.id);

      return {
        ...node,
        state,
        ...(fScore !== undefined && { heuristic: fScore }),
        ...(gScore !== undefined && { distance: gScore }),
      };
    });
  }, [nodes, algorithmState, scenario]);

  const visualEdges: GraphEdge[] = useMemo(() => {
    if (!algorithmState) return edges;

    // Both orientations of every consecutive path pair, built once per state.
    const pathEdges = new Set<string>();
    for (let i = 0; i < algorithmState.path.length - 1; i++) {
      const a = algorithmState.path[i];
      const b = algorithmState.path[i + 1];
      pathEdges.add(`${a}-${b}`);
      pathEdges.add(`${b}-${a}`);
    }

    return edges.map((edge) => {
      let state: GraphEdge['state'] = 'unvisited';

      if (pathEdges.has(`${edge.source}-${edge.target}`)) {
        state = 'path';
      } else if (
        algorithmState.closedSet.has(edge.source) ||
        algorithmState.closedSet.has(edge.target)
      ) {
        state = 'visited';
      }

      return { ...edge, state };
    });
  }, [edges, algorithmState]);

  // A path of n nodes takes n - 1 moves; its cost is the end node's g-score.
  const pathMoves = Math.max((algorithmState?.path.length ?? 0) - 1, 0);
  const pathCost = algorithmState?.gScore.get(scenario.end) ?? 0;

  const statusText = algorithmState?.finished
    ? algorithmState.path.length > 0
      ? t('astar.pathFound', { moves: pathMoves, cost: pathCost })
      : t('astar.viz.noPath')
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
            <h2 className="text-3xl font-bold bg-linear-to-r/oklab from-purple-600 to-pink-600 bg-clip-text text-transparent">
              {t('astar.title')}
            </h2>
            <p className="text-muted-foreground mt-2">{t('astar.viz.subtitle')}</p>
          </div>

          <div className="flex gap-2">
            <Badge
              variant="outline"
              className="bg-purple-500/10 text-purple-700 dark:text-purple-300"
            >
              <Compass className="size-3 mr-1" aria-hidden="true" />
              {t('astar.viz.badge')}
            </Badge>
          </div>
        </div>
      </m.div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Visualization */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('astar.viz.canvasTitle')}</CardTitle>
            <CardDescription>{statusText}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p id={instructionsId} className="text-sm text-muted-foreground">
              {t('astar.viz.instructions')}
            </p>
            <div className="w-full h-[600px] rounded-lg border bg-linear-to-br/oklab from-purple-50 to-pink-50 dark:from-purple-950 dark:to-pink-950">
              <UnifiedGraphRenderer
                nodes={visualNodes}
                edges={visualEdges}
                config={{
                  showLabels: false,
                  showEdgeWeights: false,
                  showArrows: false,
                  enablePhysics: false,
                  nodeRadius: 20,
                }}
                ariaLabel={t('astar.viz.canvasLabel')}
                ariaDescribedBy={instructionsId}
              />
            </div>
            <GraphLegend
              states={['unvisited', 'frontier', 'current', 'visited', 'path', 'start', 'end']}
            />
          </CardContent>
        </Card>

        {/* Controls */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('player.controls')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Scenario */}
              <div className="space-y-2">
                <span id={scenarioLabelId} className="text-sm font-medium">
                  {t('astar.viz.scenario')}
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
                  aria-labelledby={scenarioLabelId}
                  className="grid w-full grid-cols-3"
                >
                  {ASTAR_SCENARIOS.map((preset, i) => (
                    <ToggleGroupItem
                      key={preset.key}
                      value={i.toString()}
                      aria-label={t(`astar.viz.presets.${preset.key}`)}
                    >
                      {i + 1}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              {/* Heuristic */}
              <div className="space-y-2">
                <Label htmlFor={heuristicId}>{t('astar.viz.heuristic')}</Label>
                <Select
                  value={heuristicType}
                  onValueChange={(v) => {
                    if (!isHeuristicType(v)) return;
                    setHeuristicType(v);
                    player.reset();
                  }}
                >
                  <SelectTrigger id={heuristicId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HEURISTIC_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {t(`astar.viz.heuristics.${type}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <Separator />

              <StepPlayerControls
                player={player}
                total={algorithmSteps.length}
                speedMs={speed}
                onSpeedChange={setSpeed}
                speedRange={{ min: 50, max: 1000, step: 50 }}
              />
            </CardContent>
          </Card>

          {/* Stats */}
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
                    <span className="text-sm text-muted-foreground">{t('astar.viz.openSet')}</span>
                    <Badge variant="outline">{algorithmState.openSet.size}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {t('astar.viz.closedSet')}
                    </span>
                    <Badge variant="outline">{algorithmState.closedSet.size}</Badge>
                  </div>
                  {algorithmState.path.length > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">
                        {t('astar.viz.pathLength')}
                      </span>
                      <Badge className="bg-green-500/10 text-green-700">{pathMoves}</Badge>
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
