import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { SmartMemoryRecord } from '../src/firebase/types.ts';
import { SMART_MEMORY_CATALOG } from '../src/data/smartMemoryBank.ts';
import type { SkillsRegistrySnapshot } from '../src/services/skillsService.ts';
import {
  computeSmartMemoryAnalyticsSnapshot,
  mapCatalogItemToSkillCategory
} from '../src/utils/smartMemoryAnalyticsEngine.ts';

const WORKSPACE_ROOT = process.cwd();

function loadRealSkillsRegistry(): SkillsRegistrySnapshot {
  const raw = fs.readFileSync(
    path.join(WORKSPACE_ROOT, 'skills/index.json'),
    'utf8'
  );
  return JSON.parse(raw) as SkillsRegistrySnapshot;
}

describe('Analytique Smart Memory Engine & Recharts Dashboard Section', () => {
  it('maps all 658 Smart Memory catalog items and all 20 Master Skills cleanly across all 6 skill categories', () => {
    const registry = loadRealSkillsRegistry();
    assert.equal(registry.skills.filter((s) => s.tier === 'master').length, 20);
    assert.equal(registry.categories.length, 6);

    const snapshot = computeSmartMemoryAnalyticsSnapshot({
      skills: registry.skills,
      skillCategories: registry.categories,
      records: [],
      catalog: SMART_MEMORY_CATALOG,
      nowDate: new Date('2026-11-30T12:00:00.000Z')
    });

    assert.equal(snapshot.totalMasterSkills, 20);
    assert.equal(snapshot.categories.length, 6);
    assert.equal(snapshot.totalTrackedCards, 0);
    assert.equal(snapshot.overallRetentionPct, null);

    // Every one of the 6 skill categories must have >= 1 skill and >= 1 mapped Smart Memory catalog item
    for (const cat of snapshot.categories) {
      assert.ok(cat.skillsCount >= 1, `Expected skills in ${cat.categoryId}`);
      assert.ok(
        cat.catalogItemsCount >= 1,
        `Expected Smart Memory catalog items in ${cat.categoryId}`
      );
      assert.equal(cat.measuredRetentionPct, null);
      assert.equal(cat.chartRetentionPct, 0);
    }

    const sumSkills = snapshot.categories.reduce(
      (sum, c) => sum + c.skillsCount,
      0
    );
    assert.equal(sumSkills, 20);

    const sumCatalog = snapshot.categories.reduce(
      (sum, c) => sum + c.catalogItemsCount,
      0
    );
    assert.equal(sumCatalog, SMART_MEMORY_CATALOG.length);
  });

  it('computes authentic category retention rates and prioritizes weak/overdue review topics', () => {
    const registry = loadRealSkillsRegistry();
    const now = new Date('2026-11-30T12:00:00.000Z');

    // Pick concrete grammar/backend-data items with weak retention & due reviews
    const weakGrammarItems = SMART_MEMORY_CATALOG.filter(
      (it) => mapCatalogItemToSkillCategory(it) === 'backend-data'
    ).slice(0, 3);
    assert.equal(weakGrammarItems.length, 3);

    // Pick concrete ui-ux-design items with strong retention & future review dates
    const strongVocabItems = SMART_MEMORY_CATALOG.filter(
      (it) => mapCatalogItemToSkillCategory(it) === 'ui-ux-design'
    ).slice(0, 3);
    assert.equal(strongVocabItems.length, 3);

    const records: SmartMemoryRecord[] = [
      ...weakGrammarItems.map((it) => ({
        itemId: it.itemId,
        normalizedKey: it.normalizedKey,
        itemType: it.itemType,
        english: it.english,
        french: it.french,
        pronunciation: it.pronunciation,
        exampleSentence: it.exampleSentence,
        cefrLevel: it.cefrLevel,
        topic: it.topic,
        difficulty: it.difficulty,
        state: 'review' as const,
        repetitions: 1,
        intervalDays: 0.5,
        easeFactor: 1.7,
        retentionScore: 34,
        nextReviewDate: '2026-11-29T18:00:00.000Z',
        lastReviewedAt: '2026-11-29T06:00:00.000Z',
        timezone: 'Europe/Paris',
        nextReviewLocalDay: '2026-11-29',
        totalReviews: 4,
        correctReviews: 1,
        lastOutcome: 'incorrect' as const,
        lastResponseTimeMs: 7400,
        lastConfidence: 1 as const,
        recallHistory: [],
        createdAt: '2026-11-20T10:00:00.000Z',
        updatedAt: '2026-11-29T06:00:00.000Z'
      })),
      ...strongVocabItems.map((it) => ({
        itemId: it.itemId,
        normalizedKey: it.normalizedKey,
        itemType: it.itemType,
        english: it.english,
        french: it.french,
        pronunciation: it.pronunciation,
        exampleSentence: it.exampleSentence,
        cefrLevel: it.cefrLevel,
        topic: it.topic,
        difficulty: it.difficulty,
        state: 'mastered' as const,
        repetitions: 5,
        intervalDays: 14,
        easeFactor: 2.6,
        retentionScore: 96,
        nextReviewDate: '2026-12-14T12:00:00.000Z',
        lastReviewedAt: '2026-11-30T08:00:00.000Z',
        timezone: 'Europe/Paris',
        nextReviewLocalDay: '2026-12-14',
        totalReviews: 5,
        correctReviews: 5,
        lastOutcome: 'easy' as const,
        lastResponseTimeMs: 1400,
        lastConfidence: 3 as const,
        recallHistory: [],
        createdAt: '2026-11-10T10:00:00.000Z',
        updatedAt: '2026-11-30T08:00:00.000Z'
      }))
    ];

    const snapshot = computeSmartMemoryAnalyticsSnapshot({
      skills: registry.skills,
      skillCategories: registry.categories,
      records,
      catalog: SMART_MEMORY_CATALOG,
      nowDate: now
    });

    assert.equal(snapshot.totalTrackedCards, 6);
    assert.equal(snapshot.totalDueCards, 3);
    assert.ok(
      snapshot.overallRetentionPct !== null &&
        snapshot.overallRetentionPct >= 50 &&
        snapshot.overallRetentionPct <= 75
    );

    const backendCat = snapshot.categories.find(
      (c) => c.categoryId === 'backend-data'
    )!;
    const uiuxCat = snapshot.categories.find(
      (c) => c.categoryId === 'ui-ux-design'
    )!;

    assert.equal(backendCat.trackedItemsCount, 3);
    assert.equal(backendCat.dueItemsCount, 3);
    assert.ok((backendCat.measuredRetentionPct ?? 100) < 40);
    assert.ok((uiuxCat.measuredRetentionPct ?? 0) >= 95);
    assert.equal(snapshot.weakestCategory?.categoryId, 'backend-data');
    assert.equal(snapshot.strongestCategory?.categoryId, 'ui-ux-design');

    // Weak grammar topic(s) must appear at the very top of priorityTopics as 'urgent'
    const topPriority = snapshot.priorityTopics[0];
    assert.equal(topPriority.skillCategoryId, 'backend-data');
    assert.equal(topPriority.urgencyLevel, 'urgent');
    assert.equal(topPriority.nextReviewLabelFr, 'Échu maintenant');
    assert.ok(topPriority.dueCount >= 1);
  });

  it('wires SmartMemoryAnalyticsSection with Recharts into DashboardView and topic launch in App.tsx', () => {
    const analyticsSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/SmartMemoryAnalyticsSection.tsx'),
      'utf8'
    );
    const dashboardSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/DashboardView.tsx'),
      'utf8'
    );
    const appSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/App.tsx'),
      'utf8'
    );
    const modalSrc = fs.readFileSync(
      path.join(WORKSPACE_ROOT, 'src/components/SmartMemoryHubModal.tsx'),
      'utf8'
    );

    assert.ok(analyticsSrc.includes("from 'recharts'"));
    assert.ok(analyticsSrc.includes('<BarChart'));
    assert.ok(analyticsSrc.includes('<ReferenceLine'));
    assert.ok(analyticsSrc.includes('<ResponsiveContainer'));
    assert.ok(analyticsSrc.includes('Analytique Smart Memory'));
    assert.ok(dashboardSrc.includes('<SmartMemoryAnalyticsSection'));
    assert.ok(appSrc.includes('smartMemoryInitialTopic'));
    assert.ok(modalSrc.includes('initialTopic'));
  });
});
