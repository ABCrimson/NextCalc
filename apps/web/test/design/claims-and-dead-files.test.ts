/** Unearned claims stay gone and dead files stay dead (spec 5.8 "Unearned claims", 6.2 acceptance 5). */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WEB_ROOT } from './colour-math';
import { lineOf, sourceFiles } from './scan';

const LOCALES = ['en', 'ru', 'es', 'uk', 'de', 'fr', 'ja', 'zh'] as const;
type Locale = (typeof LOCALES)[number];

const COPY: Record<
  Locale,
  {
    readonly accessibility: string;
    readonly accessibleDesc: string;
    readonly rangeSimulationNote: string;
  }
> = {
  en: {
    accessibility: 'Keyboard accessible',
    accessibleDesc: 'Full keyboard navigation and screen reader support',
    rangeSimulationNote: 'Simulation, not zero-knowledge',
  },
  ru: {
    accessibility: 'Доступно с клавиатуры',
    accessibleDesc: 'Полная навигация с клавиатуры и поддержка экранных чтецов',
    rangeSimulationNote: 'Симуляция, а не доказательство с нулевым разглашением',
  },
  es: {
    accessibility: 'Accesible con teclado',
    accessibleDesc: 'Navegación completa por teclado y soporte para lectores de pantalla',
    rangeSimulationNote: 'Simulación, no conocimiento cero',
  },
  uk: {
    accessibility: 'Доступно з клавіатури',
    accessibleDesc: 'Повна навігація з клавіатури та підтримка екранних читачів',
    rangeSimulationNote: 'Симуляція, а не доведення з нульовим розголошенням',
  },
  de: {
    accessibility: 'Per Tastatur bedienbar',
    accessibleDesc: 'Vollständige Tastaturnavigation und Unterstützung für Screenreader',
    rangeSimulationNote: 'Simulation, kein Zero-Knowledge-Beweis',
  },
  fr: {
    accessibility: 'Accessible au clavier',
    accessibleDesc: "Navigation complète au clavier et prise en charge des lecteurs d'écran",
    rangeSimulationNote: 'Simulation, pas une preuve à divulgation nulle de connaissance',
  },
  ja: {
    accessibility: 'キーボード操作対応',
    accessibleDesc: '完全なキーボードナビゲーションとスクリーンリーダー対応',
    rangeSimulationNote: 'シミュレーションであり、ゼロ知識証明ではありません',
  },
  zh: {
    accessibility: '支持键盘操作',
    accessibleDesc: '完整的键盘导航和屏幕阅读器支持',
    rangeSimulationNote: '模拟演示，并非零知识证明',
  },
};

interface ClaimCopy {
  readonly units: {
    readonly badge: { readonly accessibility: string };
    readonly feature: { readonly accessibleDesc: string };
  };
  readonly algorithms: {
    readonly zkpDemo: { readonly rangeSimulationNote: string };
    readonly learningDescription: string;
  };
}

function rawMessages(locale: Locale): string {
  return readFileSync(path.join(WEB_ROOT, 'messages', `${locale}.json`), 'utf8');
}

describe('dead files (acceptance 5)', () => {
  it('tailwind.config.ts and components/ui/code-block.tsx do not exist', () => {
    expect(existsSync(path.join(WEB_ROOT, 'tailwind.config.ts'))).toBe(false);
    expect(existsSync(path.join(WEB_ROOT, 'components', 'ui', 'code-block.tsx'))).toBe(false);
  });

  it('nothing imports or configures them', () => {
    const pattern = /(?:tailwind[.]config|ui[/]code-block)(?:[.][cm]?[jt]sx?)?['"]/g;
    const found = sourceFiles(['.'], ['.ts', '.tsx', '.mjs', '.js', '.css']).flatMap((file) =>
      [...file.text.matchAll(pattern)].map((m) => `${file.rel}:${lineOf(file.text, m.index)}`),
    );
    expect(found).toEqual([]);
  });

  it('the run-once S2 codemods are deleted (spec 6.2 codemod rules)', () => {
    for (const script of [
      'class-tokens',
      'remove-gradient-text',
      'remove-shadows',
      'remove-decor-classes',
      'remove-content-blur',
      'ink-text',
    ]) {
      expect(existsSync(path.join(WEB_ROOT, 'scripts', 'codemods', `${script}.mjs`)), script).toBe(
        false,
      );
    }
  });
});

describe('unearned claims (spec 5.8)', () => {
  it('no source comment or string claims WCAG AAA', () => {
    const found = sourceFiles(['app', 'components', 'lib'], ['.ts', '.tsx', '.css']).flatMap(
      (file) =>
        [...file.text.matchAll(/WCAG(?: 2[.][0-9])? AAA/g)].map(
          (m) => `${file.rel}:${lineOf(file.text, m.index)}`,
        ),
    );
    expect(found).toEqual([]);
  });

  for (const locale of LOCALES) {
    it(`${locale}: no AAA or Bulletproofs claim, earned accessibility copy, range proof labelled a simulation`, () => {
      const raw = rawMessages(locale);
      expect(raw).not.toMatch(/AAA/);
      expect(raw).not.toMatch(/Bulletproofs/);
      // JSON.parse returns any; the annotation types the read without a cast.
      const parsed: ClaimCopy = JSON.parse(raw);
      expect(parsed.units.badge.accessibility).toBe(COPY[locale].accessibility);
      expect(parsed.units.feature.accessibleDesc).toBe(COPY[locale].accessibleDesc);
      expect(parsed.algorithms.zkpDemo.rangeSimulationNote).toBe(COPY[locale].rangeSimulationNote);
    });

    it(`${locale}: the algorithms learning copy claims no blanket accessibility (SP-3)`, () => {
      const parsed: ClaimCopy = JSON.parse(rawMessages(locale));
      expect(parsed.algorithms.learningDescription).not.toMatch(
        /fully accessible|полностью доступн|vollständig zugänglich|entièrement accessible|完全にアクセシブル|完全无障碍/,
      );
    });
  }
});
