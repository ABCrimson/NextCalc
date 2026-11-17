'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PageRankEdge, PageRankNode, PageRankNodeId, PageRankScore } from './types';

/**
 * Configuration for graph renderer
 */
export interface GraphRendererConfig {
  /** Canvas width */
  width: number;
  /** Canvas height */
  height: number;
  /** Enable physics simulation */
  enablePhysics: boolean;
  /** Node size scaling factor */
  nodeSizeScale: number;
  /** Edge opacity */
  edgeOpacity: number;
  /** Show labels */
  showLabels: boolean;
  /** Background color */
  backgroundColor: string;
  /** Enable zoom limits */
  minZoom: number;
  maxZoom: number;
}

/**
 * Graph interaction events
 */
export interface GraphInteraction {
  type: 'click' | 'hover' | 'drag' | 'zoom' | 'pan';
  nodeId?: PageRankNodeId;
  position?: { x: number; y: number };
}

/**
 * Props for PageRankGraphRenderer
 */
export interface PageRankGraphRendererProps {
  /** Graph nodes */
  nodes: ReadonlyArray<PageRankNode>;
  /** Graph edges */
  edges: ReadonlyArray<PageRankEdge>;
  /** Currently selected node */
  selectedNode?: PageRankNodeId | null;
  /** Node ranks (for visual scaling) */
  ranks: Map<PageRankNodeId, PageRankScore>;
  /** Renderer configuration */
  config?: Partial<GraphRendererConfig>;
  /** Interaction callback */
  onInteraction?: (interaction: GraphInteraction) => void;
  /** Called once when a drag ends, with the node's final position (layout, not model, changes while dragging). */
  onNodePositionUpdate?: (nodeId: PageRankNodeId, position: { x: number; y: number }) => void;
  /** Custom CSS class */
  className?: string;
}

// ---------------------------------------------------------------------------
// Force-directed layout physics simulation
// ---------------------------------------------------------------------------

class ForceSimulation {
  private nodes: Map<
    PageRankNodeId,
    { x: number; y: number; vx: number; vy: number; fixed: boolean }
  >;
  private edges: Array<{ source: PageRankNodeId; target: PageRankNodeId; weight: number }>;
  private width: number;
  private height: number;

  private readonly springStrength = 0.008;
  private readonly springLength = 120;
  private readonly repulsionStrength = 3500;
  private readonly damping = 0.78;
  private readonly centeringForce = 0.003;

  constructor(
    nodes: ReadonlyArray<PageRankNode>,
    edges: ReadonlyArray<PageRankEdge>,
    width: number,
    height: number,
    previous?: ReadonlyMap<PageRankNodeId, { x: number; y: number }>,
  ) {
    this.width = width;
    this.height = height;
    // Nodes listed in `previous` keep their laid-out position; the rest start at their model position.
    this.nodes = new Map(
      nodes.map((node) => {
        const start = previous?.get(node.id) ?? node.position;
        return [node.id, { x: start.x, y: start.y, vx: 0, vy: 0, fixed: false }];
      }),
    );
    this.edges = edges.map((edge) => ({
      source: edge.source,
      target: edge.target,
      weight: edge.weight,
    }));
  }

