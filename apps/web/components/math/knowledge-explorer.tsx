'use client';

import { type Definition, getDefinition, type MathTopic } from '@nextcalc/math-engine/knowledge';
import {
  Bookmark,
  BookmarkPlus,
  BookOpen,
  ChevronRight,
  ExternalLink,
  Lightbulb,
  Network,
  Search,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { DifficultyBadge } from '@/components/ui/difficulty-badge';
import { Input } from '@/components/ui/input';
import { DisplayMath } from '@/components/ui/math-renderer';
import { Separator } from '@/components/ui/separator';
import { toDifficultyRank } from '@/lib/difficulty';

/**
 * Props for KnowledgeExplorer component
 */
export interface KnowledgeExplorerProps {
  /** Definitions to display */
  definitions: ReadonlyArray<Definition>;
  /** Bookmarked definition IDs */
  bookmarkedIds?: ReadonlyArray<string>;
  /** Callback when a definition is selected */
  onSelectDefinition?: (definition: Definition) => void;
  /** Callback when bookmark is toggled */
  onToggleBookmark?: (definitionId: string) => void;
  /** Show relationship graph */
  showGraph?: boolean;
}

/**
 * Knowledge Explorer Component
 *
 * Browse and explore mathematical definitions, theorems, and concepts.
 *
 * Features:
 * - Search and filter by topic
 * - Expandable definition cards
 * - LaTeX rendering
 * - Related concepts navigation
 * - Prerequisite tracking
 * - Bookmark support
 *
 * Accessibility:
 * - Full keyboard navigation
 * - ARIA labels and landmarks
 * - Screen reader friendly
 * - Focus management
 */
export function KnowledgeExplorer({
  definitions,
  bookmarkedIds = [],
  onSelectDefinition,
  onToggleBookmark,
  showGraph: _showGraph = false,
}: KnowledgeExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<MathTopic | 'all'>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<number | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);

  const appliedHashRef = useRef<string | null>(null);

  // Hash navigation (related-concept links, deep links): reset the filters so
  // the card is listed, expand it, then scroll it into view, once per hash.
  // Each hash is applied once, when its card opened: Activity re-runs this effect on
  // every show, and Back to the same #id keeps the search, filters and card chosen
  // since. A hash whose id is not listed yet stays pending until a definitions list
  // that holds it arrives. A hash that opens no card leaves no hash applied, so it stays
  // pending and a return to an earlier hash opens its card. A hashchange while the page is visible always applies its hash.
  useEffect(() => {
    const openFromHash = () => {
      const hash = window.location.hash;
      let id: string;
      try {
        id = decodeURIComponent(hash.slice(1));
      } catch {
        appliedHashRef.current = null;
        return;
      }
      if (!id || !definitions.some((d) => d.id === id)) {
        appliedHashRef.current = null;
        return;
      }
      appliedHashRef.current = hash;
      setSearchQuery('');
      setSelectedTopic('all');
      setSelectedDifficulty('all');
      setExpandedId(id);
      setScrollTargetId(id);
    };
    if (window.location.hash !== appliedHashRef.current) openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [definitions]);

  // One-shot: clear the target once scrolled, so Activity showing the page again
  // (effects re-run on every hide-to-visible transition) does not jump back to it.
  useEffect(() => {
    if (!scrollTargetId) return;
    document.getElementById(scrollTargetId)?.scrollIntoView({ block: 'start' });
    setScrollTargetId(null);
  }, [scrollTargetId]);

  // Filter definitions
  const filteredDefinitions = useMemo(() => {
    let filtered = [...definitions];

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (d) =>
          d.term.toLowerCase().includes(query) ||
          d.formal.toLowerCase().includes(query) ||
          d.intuitive.toLowerCase().includes(query),
      );
    }

    if (selectedTopic !== 'all') {
      filtered = filtered.filter((d) => d.topic === selectedTopic);
    }

    if (selectedDifficulty !== 'all') {
      filtered = filtered.filter((d) => d.difficulty === selectedDifficulty);
    }

    return filtered.sort((a, b) => a.term.localeCompare(b.term));
  }, [definitions, searchQuery, selectedTopic, selectedDifficulty]);

  // Get unique topics
  const topics = useMemo(
    () => Array.from(new Set(definitions.map((d) => d.topic))).sort(),
    [definitions],
  );

  return (
    <section className="max-w-6xl mx-auto space-y-6" aria-label="Knowledge Explorer">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <BookOpen className="size-8 text-primary" />
            Knowledge Base
          </h1>
          <p className="text-muted-foreground mt-1">
            Explore mathematical definitions and concepts
          </p>
        </div>
        <div className="text-sm text-muted-foreground">
          {filteredDefinitions.length} definition{filteredDefinitions.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search definitions..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
                aria-label="Search definitions"
              />
            </div>

            <select
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value as MathTopic | 'all')}
              className="px-4 py-2 rounded-md border border-input bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-label="Filter by topic"
            >
              <option value="all">All Topics</option>
              {topics.map((topic) => (
                <option key={topic} value={topic}>
                  {topic}
                </option>
              ))}
            </select>

            <select
              value={selectedDifficulty}
              onChange={(e) =>
                setSelectedDifficulty(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="px-4 py-2 rounded-md border border-input bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-label="Filter by difficulty"
            >
              <option value="all">All Levels</option>
              <option value="1">Beginner</option>
              <option value="2">Intermediate</option>
              <option value="3">Advanced</option>
              <option value="4">Expert</option>
              <option value="5">Master</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Definitions List */}
      <div className="space-y-4">
        {filteredDefinitions.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              No definitions found. Try adjusting your filters.
            </CardContent>
          </Card>
        ) : (
          <AnimatePresence mode="popLayout">
            {filteredDefinitions.map((definition, index) => (
              <DefinitionCard
                key={definition.id}
                definition={definition}
                isBookmarked={bookmarkedIds.includes(definition.id)}
                isExpanded={expandedId === definition.id}
                onToggleExpand={() =>
                  setExpandedId((prev) => (prev === definition.id ? null : definition.id))
                }
                onToggleBookmark={() => onToggleBookmark?.(definition.id)}
                onSelect={() => onSelectDefinition?.(definition)}
                index={index}
              />
            ))}
          </AnimatePresence>
        )}
      </div>
    </section>
  );
}

