'use client';

/**
 * Unified Graph Renderer (Canvas 2D)
 *
 * The main canvas draws edges (with arrows and weights), nodes, labels and
 * distances; an overlay canvas draws edge-flow particles and node ripples.
 * Optional force-directed physics runs on the CPU.
 *
 * Positions, velocities and drag pins live in a renderer-owned simulation map
 * keyed by node id. Each new `nodes` prop is merged into it by id: known nodes
 * keep their simulated state while their prop coordinates stay the same and
 * take the visual fields from the prop; a changed prop position re-places the
 * node; new nodes start at their prop position or at a seed derived from their
 * id. The renderer never writes to its props.
 *
 * Frames are drawn on demand: a frame is requested when anything drawn changes
 * (props, pan, zoom, hover, drag), and the loop keeps running only while
 * something moves (physics settling, particles, ripples). Nothing is drawn
 * while the page is hidden or the graph is scrolled out of view, and reduced
 * motion turns off particles and ripples.
 */

import { Hand, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { plexSans } from '@/styles/fonts';

// ============================================================================
// Particle System Types
// ============================================================================

interface RendererParticle {
  /** Index into the edges array */
  edgeIndex: number;
  /** Progress along edge: 0 = source node, 1 = target node */
  t: number;
  /** Fraction of edge length per millisecond */
  speed: number;
  opacity: number;
  /** Radius in canvas-world units (before pan/zoom) */
  radius: number;
  color: string;
  direction: 1 | -1;
  trail: number[];
}

interface RendererRipple {
  nodeId: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  opacity: number;
  color: string;
}

interface ParticleSystemState {
  particles: RendererParticle[];
  ripples: RendererRipple[];
}

const RENDERER_TRAIL_LENGTH = 6;
const RENDERER_MAX_PARTICLES = 500;

function rendererGetEdgeColor(state: GraphEdge['state']): string {
  switch (state) {
    case 'current':
      return 'rgba(251, 191, 36, 0.85)';
    case 'path':
      return 'rgba(74, 222, 128, 0.85)';
    case 'visited':
      return 'rgba(167, 139, 250, 0.85)';
    default:
      return 'rgba(148, 163, 184, 0.4)';
  }
}

function rendererBezierPoint(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  t: number,
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
    y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2,
  };
}

/** Straight-line midpoint perpendicular offset for a slight curve matching the
 *  simple straight edges the renderer draws. Since the renderer uses straight
 *  lines (not bezier), cx/cy are just the midpoint with zero offset. */
function rendererEdgeControl(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
): { cx: number; cy: number } {
  return { cx: (sx + tx) / 2, cy: (sy + ty) / 2 };
}

// ============================================================================
// Types and Interfaces
// ============================================================================

export type NodeId = string;
export type EdgeId = string;

export interface GraphNode {
  id: NodeId;
  label: string;
  /** Short text drawn on a line below the node, e.g. the visit order of a traversal. */
  badge?: string;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number;
  fy?: number;
  state?: 'unvisited' | 'frontier' | 'current' | 'visited' | 'path' | 'start' | 'end';
  weight?: number;
  heuristic?: number;
  distance?: number;
}

/** Every visual state a node can take. */
export type NodeState = NonNullable<GraphNode['state']>;

export interface GraphEdge {
  id: EdgeId;
  source: NodeId;
  target: NodeId;
  weight?: number;
  directed?: boolean;
  state?: 'unvisited' | 'current' | 'visited' | 'path';
}

export interface GraphConfig {
  width?: number;
  height?: number;
  backgroundColor?: string;
  nodeRadius?: number;
  showLabels?: boolean;
  showEdgeWeights?: boolean;
  showArrows?: boolean;
  enablePhysics?: boolean;
  forceStrength?: number;
}

export interface GraphInteraction {
  type: 'node-click' | 'node-drag-start' | 'node-drag' | 'node-drag-end' | 'canvas-click';
  nodeId?: NodeId;
  position?: { x: number; y: number };
}

export interface UnifiedGraphRendererProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  config?: GraphConfig;
  onInteraction?: (interaction: GraphInteraction) => void;
  onNodeClick?: (nodeId: NodeId) => void;
  className?: string;
  /** Enable/disable edge flow particles and node ripple effects */
  showParticles?: boolean;
  /** Accessible name of the canvas; defaults to a generic translated label. */
  ariaLabel?: string;
  /** Id of an element that describes the current state, e.g. a live step summary. */
  ariaDescribedBy?: string;
}