  /** Advances the layout one step and returns the mean squared node displacement (px²). */
  tick(): number {
    for (const [, node] of Array.from(this.nodes)) {
      if (!node.fixed) {
        node.vx = 0;
        node.vy = 0;
      }
    }

    const nodeArray = Array.from(this.nodes.entries());

    // Repulsion
    for (let i = 0; i < nodeArray.length; i++) {
      const [, node1] = nodeArray[i]!;
      for (let j = i + 1; j < nodeArray.length; j++) {
        const [, node2] = nodeArray[j]!;
        const dx = node2.x - node1.x;
        const dy = node2.y - node1.y;
        const distSq = dx * dx + dy * dy + 0.01;
        const dist = Math.sqrt(distSq);
        const force = this.repulsionStrength / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        // A pinned node still repels its neighbours; only its own velocity stays untouched.
        if (!node1.fixed) {
          node1.vx -= fx;
          node1.vy -= fy;
        }
        if (!node2.fixed) {
          node2.vx += fx;
          node2.vy += fy;
        }
      }
    }

    // Spring forces
    for (const edge of this.edges) {
      const source = this.nodes.get(edge.source);
      const target = this.nodes.get(edge.target);
      if (!source || !target) continue;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const displacement = (dist - this.springLength * edge.weight) * this.springStrength;
      const fx = (dx / dist) * displacement;
      const fy = (dy / dist) * displacement;
      if (!source.fixed) {
        source.vx += fx;
        source.vy += fy;
      }
      if (!target.fixed) {
        target.vx -= fx;
        target.vy -= fy;
      }
    }

    // Centering
    const centerX = this.width / 2;
    const centerY = this.height / 2;
    for (const [, node] of Array.from(this.nodes)) {
      if (node.fixed) continue;
      node.vx += (centerX - node.x) * this.centeringForce;
      node.vy += (centerY - node.y) * this.centeringForce;
    }

    // Integrate
    let movement = 0;
    for (const [, node] of Array.from(this.nodes)) {
      if (node.fixed) continue;
      const startX = node.x;
      const startY = node.y;
      const maxVel = 8;
      node.vx = Math.max(-maxVel, Math.min(maxVel, node.vx * this.damping));
      node.vy = Math.max(-maxVel, Math.min(maxVel, node.vy * this.damping));
      node.x += node.vx;
      node.y += node.vy;
      const margin = 60;
      if (node.x < margin) node.x = margin;
      if (node.x > this.width - margin) node.x = this.width - margin;
      if (node.y < margin) node.y = margin;
      if (node.y > this.height - margin) node.y = this.height - margin;
      // Measured after clamping: a node pressed against the margin is at rest.
      movement += (node.x - startX) ** 2 + (node.y - startY) ** 2;
    }
    return this.nodes.size === 0 ? 0 : movement / this.nodes.size;
  }

  getPositions(): Map<PageRankNodeId, { x: number; y: number }> {
    const positions = new Map<PageRankNodeId, { x: number; y: number }>();
    for (const [id, node] of Array.from(this.nodes)) {
      positions.set(id, { x: node.x, y: node.y });
    }
    return positions;
  }

  fixNode(nodeId: PageRankNodeId, fixed: boolean): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.fixed = fixed;
      if (!fixed) {
        node.vx = 0;
        node.vy = 0;
      }
    }
  }

  setNodePosition(nodeId: PageRankNodeId, x: number, y: number): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.x = x;
      node.y = y;
      node.vx = 0;
      node.vy = 0;
    }
  }
}

/**
 * Mean squared displacement per frame (px²) below which the layout counts as settled
 * and the animation loop stops; a drag release or a graph change restarts it.
 */
const REST_MOVEMENT = 0.0025;

// ---------------------------------------------------------------------------
// Color utilities
// ---------------------------------------------------------------------------

/** Map normalised rank (0..1) to an OKLCH hue for the cool→vivid palette */
function rankToOklch(normalizedRank: number): { l: number; c: number; h: number } {
  // Low rank = deep blue (hue 260), high rank = vivid rose-violet (hue 310)
  const h = 260 + normalizedRank * 50;
  const c = 0.12 + normalizedRank * 0.16;
  const l = 0.42 + normalizedRank * 0.22;
  return { l, c, h };
}

