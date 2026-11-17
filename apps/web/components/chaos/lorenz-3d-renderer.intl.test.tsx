import { describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';

vi.unmock('next-intl');

const h = vi.hoisted(() => ({ webgpu: false, initFails: false, render: vi.fn() }));

vi.mock('@nextcalc/plot-engine', () => ({ createProceduralHDRCubeMap: () => ({ dispose() {} }) }));
vi.mock('three/examples/jsm/controls/OrbitControls.js', () => ({
  OrbitControls: class {
    enableDamping = false;
    dampingFactor = 0;
    enablePan = true;
    enableZoom = true;
    zoomSpeed = 1;
    minDistance = 0;
    maxDistance = 0;
    target = { set() {}, x: 0, y: 0, z: 0 };
    addEventListener() {}
    update() {}
    dispose() {}
  },
}));
vi.mock('three/examples/jsm/tsl/display/BloomNode.js', () => ({ bloom: () => ({}) }));
vi.mock('three/tsl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three/tsl')>()),
  pass: () => ({ getTextureNode: () => ({ add: () => ({}) }) }),
}));
vi.mock('three/webgpu', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three/webgpu')>();
  class WebGPURenderer {
    domElement = document.createElement('canvas');
    backend: object = h.webgpu ? Object.create(actual.WebGPUBackend.prototype) : {};
    setSize = vi.fn();
    setPixelRatio = vi.fn();
    toneMapping = 0;
    toneMappingExposure = 1;
    setAnimationLoop = vi.fn(async () => {});
    compute = vi.fn();
    computeAsync = vi.fn(async () => {});
    dispose = vi.fn();
    async init() {
      if (h.initFails) throw new Error('no gpu');
    }
  }
  class RenderPipeline {
    render = h.render;
    dispose() {}
  }
  return { ...actual, WebGPURenderer, RenderPipeline };
});

import { Lorenz3DRenderer } from './lorenz-3d-renderer';

const point = (i: number) => ({ x: i, y: i, z: i });

const messages = (lorenzRenderer: Record<string, string>) => ({ chaos: { lorenzRenderer } });
const EN = {
  canvasLabel:
    'Interactive 3D Lorenz attractor with {count, plural, one {# point} other {# points}}',
  initFailed:
    "The 3D view couldn't start. WebGPU and WebGL 2 are unavailable or failed to initialise.",
  zoomControls: 'Zoom controls',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  zoomCurrent: 'Current zoom: {percent}',
  cage: 'Cage',
  cageToggle: 'Toggle bounding cage',
  cageShow: 'Show bounding cage',
  space: 'Space',
  spaceToggle: 'Toggle space background',
  spaceShow: 'Show space background',
  particles: 'Particles',
  particlesToggle: 'Toggle GPU particle cloud',
  particlesShow: 'Show GPU particles',
  particleCount: 'Particle count',
  stats: 'WebGPU/WebGL2 · HDR Bloom · {count, plural, one {# point} other {# points}}',
  pipeline: 'ACESFilmic · TSL Bloom',
  hintInteracting: 'Drag to rotate · Scroll/pinch to zoom · Right-drag to pan',
  hintIdle: 'Drag to rotate · Scroll to zoom',
};
const RU = {
  canvasLabel:
    'Интерактивный 3D-аттрактор Лоренца из {count, plural, one {# точки} few {# точек} many {# точек} other {# точки}}',
  initFailed: 'Не удалось запустить 3D-вид. WebGPU и WebGL 2 недоступны или не инициализировались.',
  zoomControls: 'Управление масштабом',
  zoomIn: 'Приблизить',
  zoomOut: 'Отдалить',
  zoomCurrent: 'Текущий масштаб: {percent}',
  cage: 'Рамка',
  cageToggle: 'Показать или скрыть ограничивающую рамку',
  cageShow: 'Показать ограничивающую рамку',
  space: 'Космос',
  spaceToggle: 'Включить или выключить космический фон',
  spaceShow: 'Показать космический фон',
  particles: 'Частицы',
  particlesToggle: 'Включить или выключить облако GPU-частиц',
  particlesShow: 'Показать GPU-частицы',
  particleCount: 'Количество частиц',
  stats:
    'WebGPU/WebGL2 · HDR Bloom · {count, plural, one {# точка} few {# точки} many {# точек} other {# точки}}',
  pipeline: 'ACESFilmic · TSL Bloom',
  hintInteracting:
    'Перетаскивание — вращение · прокрутка или щипок — масштаб · перетаскивание правой кнопкой — сдвиг',
  hintIdle: 'Перетаскивание — вращение · прокрутка — масштаб',
};

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
    unobserve() {}
  },
);

describe('Lorenz3DRenderer ICU plurals', () => {
  it('chooses the English plural form for the point count', () => {
    const { getByRole } = renderWithIntl(<Lorenz3DRenderer data={[point(0)]} />, {
      messages: messages(EN),
    });
    expect(getByRole('img').getAttribute('aria-label')).toBe(
      'Interactive 3D Lorenz attractor with 1 point',
    );
  });

  it('chooses the Russian plural form for the point count', () => {
    const { getByRole } = renderWithIntl(
      <Lorenz3DRenderer data={Array.from({ length: 21 }, (_, i) => point(i))} />,
      { locale: 'ru', messages: messages(RU) },
    );
    expect(getByRole('img').getAttribute('aria-label')).toBe(
      'Интерактивный 3D-аттрактор Лоренца из 21 точки',
    );
  });
});