// ============================================================================
// Color Palette
// ============================================================================

/** Dash pattern of the stroke that marks a frontier node. */
export const FRONTIER_DASH: readonly number[] = [4, 3];

/** Node fill, stroke and glow per state; the canvas and the legend read the same table. */
export const NODE_STATE_STYLE: Readonly<
  Record<NodeState, { readonly fill: string; readonly stroke: string; readonly glow: string }>
> = {
  unvisited: {
    fill: 'rgba(147, 197, 253, 0.9)',
    stroke: 'rgba(96, 165, 250, 1)',
    glow: 'rgba(96, 165, 250, 0.4)',
  },
  // Unvisited fill with an amber dashed stroke; drawn without glow.
  frontier: {
    fill: 'rgba(147, 197, 253, 0.9)',
    stroke: 'rgba(245, 158, 11, 1)',
    glow: 'rgba(245, 158, 11, 0)',
  },
  current: {
    fill: 'rgba(251, 191, 36, 0.95)',
    stroke: 'rgba(245, 158, 11, 1)',
    glow: 'rgba(245, 158, 11, 0.6)',
  },
  visited: {
    fill: 'rgba(196, 181, 253, 0.9)',
    stroke: 'rgba(167, 139, 250, 1)',
    glow: 'rgba(167, 139, 250, 0.3)',
  },
  path: {
    fill: 'rgba(134, 239, 172, 0.95)',
    stroke: 'rgba(74, 222, 128, 1)',
    glow: 'rgba(74, 222, 128, 0.5)',
  },
  start: {
    fill: 'rgba(252, 165, 165, 0.95)',
    stroke: 'rgba(248, 113, 113, 1)',
    glow: 'rgba(248, 113, 113, 0.5)',
  },
  end: {
    fill: 'rgba(134, 239, 172, 0.95)',
    stroke: 'rgba(34, 197, 94, 1)',
    glow: 'rgba(34, 197, 94, 0.6)',
  },
};

const COLORS = {
  node: NODE_STATE_STYLE,
  edge: {
    unvisited: 'rgba(148, 163, 184, 0.5)',
    current: 'rgba(251, 191, 36, 0.9)',
    visited: 'rgba(167, 139, 250, 0.7)',
    path: 'rgba(74, 222, 128, 0.9)',
  },
  label: {
    text: '#1e293b',
    background: 'rgba(255, 255, 255, 0.95)',
    border: 'rgba(148, 163, 184, 0.3)',
  },
};

// ============================================================================
// Physics Simulation
// ============================================================================

/** Below this speed (px per frame) on every node the layout counts as settled. */
const PHYSICS_REST_SPEED = 0.05;

/** Distance kept between nodes and the canvas edge by physics and seed positions. */
const LAYOUT_MARGIN = 50;

/**
 * A node as the renderer simulates it: the prop's visual fields plus a
 * renderer-owned position, velocity and drag pin (`fx`/`fy`, null when free).
 */
interface SimNode extends Omit<GraphNode, 'x' | 'y' | 'vx' | 'vy' | 'fx' | 'fy'> {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  /** The prop's x when this node was last reconciled (undefined when the prop gave none). */
  propX: number | undefined;
  /** The prop's y when this node was last reconciled (undefined when the prop gave none). */
  propY: number | undefined;
}

/** FNV-1a 32-bit hash of a string. */
function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A stable start position for a node the parent placed nowhere, inside the layout margin. */
function seedPosition(id: NodeId, width: number, height: number): { x: number; y: number } {
  const hx = hashString(id);
  const hy = hashString(`${id}\u0000y`);
  const spanX = Math.max(0, width - 2 * LAYOUT_MARGIN);
  const spanY = Math.max(0, height - 2 * LAYOUT_MARGIN);
  return {
    x: LAYOUT_MARGIN + (hx / 0xffffffff) * spanX,
    y: LAYOUT_MARGIN + (hy / 0xffffffff) * spanY,
  };
}

/**
 * Merges the `nodes` prop into the simulation map by id. A known id whose prop
 * coordinates are the same as last time keeps its simulated position, velocity
 * and pin and takes every other field from the prop. A new id, or a known id
 * whose prop position changed, is (re-)placed at the prop position or a seed.
 * Ids missing from the prop are dropped.
 */