function oklchStr(l: number, c: number, h: number, a?: number): string {
  return a !== undefined
    ? `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)} / ${a.toFixed(2)})`
    : `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;
}

// ---------------------------------------------------------------------------
// Default config
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: GraphRendererConfig = {
  width: 800,
  height: 600,
  enablePhysics: true,
  nodeSizeScale: 1.0,
  edgeOpacity: 0.55,
  showLabels: true,
  backgroundColor: '#0d0f1a',
  minZoom: 0.25,
  maxZoom: 4.0,
};

// ---------------------------------------------------------------------------
// SVG-based PageRank Graph Renderer
// ---------------------------------------------------------------------------

/**
 * SVG-based force-directed PageRank graph renderer.
 *
 * Replaces the previous Three.js WebGPU implementation with a lightweight,
 * visually rich SVG renderer that eliminates all WebGPU disposal crashes
 * and compatibility issues while providing superior aesthetics for 2D graphs.
 *
 * Features:
 * - OKLCH-aligned gradient node fills with glow halos
 * - SVG filter-based bloom for nodes
 * - Animated edge arrows with proper SVG markers
 * - Drag-to-reposition nodes with force simulation
 * - Pan (drag on background) and zoom (scroll wheel) via viewBox
 * - Crisp text labels at any zoom level
 * - Animated selection ring pulse
 * - requestAnimationFrame-driven physics that stops once the layout settles
 */
export function PageRankGraphRenderer({
  nodes,
  edges,
  selectedNode,
  ranks,
  config: userConfig,
  onInteraction,
  onNodePositionUpdate,
  className,
}: PageRankGraphRendererProps) {
  const prefersReduced = useReducedMotion();
  const t = useTranslations('algorithms.pageRankGraph');
  // Ids of defs referenced through url(#...) are document-global: a per-instance prefix keeps
  // two renderers (or two explorers with the same node ids) from resolving to each other's defs.
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const ids = useMemo(
    () => ({
      glow: `${uid}-glow`,
      selectionGlow: `${uid}-selection-glow`,
      edgeGlow: `${uid}-edge-glow`,
      dotGrid: `${uid}-dot-grid`,
      nodeFill: (nodeId: PageRankNodeId) => `${uid}-ng-${nodeId}`,
      nodeHalo: (nodeId: PageRankNodeId) => `${uid}-nh-${nodeId}`,
      marker: (edgeId: string) => `${uid}-am-${edgeId}`,
    }),
    [uid],
  );
  const config = useMemo(() => ({ ...DEFAULT_CONFIG, ...userConfig }), [userConfig]);

  const svgRef = useRef<SVGSVGElement>(null);
  const simulationRef = useRef<ForceSimulation | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const physicsRef = useRef(config.enablePhysics);
  // The model positions the last simulation was built from; a node keeps its simulated
  // position only while its model position is unchanged.
  const modelPositionsRef = useRef(new Map<PageRankNodeId, { x: number; y: number }>());

  // Positions state drives re-renders on each physics tick and drag move
  const [positions, setPositions] = useState<Map<PageRankNodeId, { x: number; y: number }>>(
    new Map(),
  );

  // Camera: viewBox offset + zoom
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 1.0 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // Drag state (refs to avoid stale closures)
  const isDraggingRef = useRef(false);
  const draggedNodeRef = useRef<PageRankNodeId | null>(null);
  const dragMovedRef = useRef(false);
  const isPanningRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });

  // Hover state
  const [hoveredNode, setHoveredNode] = useState<PageRankNodeId | null>(null);

  // ── Animation loop ──────────────────────────────────────────────────────
  // Ticks only while the layout moves: it stops below REST_MOVEMENT and restarts on a
  // graph change, a pointer press or move on a node, a drag release or physics being
  // switched back on. A pinned node keeps repelling its neighbours.
  const stopLoop = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  const startLoop = useCallback(() => {
    if (!physicsRef.current || animFrameRef.current !== null) return;
    const tick = () => {
      const simulation = simulationRef.current;
      if (!simulation || !physicsRef.current) {
        animFrameRef.current = null;
        return;
      }
      const movement = simulation.tick();
      setPositions(simulation.getPositions());
      animFrameRef.current = movement > REST_MOVEMENT ? requestAnimationFrame(tick) : null;
    };
    animFrameRef.current = requestAnimationFrame(tick);
  }, []);

  // ── Simulation lifecycle ────────────────────────────────────────────────
  useEffect(() => {
    if (nodes.length === 0) return;
    const simulated = simulationRef.current?.getPositions();
    const previous = new Map<PageRankNodeId, { x: number; y: number }>();
    for (const node of nodes) {
      const model = modelPositionsRef.current.get(node.id);
      const position = simulated?.get(node.id);
      if (position && model && model.x === node.position.x && model.y === node.position.y) {
        previous.set(node.id, position);
      }
    }
    simulationRef.current = new ForceSimulation(
      nodes,
      edges,
      config.width,
      config.height,
      previous,
    );
    modelPositionsRef.current = new Map(nodes.map((n) => [n.id, n.position]));
    // Prime positions immediately
    setPositions(simulationRef.current.getPositions());
    startLoop();
  }, [nodes, edges, config.width, config.height, startLoop]);

  useEffect(() => {
    physicsRef.current = config.enablePhysics;
    if (config.enablePhysics) startLoop();
    else stopLoop();
  }, [config.enablePhysics, startLoop, stopLoop]);

  useEffect(() => stopLoop, [stopLoop]);

  // ── Derived data ────────────────────────────────────────────────────────
  const maxRank = useMemo(
    () => Math.max(...Array.from(ranks.values()).map((r) => r as number), 0.001),
    [ranks],
  );

  // ── ViewBox ─────────────────────────────────────────────────────────────
  const viewBox = useMemo(() => {
    const w = config.width / camera.zoom;
    const h = config.height / camera.zoom;
    const x = camera.x - w / 2;
    const y = camera.y - h / 2;
    return `${x} ${y} ${w} ${h}`;
  }, [config.width, config.height, camera]);

  // Center camera on first layout
  const hasCenteredRef = useRef(false);
  useEffect(() => {
    if (hasCenteredRef.current || positions.size === 0) return;
    hasCenteredRef.current = true;
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const pos of Array.from(positions.values())) {
      if (pos.x < minX) minX = pos.x;
      if (pos.x > maxX) maxX = pos.x;
      if (pos.y < minY) minY = pos.y;
      if (pos.y > maxY) maxY = pos.y;
    }
    setCamera((prev) => ({ ...prev, x: (minX + maxX) / 2, y: (minY + maxY) / 2 }));
  }, [positions]);

  // ── Pointer → SVG coordinate conversion ─────────────────────────────────
  const pointerToSVG = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }, []);

  // ── Interaction handlers ────────────────────────────────────────────────
  const handlePointerDown = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      const target = event.target as SVGElement;
      const nodeId = target
        .closest('[data-node-id]')
        ?.getAttribute('data-node-id') as PageRankNodeId | null;

      if (nodeId) {
        isDraggingRef.current = true;
        dragMovedRef.current = false;
        draggedNodeRef.current = nodeId;
        simulationRef.current?.fixNode(nodeId, true);
        onInteraction?.({ type: 'click', nodeId });
        (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
        startLoop();
      } else {
        isPanningRef.current = true;
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
      }
    },
    [onInteraction, startLoop],
  );

  const handlePointerMove = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      if (isDraggingRef.current && draggedNodeRef.current) {
        const svgPos = pointerToSVG(event.clientX, event.clientY);
        const simulation = simulationRef.current;
        if (simulation) {
          simulation.setNodePosition(draggedNodeRef.current, svgPos.x, svgPos.y);
          setPositions(simulation.getPositions());
        }
        dragMovedRef.current = true;
        onInteraction?.({ type: 'drag', nodeId: draggedNodeRef.current, position: svgPos });
        startLoop();
      } else if (isPanningRef.current) {
        const dx = event.clientX - lastPointerRef.current.x;
        const dy = event.clientY - lastPointerRef.current.y;
        lastPointerRef.current = { x: event.clientX, y: event.clientY };
        setCamera((prev) => ({
          ...prev,
          x: prev.x - dx / prev.zoom,
          y: prev.y - dy / prev.zoom,
        }));
        onInteraction?.({ type: 'pan' });
      }
    },
    [pointerToSVG, onInteraction, startLoop],
  );

  const handlePointerUp = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      const released = draggedNodeRef.current;
      if (released) {
        const simulation = simulationRef.current;
        simulation?.fixNode(released, false);
        // The model learns the new position once, not on every pointer move.
        const finalPosition = simulation?.getPositions().get(released);
        if (dragMovedRef.current && finalPosition) onNodePositionUpdate?.(released, finalPosition);
        dragMovedRef.current = false;
      }
      isDraggingRef.current = false;
      draggedNodeRef.current = null;
      isPanningRef.current = false;
      (event.currentTarget as SVGSVGElement).releasePointerCapture(event.pointerId);
      // The neighbours of a released node relax towards it.
      if (released) startLoop();
    },
    [startLoop, onNodePositionUpdate],
  );

  const emitZoom = useEffectEvent(() => onInteraction?.({ type: 'zoom' }));

  // React registers `wheel` as a passive listener, which ignores preventDefault and lets the
  // page scroll while the graph zooms. A native non-passive listener can cancel the scroll.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY > 0 ? 0.88 : 1.14;
      setCamera((prev) => ({
        ...prev,
        zoom: Math.max(config.minZoom, Math.min(config.maxZoom, prev.zoom * factor)),
      }));
      emitZoom();
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [config.minZoom, config.maxZoom]);

  const handleNodeKeyDown = useCallback(
    (event: KeyboardEvent<SVGGElement>, nodeId: PageRankNodeId) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onInteraction?.({ type: 'click', nodeId });
      }
    },
    [onInteraction],
  );

  // ── Render ──────────────────────────────────────────────────────────────
  const edgePairs = useMemo(
    () =>
      edges.map((e) => ({
        edge: e,
        key: e.id,
      })),
    [edges],
  );

  // SVG defs (gradients, filters, markers, grid tile) change with the graph and the
  // ranks, never with positions, so physics frames reuse them.
  const defs = useMemo(
    () => (
      <defs>
        {/* Bloom glow filter for nodes */}
        <filter id={ids.glow} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
          <feColorMatrix in="blur" type="saturate" values="2.5" result="saturated" />
          <feMerge>
            <feMergeNode in="saturated" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Subtle glow for selected node pulse ring */}
        <filter id={ids.selectionGlow} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="blur" />
          <feColorMatrix in="blur" type="saturate" values="3" result="sat" />
          <feMerge>
            <feMergeNode in="sat" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Edge glow filter */}
        <filter id={ids.edgeGlow} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        {/* Node gradients */}
        {nodes.map((node) => {
          const rank = (ranks.get(node.id) as number) ?? 0;
          const nr = rank / maxRank;
          const { l, c, h } = rankToOklch(nr);
          return (
            <radialGradient
              key={`ng-${node.id}`}
              id={ids.nodeFill(node.id)}
              cx="35%"
              cy="30%"
              r="65%"
            >
              <stop
                offset="0%"
                stopColor={oklchStr(Math.min(l + 0.22, 0.9), Math.min(c + 0.04, 0.35), h)}
              />
              <stop offset="55%" stopColor={oklchStr(l, c, h)} />
              <stop offset="100%" stopColor={oklchStr(Math.max(l - 0.14, 0.15), c, h)} />
            </radialGradient>
          );
        })}

        {/* Node outer glow gradients (used for halo) */}
        {nodes.map((node) => {
          const rank = (ranks.get(node.id) as number) ?? 0;
          const nr = rank / maxRank;
          const { l, c, h } = rankToOklch(nr);
          return (
            <radialGradient
              key={`nh-${node.id}`}
              id={ids.nodeHalo(node.id)}
              cx="50%"
              cy="50%"
              r="50%"
            >
              <stop offset="0%" stopColor={oklchStr(l + 0.1, c + 0.06, h, 0.35)} />
              <stop offset="100%" stopColor={oklchStr(l, c, h, 0)} />
            </radialGradient>
          );
        })}

        {/* Edge arrow markers — one per edge colored by source rank */}
        {edgePairs.map(({ edge, key }) => {
          const srcRank = (ranks.get(edge.source) as number) ?? 0;
          const nr = srcRank / maxRank;
          const { l, c, h } = rankToOklch(nr);
          return (
            <marker
              key={`am-${key}`}
              id={ids.marker(edge.id)}
              markerWidth="10"
              markerHeight="8"
              refX="9"
              refY="4"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <polygon
                points="0,0.5 10,4 0,7.5"
                fill={oklchStr(l + 0.15, c, h, config.edgeOpacity + 0.2)}
              />
            </marker>
          );
        })}

        {/* Dot grid tile: one 40px cell, repeated by the background fill */}
        <pattern
          id={ids.dotGrid}
          x="-20"
          y="-20"
          width="40"
          height="40"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="20" cy="20" r="1" fill="white" />
        </pattern>
      </defs>
    ),
    [nodes, edgePairs, ranks, maxRank, config.edgeOpacity, ids],
  );

  return (
    <div
      className={className}
      style={{
        width: config.width,
        height: config.height,
        position: 'relative',
        touchAction: 'none',
      }}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: an <svg> cannot be a <fieldset>; role="group" labels the interactive graph */}
      <svg
        ref={svgRef}
        viewBox={viewBox}
        width={config.width}
        height={config.height}
        role="group"
        aria-label={t('canvasLabel')}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
        }}
        className="cursor-grab active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {defs}

        {/* ── Background grid (subtle) ────────────────────────────────── */}
        <rect x={-5000} y={-5000} width={10000} height={10000} fill={config.backgroundColor} />
        {/* Dot grid */}
        <rect
          x={-820}
          y={-620}
          width={1640}
          height={1240}
          fill={`url(#${ids.dotGrid})`}
          opacity="0.06"
        />

        {/* ── Edges ───────────────────────────────────────────────────── */}
        <g>
          {edgePairs.map(({ edge, key }) => {
            const sourcePos = positions.get(edge.source);
            const targetPos = positions.get(edge.target);
            if (!sourcePos || !targetPos) return null;

            const srcRank = (ranks.get(edge.source) as number) ?? 0;
            const tgtRank = (ranks.get(edge.target) as number) ?? 0;
            const srcNr = srcRank / maxRank;
            const tgtNr = tgtRank / maxRank;
            const srcRadius = (18 + srcNr * 36) * config.nodeSizeScale;
            const tgtRadius = (18 + tgtNr * 36) * config.nodeSizeScale;

            const dx = targetPos.x - sourcePos.x;
            const dy = targetPos.y - sourcePos.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const dirX = dx / dist;
            const dirY = dy / dist;

            const sx = sourcePos.x + dirX * (srcRadius + 2);
            const sy = sourcePos.y + dirY * (srcRadius + 2);
            const ex = targetPos.x - dirX * (tgtRadius + 14);
            const ey = targetPos.y - dirY * (tgtRadius + 14);

            const { l, c, h } = rankToOklch(srcNr);

            return (
              <line
                key={key}
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke={oklchStr(l + 0.12, c * 0.8, h, config.edgeOpacity)}
                strokeWidth="2.5"
                strokeLinecap="round"
                markerEnd={`url(#${ids.marker(edge.id)})`}
                filter={`url(#${ids.edgeGlow})`}
              />
            );
          })}
        </g>

        {/* ── Nodes ───────────────────────────────────────────────────── */}
        <AnimatePresence>
          {nodes.map((node) => {
            const pos = positions.get(node.id);
            if (!pos) return null;

            const rank = (ranks.get(node.id) as number) ?? 0;
            const nr = rank / maxRank;
            const radius = (18 + nr * 36) * config.nodeSizeScale;
            const isSelected = selectedNode === node.id;
            const isHovered = hoveredNode === node.id;
            const { l, c, h } = rankToOklch(nr);

            return (
              <m.g
                key={node.id}
                data-node-id={node.id}
                role="button"
                tabIndex={0}
                aria-label={t('nodeLabel', { label: node.label, rank: rank.toFixed(3) })}
                aria-pressed={isSelected}
                onKeyDown={(event) => handleNodeKeyDown(event, node.id)}
                {...(prefersReduced
                  ? {}
                  : { initial: { scale: 0, opacity: 0 }, exit: { scale: 0, opacity: 0 } })}
                animate={{ scale: 1, opacity: 1 }}
                transition={
                  prefersReduced ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 22 }
                }
                style={{ cursor: 'pointer' }}
                onPointerEnter={() => {
                  setHoveredNode(node.id);
                  onInteraction?.({ type: 'hover', nodeId: node.id });
                }}
                onPointerLeave={() => setHoveredNode(null)}
              >
                {/* Outer glow halo */}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={radius * 1.8}
                  fill={`url(#${ids.nodeHalo(node.id)})`}
                  style={{ pointerEvents: 'none' }}
                />

                {/* Selection pulse ring */}
                {isSelected && (
                  <m.circle
                    cx={pos.x}
                    cy={pos.y}
                    r={radius + 8}
                    fill="none"
                    stroke={oklchStr(l + 0.25, c + 0.05, h, 0.7)}
                    strokeWidth="3"
                    filter={`url(#${ids.selectionGlow})`}
                    initial={{ r: radius + 4, opacity: 0.9 }}
                    animate={{
                      r: [radius + 6, radius + 12, radius + 6],
                      opacity: [0.8, 0.3, 0.8],
                    }}
                    transition={
                      prefersReduced
                        ? { duration: 0 }
                        : { duration: 2, repeat: Infinity, ease: 'easeInOut' }
                    }
                  />
                )}

                {/* Main node circle */}
                <circle
                  data-node-id={node.id}
                  cx={pos.x}
                  cy={pos.y}
                  r={isHovered ? radius * 1.06 : radius}
                  fill={`url(#${ids.nodeFill(node.id)})`}
                  stroke={oklchStr(Math.min(l + 0.28, 0.92), c * 0.9, h, isSelected ? 0.9 : 0.5)}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  filter={`url(#${ids.glow})`}
                  style={{
                    transition: 'r 0.15s ease-out, stroke-width 0.15s ease-out',
                  }}
                />

                {/* Specular highlight */}
                <ellipse
                  cx={pos.x - radius * 0.2}
                  cy={pos.y - radius * 0.25}
                  rx={radius * 0.45}
                  ry={radius * 0.35}
                  fill="white"
                  opacity="0.12"
                  style={{ pointerEvents: 'none' }}
                />

                {/* Node label */}
                {config.showLabels && (
                  <>
                    <text
                      x={pos.x}
                      y={pos.y + 1}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={Math.max(10, Math.min(14, radius * 0.5))}
                      fontWeight="700"
                      fill="white"
                      style={{ pointerEvents: 'none', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}
                    >
                      {node.label}
                    </text>
                    <text
                      x={pos.x}
                      y={pos.y + radius + 16}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="600"
                      fill={oklchStr(l + 0.3, c * 0.6, h)}
                      style={{ pointerEvents: 'none' }}
                    >
                      {rank.toFixed(3)}
                    </text>
                  </>
                )}
              </m.g>
            );
          })}
        </AnimatePresence>
      </svg>

      {/* Zoom indicator */}
      <div
        style={{
          position: 'absolute',
          bottom: 12,
          right: 12,
          padding: '4px 10px',
          background: 'rgba(0,0,0,0.55)',
          backdropFilter: 'blur(8px)',
          borderRadius: 8,
          fontSize: 11,
          color: 'rgba(255,255,255,0.7)',
          fontFamily: 'monospace',
          userSelect: 'none',
        }}
      >
        {Math.round(camera.zoom * 100)}%
      </div>
    </div>
  );
}