/**
 * Definition Card Component
 */
interface DefinitionCardProps {
  definition: Definition;
  isBookmarked: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleBookmark: () => void;
  onSelect: () => void;
  index: number;
}

function DefinitionCard({
  definition,
  isBookmarked,
  isExpanded,
  onToggleExpand,
  onToggleBookmark,
  onSelect: _onSelect,
  index,
}: DefinitionCardProps) {
  return (
    <m.div
      id={definition.id}
      layout
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ duration: 0.3, delay: index * 0.03 }}
    >
      <Card className="overflow-hidden">
        <CardHeader>
          <div className="flex items-start justify-between gap-4">
            <button
              type="button"
              onClick={onToggleExpand}
              className="flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded-lg"
              aria-expanded={isExpanded}
            >
              <div className="flex items-center gap-2 mb-2">
                <DifficultyBadge level={toDifficultyRank(definition.difficulty)} />
                <Badge variant="outline">{definition.topic}</Badge>
              </div>
              <CardTitle className="text-xl group-hover:text-primary transition-colors">
                {definition.term}
              </CardTitle>
              <CardDescription className="mt-2">{definition.intuitive}</CardDescription>
            </button>
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                e.stopPropagation();
                onToggleBookmark();
              }}
              aria-label={isBookmarked ? 'Remove bookmark' : 'Add bookmark'}
            >
              {isBookmarked ? (
                <Bookmark className="size-4 fill-current text-primary" />
              ) : (
                <BookmarkPlus className="size-4" />
              )}
            </Button>
          </div>
        </CardHeader>

        <AnimatePresence>
          {isExpanded && (
            <m.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <CardContent className="space-y-4 border-t">
                {/* Formal Definition */}
                <div className="pt-4">
                  <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                    <Lightbulb className="size-4 text-primary" />
                    Formal Definition
                  </h4>
                  <p className="text-sm text-muted-foreground italic">{definition.formal}</p>
                </div>

                {/* Notation */}
                {definition.notation && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">Notation</h4>
                    <div className="p-3 bg-muted/50 rounded font-mono text-sm">
                      {definition.notation}
                    </div>
                  </div>
                )}

                {/* LaTeX */}
                {definition.latex && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">LaTeX</h4>
                    <div className="p-3 bg-muted/50 rounded overflow-x-auto">
                      <DisplayMath expression={definition.latex} />
                    </div>
                  </div>
                )}

                <Separator />

                {/* Examples */}
                {definition.examples.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">Examples</h4>
                    <ul className="space-y-1">
                      {definition.examples.map((example) => (
                        <li key={example} className="text-sm flex items-start gap-2">
                          <ChevronRight className="size-4 text-primary mt-0.5 shrink-0" />
                          <code className="flex-1 bg-muted/50 px-2 py-1 rounded">{example}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Prerequisites */}
                {definition.prerequisites.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">Prerequisites</h4>
                    <div className="flex flex-wrap gap-2">
                      {definition.prerequisites.map((prereq) => (
                        <Badge key={prereq} variant="outline" className="text-xs">
                          {getDefinition(prereq)?.term ?? prereq}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Related Concepts */}
                {definition.related.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                      <Network className="size-4" />
                      Related Concepts
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {definition.related.map((related) => (
                        <Button
                          key={related}
                          variant="outline"
                          size="sm"
                          className="text-xs"
                          asChild
                        >
                          <a href={`#${related}`}>
                            {getDefinition(related)?.term ?? related}
                            <ExternalLink className="size-3 ml-1" />
                          </a>
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {/* See also: free-text concepts without a definition of their own */}
                {definition.seeAlso.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">See Also</h4>
                    <div className="flex flex-wrap gap-2">
                      {definition.seeAlso.map((topic) => (
                        <Badge key={topic} variant="secondary" className="text-xs">
                          {topic}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </m.div>
          )}
        </AnimatePresence>
      </Card>
    </m.div>
  );
}