function reconcileSimNodes(
  sim: Map<NodeId, SimNode>,
  nodes: readonly GraphNode[],
  width: number,
  height: number,
): void {
  const present = new Set<NodeId>();
  for (const node of nodes) {
    present.add(node.id);
    const { x, y, vx, vy, fx, fy, ...visual } = node;
    const previous = sim.get(node.id);
    if (previous && previous.propX === x && previous.propY === y) {
      sim.set(node.id, {
        ...visual,
        x: previous.x,
        y: previous.y,
        vx: previous.vx,
        vy: previous.vy,
        fx: previous.fx,
        fy: previous.fy,
        propX: x,
        propY: y,
      });
      continue;
    }
    const seed =
      x === undefined || y === undefined ? seedPosition(node.id, width, height) : undefined;
    sim.set(node.id, {
      ...visual,
      x: x ?? seed?.x ?? 0,
      y: y ?? seed?.y ?? 0,
      vx: vx ?? 0,
      vy: vy ?? 0,
      fx: fx ?? null,
      fy: fy ?? null,
      propX: x,
      propY: y,
    });
  }
  for (const id of sim.keys()) {
    if (!present.has(id)) sim.delete(id);
  }
}

/** Advances the force layout one step and returns the fastest node's speed. */
function applyForces(
  sim: Map<NodeId, SimNode>,
  edges: readonly GraphEdge[],
  config: Required<GraphConfig>,
): number {
  const { forceStrength, width, height } = config;
  const alpha = 0.3;
  const nodes = Array.from(sim.values());

  for (const [i, a] of nodes.entries()) {
    for (const b of nodes.slice(i + 1)) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 1;
      const force = (forceStrength * 100) / (distance * distance);
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;
      a.vx -= fx * alpha;
      a.vy -= fy * alpha;
      b.vx += fx * alpha;
      b.vy += fy * alpha;
    }
  }

  for (const edge of edges) {
    const source = sim.get(edge.source);
    const target = sim.get(edge.target);
    if (!source || !target) continue;
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || 1;
    const targetDistance = 100;
    const force = (distance - targetDistance) * 0.1 * forceStrength;
    const fx = (dx / distance) * force;
    const fy = (dy / distance) * force;
    source.vx += fx * alpha;
    source.vy += fy * alpha;
    target.vx -= fx * alpha;
    target.vy -= fy * alpha;
  }

  const centerX = width / 2;
  const centerY = height / 2;
  for (const node of nodes) {
    node.vx += (centerX - node.x) * 0.01 * alpha;
    node.vy += (centerY - node.y) * 0.01 * alpha;
  }

  let maxSpeed = 0;
  for (const node of nodes) {
    if (node.fx !== null && node.fy !== null) {
      node.x = node.fx;
      node.y = node.fy;
    } else {
      node.x = Math.max(LAYOUT_MARGIN, Math.min(width - LAYOUT_MARGIN, node.x + node.vx));
      node.y = Math.max(LAYOUT_MARGIN, Math.min(height - LAYOUT_MARGIN, node.y + node.vy));
    }
    node.vx *= 0.9;
    node.vy *= 0.9;
    maxSpeed = Math.max(maxSpeed, Math.hypot(node.vx, node.vy));
  }
  return maxSpeed;
}

// ============================================================================
// Main Component
// ============================================================================

