/**
 * Problem Templates - Exportable Problem Generation System
 *
 * @module problems/templates
 */

export * from './algebra-templates';
export * from './calculus-templates';
export * from './geometry-templates';
export * from './number-theory-templates';
export * from './probability-templates';
export * from './seeded-rng';
export * from './template-engine';

import { algebraTemplates } from './algebra-templates';
import { calculusTemplates } from './calculus-templates';
import { geometryTemplates } from './geometry-templates';
import { numberTheoryTemplates } from './number-theory-templates';
import { probabilityTemplates } from './probability-templates';
import { TemplateEngine, templateEngine } from './template-engine';

/**
 * Get all available templates
 */
export const allTemplates = [
  ...algebraTemplates,
  ...calculusTemplates,
  ...geometryTemplates,
  ...numberTheoryTemplates,
  ...probabilityTemplates,
];

/**
 * Create a fresh engine with every built-in template registered.
 */
export function createDefaultTemplateEngine(): TemplateEngine {
  const engine = new TemplateEngine();
  engine.registerMany(allTemplates);
  return engine;
}

/**
 * Register all templates with the shared `templateEngine` instance
 */
export function registerAllTemplates(): void {
  templateEngine.registerMany(allTemplates);
}