export function UnifiedGraphRenderer({
  nodes,
  edges,
  config = {},
  onInteraction,
  onNodeClick,
  className,
  showParticles = true,
  ariaLabel,
  ariaDescribedBy,
}: UnifiedGraphRendererProps) {
  const t = useTranslations('algorithms.graphView');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  /** Pending requestAnimationFrame id; undefined when no frame is scheduled. */
  const animationFrameRef = useRef<number | undefined>(undefined);
  /** Timestamp of the previous frame of the running loop; null when the loop is idle. */
  const lastFrameTimeRef = useRef<number | null>(null);
  /** False while the graph is scrolled out of the viewport. */
  const inViewRef = useRef(true);
  const particleStateRef = useRef<ParticleSystemState>({ particles: [], ripples: [] });
  // Track previous edge states to detect transitions
  const prevEdgeStatesRef = useRef<Map<string, GraphEdge['state']>>(new Map());
  const prevNodeStatesRef = useRef<Map<string, GraphNode['state']>>(new Map());

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [draggedNode, setDraggedNode] = useState<NodeId | null>(null);
  // A press on a node that never travels past the tap slop is a click, not a drag.
  const nodePressRef = useRef<{ x: number; y: number } | null>(null);
  const nodeDragMovedRef = useRef(false);
  const [hoveredNode, setHoveredNode] = useState<NodeId | null>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const prefersReducedMotion = useReducedMotion() ?? false;
  /** Flow particles and ripples are decoration: off when disabled or under reduced motion. */
  const particlesEnabled = showParticles && !prefersReducedMotion;

  const fullConfig: Required<GraphConfig> = useMemo(
    () => ({
      width: config.width ?? dimensions.width,
      height: config.height ?? dimensions.height,
      backgroundColor: config.backgroundColor ?? 'transparent',
      nodeRadius: config.nodeRadius ?? 24,
      showLabels: config.showLabels ?? true,
      showEdgeWeights: config.showEdgeWeights ?? false,
      showArrows: config.showArrows ?? true,
      enablePhysics: config.enablePhysics ?? true,
      forceStrength: config.forceStrength ?? 1,
    }),
    [config, dimensions],
  );

  /** Renderer-owned simulation state; drawing, physics and hit testing read only this. */
  const simRef = useRef(new Map<NodeId, SimNode>());

  // Merge each new `nodes` prop into the simulation. Declared before the redraw effect so the
  // frame it requests sees the merged map.
  useEffect(() => {
    reconcileSimNodes(simRef.current, nodes, fullConfig.width, fullConfig.height);
  }, [nodes, fullConfig.width, fullConfig.height]);

  // -------------------------------------------------------------------------
  // Canvas 2D render
  // -------------------------------------------------------------------------
  const render2D = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const { width, height, nodeRadius, showLabels, showEdgeWeights, showArrows } = fullConfig;
    // Resizing the canvas resets its transform; draw in CSS pixels at device resolution.
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    const sim = simRef.current;

    for (const edge of edges) {
      const source = sim.get(edge.source);
      const target = sim.get(edge.target);
      if (!source || !target) continue;
      const { x: sx, y: sy } = source;
      const { x: tx, y: ty } = target;
      const state = edge.state ?? 'unvisited';
      ctx.strokeStyle = COLORS.edge[state];
      ctx.lineWidth = state === 'current' || state === 'path' ? 3 : 2;
      if (state === 'current' || state === 'path') {
        ctx.shadowBlur = 10;
        ctx.shadowColor = ctx.strokeStyle;
      }
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (edge.directed && showArrows) {
        const angle = Math.atan2(ty - sy, tx - sx);
        const arrowLength = 15;
        const arrowWidth = 8;
        const arrowX = tx - Math.cos(angle) * (nodeRadius + 5);
        const arrowY = ty - Math.sin(angle) * (nodeRadius + 5);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(arrowX, arrowY);
        ctx.lineTo(
          arrowX - arrowLength * Math.cos(angle) + arrowWidth * Math.sin(angle),
          arrowY - arrowLength * Math.sin(angle) - arrowWidth * Math.cos(angle),
        );
        ctx.lineTo(
          arrowX - arrowLength * Math.cos(angle) - arrowWidth * Math.sin(angle),
          arrowY - arrowLength * Math.sin(angle) + arrowWidth * Math.cos(angle),
        );
        ctx.closePath();
        ctx.fill();
      }

      if (showEdgeWeights && edge.weight !== undefined) {
        const midX = (sx + tx) / 2;
        const midY = (sy + ty) / 2;
        ctx.font = `12px ${plexSans.style.fontFamily}`;
        ctx.fillStyle = COLORS.label.background;
        ctx.strokeStyle = COLORS.label.border;
        ctx.lineWidth = 1;
        const text = edge.weight.toFixed(1);
        const metrics = ctx.measureText(text);
        const padding = 4;
        ctx.fillRect(
          midX - metrics.width / 2 - padding,
          midY - 10,
          metrics.width + padding * 2,
          20,
        );
        ctx.strokeRect(
          midX - metrics.width / 2 - padding,
          midY - 10,
          metrics.width + padding * 2,
          20,
        );
        ctx.fillStyle = COLORS.label.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, midX, midY);
      }
    }

    for (const node of sim.values()) {
      const { x, y } = node;
      const state = node.state ?? 'unvisited';
      const colors = COLORS.node[state];
      const isHovered = hoveredNode === node.id;
      const radius = isHovered ? nodeRadius * 1.1 : nodeRadius;
      const isFrontier = state === 'frontier';
      ctx.shadowBlur = isFrontier ? 0 : isHovered ? 20 : 12;
      ctx.shadowColor = colors.glow;
      ctx.fillStyle = colors.fill;
      ctx.strokeStyle = colors.stroke;
      ctx.lineWidth = isFrontier || !isHovered ? 2 : 3;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      if (isFrontier) ctx.setLineDash([...FRONTIER_DASH]);
      ctx.stroke();
      if (isFrontier) ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      if (showLabels) {
        ctx.font = `bold 14px ${plexSans.style.fontFamily}`;
        ctx.fillStyle = COLORS.label.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.label, x, y);
        // Secondary lines stack below the node; fillText does not break lines.
        let lineY = y + radius + 12;
        if (node.badge !== undefined) {
          ctx.font = `bold 11px ${plexSans.style.fontFamily}`;
          ctx.fillStyle = COLORS.label.text;
          ctx.fillText(node.badge, x, lineY);
          lineY += 13;
        }
        if (node.distance !== undefined) {
          ctx.font = `10px ${plexSans.style.fontFamily}`;
          ctx.fillStyle = COLORS.label.text;
          ctx.fillText(`d:${node.distance.toFixed(1)}`, x, lineY);
        }
      }
    }
    ctx.restore();
  }, [edges, fullConfig, zoom, pan, hoveredNode]);

  // -------------------------------------------------------------------------
  // Particle system: sync state from edge/node states each frame
  // -------------------------------------------------------------------------
  const updateParticles = useCallback(
    (deltaTime: number) => {
      if (!particlesEnabled) {
        particleStateRef.current.particles = [];
        particleStateRef.current.ripples = [];
        prevEdgeStatesRef.current.clear();
        prevNodeStatesRef.current.clear();
        return;
      }

      const state = particleStateRef.current;

      // Detect newly activated edges → spawn particles
      const activeEdgeIndices = new Set<number>();
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i]!;
        const edgeState = edge.state ?? 'unvisited';
        const prevState = prevEdgeStatesRef.current.get(edge.id);

        if (edgeState === 'current' || edgeState === 'path') {
          activeEdgeIndices.add(i);
          // Newly activated edge — ensure we have particles on it
          const existing = state.particles.filter((p) => p.edgeIndex === i);
          const targetCount = Math.min(
            4,
            Math.max(1, Math.floor(RENDERER_MAX_PARTICLES / Math.max(1, edges.length))),
          );
          const needed = targetCount - existing.length;
          const particleColor = rendererGetEdgeColor(edgeState);
          const isDirected = edge.directed ?? false;
          const speed = 0.0005 + Math.random() * 0.0003;

          for (let k = 0; k < needed && state.particles.length < RENDERER_MAX_PARTICLES; k++) {
            const tOff = (existing.length + k) / Math.max(1, targetCount);
            state.particles.push({
              edgeIndex: i,
              t: tOff,
              speed,
              opacity: 0.6 + Math.random() * 0.2,
              radius: 2 + Math.random() * 1.2,
              color: particleColor,
              direction: isDirected ? 1 : Math.random() > 0.5 ? 1 : -1,
              trail: [],
            });
          }

          // Detect transition to active: newly became current/path
          if (prevState !== edgeState && (prevState === 'unvisited' || prevState === undefined)) {
            // Update color of existing particles on this edge
            for (const p of state.particles) {
              if (p.edgeIndex === i) p.color = particleColor;
            }
          }
        }

        prevEdgeStatesRef.current.set(edge.id, edgeState);
      }

      // Remove particles on edges that are no longer active
      state.particles = state.particles.filter((p) => activeEdgeIndices.has(p.edgeIndex));

      // Detect newly activated nodes → spawn ripples
      const sim = simRef.current;
      for (const node of sim.values()) {
        const nodeState = node.state ?? 'unvisited';
        const prevState = prevNodeStatesRef.current.get(node.id);
        if (nodeState !== 'unvisited' && nodeState !== prevState) {
          const nodeColor = COLORS.node[nodeState].stroke;
          const existingRipple = state.ripples.findIndex((r) => r.nodeId === node.id);
          if (existingRipple !== -1) state.ripples.splice(existingRipple, 1);
          state.ripples.push({
            nodeId: node.id,
            x: node.x,
            y: node.y,
            radius: fullConfig.nodeRadius,
            maxRadius: fullConfig.nodeRadius * 3.5,
            opacity: 0.75,
            color: nodeColor,
          });
        }
        prevNodeStatesRef.current.set(node.id, nodeState);
      }

      // Advance ripple animations
      const dt = Math.min(deltaTime, 50);
      state.ripples = state.ripples.filter((r) => {
        r.radius += dt * 0.06;
        r.opacity -= dt * 0.00085;
        return r.opacity > 0 && r.radius < r.maxRadius;
      });

      // Advance particle positions and trails
      for (const particle of state.particles) {
        const edge = edges[particle.edgeIndex];
        if (!edge) continue;
        const from = sim.get(edge.source);
        const to = sim.get(edge.target);
        if (!from || !to) continue;

        particle.t += particle.speed * dt * particle.direction;

        if (particle.direction === 1 && particle.t >= 1) {
          if (edge.directed) {
            particle.t = 0;
          } else {
            particle.t = 1;
            particle.direction = -1;
          }
        } else if (particle.direction === -1 && particle.t <= 0) {
          particle.t = 0;
          particle.direction = 1;
        }

        particle.trail.push(particle.t);
        if (particle.trail.length > RENDERER_TRAIL_LENGTH) {
          particle.trail.shift();
        }
      }
    },
    [particlesEnabled, edges, fullConfig.nodeRadius],
  );

  // -------------------------------------------------------------------------
  // Particle rendering on the overlay canvas
  // -------------------------------------------------------------------------
  const renderParticles = useCallback(() => {
    const canvas = particleCanvasRef.current;
    const mainCanvas = canvasRef.current;
    if (!canvas || !mainCanvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    if (!particlesEnabled) return;

    const state = particleStateRef.current;
    const sim = simRef.current;

    // Apply the same pan/zoom transform as the main canvas
    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // Draw ripples
    for (const ripple of state.ripples) {
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
      const alpha = Math.max(0, ripple.opacity);
      ctx.strokeStyle = ripple.color.replace(/rgba?\([^)]+\)/, (m) =>
        m.replace(/[\d.]+\)$/, `${alpha})`),
      );
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }

    // Draw particles
    for (const particle of state.particles) {
      const edge = edges[particle.edgeIndex];
      if (!edge) continue;
      const from = sim.get(edge.source);
      const to = sim.get(edge.target);
      if (!from || !to) continue;

      const { x: sx, y: sy } = from;
      const { x: tx, y: ty } = to;
      const { cx, cy } = rendererEdgeControl(sx, sy, tx, ty);

      // Draw trail
      for (let i = 0; i < particle.trail.length - 1; i++) {
        const trailT = particle.trail[i]!;
        const trailPt = rendererBezierPoint(sx, sy, cx, cy, tx, ty, trailT);
        const trailAlpha = particle.opacity * (i / RENDERER_TRAIL_LENGTH) * 0.35;
        const trailRadius = particle.radius * (0.4 + 0.6 * (i / RENDERER_TRAIL_LENGTH));
        ctx.beginPath();
        ctx.arc(trailPt.x, trailPt.y, Math.max(0.5, trailRadius), 0, Math.PI * 2);
        ctx.fillStyle = particle.color.replace(/[\d.]+\)$/, `${Math.max(0, trailAlpha)})`);
        ctx.fill();
      }

      // Draw particle head with glow
      const pt = rendererBezierPoint(sx, sy, cx, cy, tx, ty, particle.t);

      ctx.save();
      ctx.shadowBlur = particle.radius * 3;
      ctx.shadowColor = particle.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.8, particle.radius), 0, Math.PI * 2);
      ctx.fillStyle = particle.color.replace(/[\d.]+\)$/, `${particle.opacity})`);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }, [particlesEnabled, edges, pan, zoom]);

  // -------------------------------------------------------------------------
  // On-demand frame loop
  // -------------------------------------------------------------------------

  /** Draws one frame; returns true while something is still moving. */
  const drawFrame = useEffectEvent((deltaTime: number): boolean => {
    // A dragged node moves with the pointer, so the loop runs for the whole drag.
    const dragLive = draggedNode !== null;
    const physicsLive =
      fullConfig.enablePhysics &&
      !dragLive &&
      applyForces(simRef.current, edges, fullConfig) > PHYSICS_REST_SPEED;
    render2D();
    updateParticles(deltaTime);
    renderParticles();
    const { particles, ripples } = particleStateRef.current;
    return dragLive || physicsLive || particles.length > 0 || ripples.length > 0;
  });

  const isDrawable = () => inViewRef.current && document.visibilityState !== 'hidden';

  const runFrame = useEffectEvent((time: number) => {
    animationFrameRef.current = undefined;
    if (!isDrawable()) {
      lastFrameTimeRef.current = null;
      return;
    }
    const last = lastFrameTimeRef.current;
    // The first frame after idle advances animations by one nominal 60 Hz frame.
    const deltaTime = last === null ? 1000 / 60 : time - last;
    lastFrameTimeRef.current = time;
    if (drawFrame(deltaTime)) {
      animationFrameRef.current = requestAnimationFrame((t) => runFrame(t));
    } else {
      lastFrameTimeRef.current = null;
    }
  });

  /** Requests a frame unless one is pending or the graph cannot be seen. */
  const requestDraw = useEffectEvent(() => {
    if (animationFrameRef.current !== undefined || !isDrawable()) return;
    animationFrameRef.current = requestAnimationFrame((t) => runFrame(t));
  });

  // Redraw whenever anything that is drawn changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the dependencies are the triggers for a redraw; `requestDraw` reads their latest values itself.
  useEffect(() => {
    requestDraw();
  }, [
    nodes,
    edges,
    fullConfig,
    pan,
    zoom,
    hoveredNode,
    draggedNode,
    particlesEnabled,
    prefersReducedMotion,
  ]);

  // Pause while the page is hidden or the graph is scrolled out of view.
  useEffect(() => {
    const container = containerRef.current;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') requestDraw();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let observer: IntersectionObserver | undefined;
    if (container && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        inViewRef.current = entry.isIntersecting;
        if (entry.isIntersecting) requestDraw();
      });
      observer.observe(container);
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      observer?.disconnect();
      if (animationFrameRef.current !== undefined) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = undefined;
      }
      lastFrameTimeRef.current = null;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Resize observer
  // -------------------------------------------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setDimensions({ width, height });
        const canvas = canvasRef.current;
        const dpr = window.devicePixelRatio || 1;
        if (canvas) {
          canvas.width = width * dpr;
          canvas.height = height * dpr;
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
        }
        // Also resize the particle overlay canvas
        const pCanvas = particleCanvasRef.current;
        if (pCanvas) {
          pCanvas.width = width * dpr;
          pCanvas.height = height * dpr;
          pCanvas.style.width = `${width}px`;
          pCanvas.style.height = `${height}px`;
        }
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // -------------------------------------------------------------------------
  // Mouse interaction handlers
  // -------------------------------------------------------------------------
  const getPointerPos = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left - pan.x) / zoom,
        y: (e.clientY - rect.top - pan.y) / zoom,
      };
    },
    [zoom, pan],
  );

  const findNodeAtPosition = useCallback(
    (x: number, y: number): SimNode | null => {
      for (const node of simRef.current.values()) {
        if (Math.hypot(node.x - x, node.y - y) <= fullConfig.nodeRadius) return node;
      }
      return null;
    },
    [fullConfig.nodeRadius],
  );

  const handlePointerDown = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      const pos = getPointerPos(e);
      const node = findNodeAtPosition(pos.x, pos.y);
      // Capture keeps move and up events flowing when the pointer leaves the canvas.
      e.currentTarget.setPointerCapture(e.pointerId);
      if (node) {
        nodeDragMovedRef.current = false;
        nodePressRef.current = { x: e.clientX, y: e.clientY };
        setDraggedNode(node.id);
        node.fx = node.x;
        node.fy = node.y;
        onInteraction?.({ type: 'node-drag-start', nodeId: node.id, position: pos });
      } else {
        setIsDragging(true);
        setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      }
    },
    [getPointerPos, findNodeAtPosition, pan, onInteraction],
  );

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      const pos = getPointerPos(e);
      if (draggedNode) {
        const press = nodePressRef.current;
        if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 3) {
          nodeDragMovedRef.current = true;
        }
        const node = simRef.current.get(draggedNode);
        if (node) {
          // Pin for the physics step and move now, so the node follows with physics off too.
          node.fx = pos.x;
          node.fy = pos.y;
          node.x = pos.x;
          node.y = pos.y;
        }
        onInteraction?.({ type: 'node-drag', nodeId: draggedNode, position: pos });
      } else if (isDragging) {
        setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
      } else {
        const node = findNodeAtPosition(pos.x, pos.y);
        setHoveredNode(node?.id ?? null);
      }
    },
    [getPointerPos, draggedNode, isDragging, dragStart, findNodeAtPosition, onInteraction],
  );

  const handlePointerUp = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const pos = getPointerPos(e);
      if (draggedNode) {
        const node = simRef.current.get(draggedNode);
        if (node) {
          // Release the pin; the node stays where it was dropped.
          node.fx = null;
          node.fy = null;
          node.vx = 0;
          node.vy = 0;
        }
        onInteraction?.({ type: 'node-drag-end', nodeId: draggedNode, position: pos });
        if (!nodeDragMovedRef.current && e.type !== 'pointercancel') {
          onNodeClick?.(draggedNode);
          onInteraction?.({ type: 'node-click', nodeId: draggedNode, position: pos });
        }
        nodePressRef.current = null;
        setDraggedNode(null);
      } else if (!isDragging && e.type !== 'pointercancel') {
        const node = findNodeAtPosition(pos.x, pos.y);
        if (node) {
          onNodeClick?.(node.id);
          onInteraction?.({ type: 'node-click', nodeId: node.id, position: pos });
        } else {
          onInteraction?.({ type: 'canvas-click', position: pos });
        }
      }
      setIsDragging(false);
    },
    [getPointerPos, draggedNode, isDragging, findNodeAtPosition, onNodeClick, onInteraction],
  );

  // React registers `wheel` as a passive listener, which ignores preventDefault and lets the
  // page scroll while the graph zooms. A native non-passive listener can cancel the scroll.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      setZoom((prev) => Math.max(0.1, Math.min(3, prev * delta)));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const selectNode = useCallback(
    (nodeId: NodeId) => {
      onNodeClick?.(nodeId);
      onInteraction?.({ type: 'node-click', nodeId });
    },
    [onNodeClick, onInteraction],
  );

  const handleZoomIn = useCallback(() => setZoom((prev) => Math.min(3, prev * 1.2)), []);
  const handleZoomOut = useCallback(() => setZoom((prev) => Math.max(0.1, prev / 1.2)), []);
  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  return (
    <div ref={containerRef} className={cn('relative size-full', className)}>
      <canvas
        ref={canvasRef}
        className="size-full cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHoveredNode(null)}
        role="img"
        aria-label={ariaLabel ?? t('canvasLabel')}
        aria-describedby={ariaDescribedBy}
      />
      {/* Keyboard and screen-reader path: the canvas is pointer-only, so every node is also a button. */}
      <ul className="sr-only" aria-label={t('nodeListLabel')}>
        {nodes.map((node) => {
          const state = t(`state.${node.state ?? 'unvisited'}`);
          return (
            <li key={node.id}>
              <button type="button" onClick={() => selectNode(node.id)}>
                {node.distance !== undefined
                  ? t('nodeItemDistance', {
                      label: node.label,
                      state,
                      distance: node.distance.toFixed(1),
                    })
                  : t('nodeItem', { label: node.label, state })}
              </button>
            </li>
          );
        })}
      </ul>
      {/* Particle overlay canvas — pointer-events:none so main canvas interactions still work */}
      <canvas
        ref={particleCanvasRef}
        aria-hidden="true"
        tabIndex={-1}
        className="absolute inset-0 size-full pointer-events-none"
        style={{ mixBlendMode: 'screen' }}
      />

      {/* Controls Overlay */}
      <m.div
        className="absolute top-4 right-4 flex flex-col gap-2 rounded-lg p-2 bg-background border border-border"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <Button
          variant="ghost"
          size="icon"
          onClick={handleZoomIn}
          className="hover:bg-accent transition-smooth"
          title={t('zoomIn')}
          aria-label={t('zoomIn')}
        >
          <ZoomIn className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleZoomOut}
          className="hover:bg-accent transition-smooth"
          title={t('zoomOut')}
          aria-label={t('zoomOut')}
        >
          <ZoomOut className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleResetView}
          className="hover:bg-accent transition-smooth"
          title={t('resetView')}
          aria-label={t('resetView')}
        >
          <Maximize2 className="size-4" />
        </Button>
      </m.div>

      {/* Zoom indicator */}
      <m.div
        className="absolute bottom-4 right-4 rounded-lg px-3 py-1.5 text-sm font-medium bg-background border border-border"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
      >
        {Math.round(zoom * 100)}%
      </m.div>

      {/* Hovered node hint */}
      <AnimatePresence>
        {hoveredNode && (
          <m.div
            className="absolute bottom-4 left-4 rounded-lg px-4 py-2 text-sm bg-background border border-border"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex items-center gap-2">
              <Hand className="size-4" />
              <span>{t('hint')}</span>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
