import type {
  CEFRLevel,
  SmartMemoryItemType,
  SmartMemoryRecord,
  UserProfile
} from '../firebase/types';
import {
  SMART_MEMORY_CATALOG,
  type SmartMemoryCatalogItem
} from '../data/smartMemoryBank';
import type { SkillAdminItem, SkillCategory } from '../services/skillsService';
import { computeMasterSkillProgress } from './masterSkillProgress';
import { isItemDueForReview } from './smartMemoryEngine';

export type SkillCategoryId =
  | 'ui-ux-design'
  | 'frontend-mobile'
  | 'backend-data'
  | 'ai-media'
  | 'quality-security'
  | 'product-devops';

export interface SkillCategoryDescriptor {
  id: SkillCategoryId;
  label: string;
  shortLabel: string;
  pedagogicalFocusFr: string;
}

export const SKILL_CATEGORY_DESCRIPTORS: Record<
  SkillCategoryId,
  SkillCategoryDescriptor
> = {
  'ui-ux-design': {
    id: 'ui-ux-design',
    label: 'UI/UX, Animation & Accessibilité',
    shortLabel: 'UI/UX & Acc.',
    pedagogicalFocusFr: 'Immersion quotidienne, gastronomie, loisirs & nuances expressives'
  },
  'frontend-mobile': {
    id: 'frontend-mobile',
    label: 'Frontend Web, Mobile & Performance',
    shortLabel: 'Web & Mobile',
    pedagogicalFocusFr: 'Voyages, déplacements, sport, santé & fluidité de rappel'
  },
  'backend-data': {
    id: 'backend-data',
    label: 'Backend, APIs & Bases de Données',
    shortLabel: 'Backend & BDD',
    pedagogicalFocusFr: 'Architecture grammaticale, temps verbaux & verbes irréguliers'
  },
  'ai-media': {
    id: 'ai-media',
    label: 'Agents IA, Data & Multimédia',
    shortLabel: 'IA & Média',
    pedagogicalFocusFr: 'Culture, histoire, société, arts & écoute phonologique'
  },
  'quality-security': {
    id: 'quality-security',
    label: 'Sécurité, QA & Debugging',
    shortLabel: 'Sécurité & QA',
    pedagogicalFocusFr: 'Précision syntaxique, prépositions, modaux, rhétorique & zéro faute'
  },
  'product-devops': {
    id: 'product-devops',
    label: 'Produit, DevOps & Documentation',
    shortLabel: 'Produit & Ops',
    pedagogicalFocusFr: 'Monde du travail, carrière, business & régularité long terme'
  }
};

const SKILL_CATEGORY_ORDER: SkillCategoryId[] = [
  'ui-ux-design',
  'frontend-mobile',
  'backend-data',
  'ai-media',
  'quality-security',
  'product-devops'
];

const CEFR_RANK: Record<CEFRLevel, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6
};

export interface SkillCategoryRetentionPoint {
  categoryId: SkillCategoryId;
  categoryLabel: string;
  shortLabel: string;
  pedagogicalFocusFr: string;
  skillsCount: number;
  activeSkillsCount: number;
  skillTitles: string[];
  catalogItemsCount: number;
  trackedItemsCount: number;
  coveragePct: number;
  masteredItemsCount: number;
  dueItemsCount: number;
  mistakesCount: number;
  totalReviews: number;
  measuredRetentionPct: number | null;
  chartRetentionPct: number;
  skillMasteryAvgPct: number;
  targetThresholdPct: number;
  priorityTopicsCount: number;
}

export interface SmartMemoryPriorityTopicItem {
  topic: string;
  skillCategoryId: SkillCategoryId;
  skillCategoryLabel: string;
  dominantType: SmartMemoryItemType;
  totalItems: number;
  trackedItems: number;
  dueCount: number;
  mistakesCount: number;
  retentionRatePct: number | null;
  avgResponseTimeMs: number | null;
  nextReviewDateIso: string | null;
  nextReviewLabelFr: string;
  priorityScore: number;
  urgencyLevel: 'urgent' | 'high' | 'moderate';
  urgencyLabelFr: string;
  reasonFr: string;
  sampleWords: Array<{
    itemId: string;
    english: string;
    french: string;
    cefrLevel: CEFRLevel;
  }>;
}

export interface SmartMemoryAnalyticsSnapshot {
  totalMasterSkills: number;
  activeMasterSkills: number;
  totalTrackedCards: number;
  totalCatalogCards: number;
  overallRetentionPct: number | null;
  totalDueCards: number;
  categories: SkillCategoryRetentionPoint[];
  priorityTopics: SmartMemoryPriorityTopicItem[];
  weakestCategory: SkillCategoryRetentionPoint | null;
  strongestCategory: SkillCategoryRetentionPoint | null;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Deterministic mapping from a Smart Memory catalog item & topic
 * into one of the 6 Master Skill categories from skills/index.json.
 */
export function mapCatalogItemToSkillCategory(
  item: Pick<SmartMemoryCatalogItem, 'topic' | 'itemType'>
): SkillCategoryId {
  const topic = normalizeText(item.topic || '');

  if (
    topic.includes('travail') ||
    topic.includes('metier') ||
    topic.includes('carriere') ||
    topic.includes('business') ||
    topic.includes('affaire')
  ) {
    return 'product-devops';
  }

  if (
    topic.includes('geographie') ||
    topic.includes('societe') ||
    topic.includes('art') ||
    topic.includes('musique') ||
    topic.includes('culture') ||
    topic.includes('histoire') ||
    topic.includes('patrimoine')
  ) {
    return 'ai-media';
  }

  if (
    topic.includes('voyage') ||
    topic.includes('deplacement') ||
    topic.includes('sport') ||
    topic.includes('depassement') ||
    topic.includes('sante') ||
    topic.includes('alimentation')
  ) {
    return 'frontend-mobile';
  }

  if (
    topic.includes('determinant') ||
    topic.includes('article') ||
    topic.includes('preposition') ||
    topic.includes('pronom') ||
    topic.includes('possessif') ||
    topic.includes('genitif') ||
    topic.includes('comparaison') ||
    topic.includes('quantificateur') ||
    topic.includes('discours') ||
    topic.includes('rhetorique') ||
    topic.includes('inversion') ||
    topic.includes('subjonctif') ||
    topic.includes('orfevrerie') ||
    topic.includes('ordre des mots')
  ) {
    return 'quality-security';
  }

  if (item.itemType === 'irregular_verb' || item.itemType === 'grammar') {
    return 'backend-data';
  }

  if (
    topic.includes('vie quotidienne') ||
    topic.includes('loisir') ||
    topic.includes('creativite') ||
    topic.includes('passion') ||
    topic.includes('restaurant') ||
    topic.includes('convivialite') ||
    topic.includes('gastronomie') ||
    item.itemType === 'expression' ||
    item.itemType === 'vocabulary'
  ) {
    return 'ui-ux-design';
  }

  return 'ui-ux-design';
}

function formatNextReviewLabelFr(
  earliestDueIso: string | null,
  dueCount: number,
  trackedCount: number,
  nowDate: Date
): string {
  if (trackedCount === 0) return 'À initier';
  if (dueCount > 0) return 'Échu maintenant';
  if (!earliestDueIso) return 'Planifié';
  const diffMs = Date.parse(earliestDueIso) - nowDate.getTime();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Échu maintenant';
  const hours = Math.round(diffMs / (60 * 60 * 1000));
  if (hours < 24) return `Dans ${Math.max(1, hours)} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Demain';
  return `Dans ${days} j`;
}

/**
 * Computes retention analytics grouped across the 6 categories of the 20 Master Skills
 * and ranks priority Smart Memory topics for upcoming spaced repetition reviews.
 */
export function computeSmartMemoryAnalyticsSnapshot(params: {
  skills: SkillAdminItem[];
  skillCategories?: SkillCategory[];
  records: SmartMemoryRecord[];
  catalog?: SmartMemoryCatalogItem[];
  user?: UserProfile;
  avgScore?: number;
  nowDate?: Date;
}): SmartMemoryAnalyticsSnapshot {
  const {
    skills,
    skillCategories = [],
    records,
    catalog = SMART_MEMORY_CATALOG,
    user,
    avgScore,
    nowDate = new Date()
  } = params;

  const masterSkills = skills.filter((s) => s.tier === 'master');
  const effectiveSkills = masterSkills.length > 0 ? masterSkills : skills;
  const userLevel: CEFRLevel = user?.level ?? 'B1';
  const targetRank = CEFR_RANK[userLevel] ?? 3;

  const categoryLabelById = new Map<string, string>();
  for (const cat of skillCategories) {
    categoryLabelById.set(cat.id, cat.label);
  }

  const recordById = new Map<string, SmartMemoryRecord>();
  for (const rec of records) {
    if (rec?.itemId) {
      recordById.set(rec.itemId, rec);
    }
  }

  type CategoryBucket = {
    skills: SkillAdminItem[];
    catalogItems: SmartMemoryCatalogItem[];
    records: SmartMemoryRecord[];
    dueItemsCount: number;
    masteredItemsCount: number;
    mistakesCount: number;
    totalReviews: number;
    correctReviews: number;
    retentionSum: number;
    priorityTopicsCount: number;
  };

  const catBuckets = new Map<SkillCategoryId, CategoryBucket>();
  for (const catId of SKILL_CATEGORY_ORDER) {
    catBuckets.set(catId, {
      skills: [],
      catalogItems: [],
      records: [],
      dueItemsCount: 0,
      masteredItemsCount: 0,
      mistakesCount: 0,
      totalReviews: 0,
      correctReviews: 0,
      retentionSum: 0,
      priorityTopicsCount: 0
    });
  }

  for (const skill of effectiveSkills) {
    const catId = SKILL_CATEGORY_ORDER.includes(skill.category as SkillCategoryId)
      ? (skill.category as SkillCategoryId)
      : 'ai-media';
    catBuckets.get(catId)!.skills.push(skill);
  }

  type TopicBucket = {
    topic: string;
    skillCategoryId: SkillCategoryId;
    items: SmartMemoryCatalogItem[];
    records: SmartMemoryRecord[];
    dueCount: number;
    mistakesCount: number;
    totalReviews: number;
    correctReviews: number;
    retentionSum: number;
    responseSum: number;
    responseCount: number;
    earliestNextReviewIso: string | null;
    typeCounts: Record<SmartMemoryItemType, number>;
  };

  const topicBuckets = new Map<string, TopicBucket>();

  for (const item of catalog) {
    const catId = mapCatalogItemToSkillCategory(item);
    const catBucket = catBuckets.get(catId)!;
    catBucket.catalogItems.push(item);

    const rec = recordById.get(item.itemId);
    if (rec) {
      catBucket.records.push(rec);
      catBucket.totalReviews += rec.totalReviews;
      catBucket.correctReviews += rec.correctReviews;
      catBucket.retentionSum += rec.retentionScore;
      if (rec.state === 'mastered') catBucket.masteredItemsCount += 1;
      if (isItemDueForReview(rec.nextReviewDate, nowDate)) {
        catBucket.dueItemsCount += 1;
      }
      if (rec.lastOutcome === 'incorrect' || rec.lastOutcome === 'hard') {
        catBucket.mistakesCount += 1;
      }
    }

    const topicName = item.topic || 'Général';
    if (!topicBuckets.has(topicName)) {
      topicBuckets.set(topicName, {
        topic: topicName,
        skillCategoryId: catId,
        items: [],
        records: [],
        dueCount: 0,
        mistakesCount: 0,
        totalReviews: 0,
        correctReviews: 0,
        retentionSum: 0,
        responseSum: 0,
        responseCount: 0,
        earliestNextReviewIso: null,
        typeCounts: { vocabulary: 0, expression: 0, grammar: 0, irregular_verb: 0 }
      });
    }

    const tBucket = topicBuckets.get(topicName)!;
    tBucket.items.push(item);
    tBucket.typeCounts[item.itemType] += 1;
    if (rec) {
      tBucket.records.push(rec);
      tBucket.totalReviews += rec.totalReviews;
      tBucket.correctReviews += rec.correctReviews;
      tBucket.retentionSum += rec.retentionScore;
      if (isItemDueForReview(rec.nextReviewDate, nowDate)) {
        tBucket.dueCount += 1;
      }
      if (rec.lastOutcome === 'incorrect' || rec.lastOutcome === 'hard') {
        tBucket.mistakesCount += 1;
      }
      if (typeof rec.lastResponseTimeMs === 'number' && rec.lastResponseTimeMs > 0) {
        tBucket.responseSum += rec.lastResponseTimeMs;
        tBucket.responseCount += 1;
      }
      if (
        rec.nextReviewDate &&
        (!tBucket.earliestNextReviewIso ||
          Date.parse(rec.nextReviewDate) < Date.parse(tBucket.earliestNextReviewIso))
      ) {
        tBucket.earliestNextReviewIso = rec.nextReviewDate;
      }
    }
  }

  // Build priority topics ranked for upcoming reviews
  const priorityTopics: SmartMemoryPriorityTopicItem[] = [];

  for (const tBucket of topicBuckets.values()) {
    const trackedCount = tBucket.records.length;
    let retentionRatePct: number | null = null;
    if (trackedCount > 0) {
      const avgRetentionScore = tBucket.retentionSum / trackedCount;
      const accuracyPct =
        tBucket.totalReviews > 0
          ? (tBucket.correctReviews / tBucket.totalReviews) * 100
          : avgRetentionScore;
      retentionRatePct = Math.max(
        0,
        Math.min(100, Math.round(avgRetentionScore * 0.65 + accuracyPct * 0.35))
      );
    }

    const avgResponseTimeMs =
      tBucket.responseCount > 0
        ? Math.round(tBucket.responseSum / tBucket.responseCount)
        : null;

    const avgCefrDist =
      tBucket.items.reduce(
        (sum, it) => sum + Math.abs((CEFR_RANK[it.cefrLevel] ?? 3) - targetRank),
        0
      ) / Math.max(1, tBucket.items.length);

    const retentionGap = retentionRatePct !== null ? Math.max(0, 100 - retentionRatePct) : 32;
    const latencyPenalty =
      avgResponseTimeMs !== null
        ? Math.min(15, Math.round(Math.max(0, avgResponseTimeMs - 3000) / 600))
        : 0;
    const cefrFitBonus = Math.max(0, Math.round(14 - avgCefrDist * 5));
    const untrackedBump = trackedCount === 0 ? 12 : 0;

    const priorityScore = Math.max(
      1,
      Math.min(
        100,
        Math.round(
          retentionGap * 0.5 +
            tBucket.mistakesCount * 15 +
            tBucket.dueCount * 11 +
            latencyPenalty +
            untrackedBump +
            cefrFitBonus
        )
      )
    );

    const urgencyLevel: SmartMemoryPriorityTopicItem['urgencyLevel'] =
      tBucket.mistakesCount > 0 ||
      tBucket.dueCount >= 2 ||
      (retentionRatePct !== null && retentionRatePct < 60)
        ? 'urgent'
        : tBucket.dueCount > 0 ||
          priorityScore >= 52 ||
          (retentionRatePct !== null && retentionRatePct < 80)
        ? 'high'
        : 'moderate';

    const urgencyLabelFr =
      urgencyLevel === 'urgent'
        ? 'Priorité critique'
        : urgencyLevel === 'high'
        ? 'À consolider'
        : 'Suivi actif';

    const nextReviewLabelFr = formatNextReviewLabelFr(
      tBucket.earliestNextReviewIso,
      tBucket.dueCount,
      trackedCount,
      nowDate
    );

    const dominantType = (Object.entries(tBucket.typeCounts).sort(
      (a, b) => b[1] - a[1]
    )[0]?.[0] || 'vocabulary') as SmartMemoryItemType;

    const desc = SKILL_CATEGORY_DESCRIPTORS[tBucket.skillCategoryId];
    const skillCategoryLabel =
      categoryLabelById.get(tBucket.skillCategoryId) ?? desc.label;

    const reasonFr =
      tBucket.mistakesCount > 0
        ? `${tBucket.mistakesCount} erreur${tBucket.mistakesCount > 1 ? 's' : ''} récente${tBucket.mistakesCount > 1 ? 's' : ''} · Rétention ${retentionRatePct ?? 0}%`
        : tBucket.dueCount > 0
        ? `${tBucket.dueCount} carte${tBucket.dueCount > 1 ? 's' : ''} échue${tBucket.dueCount > 1 ? 's' : ''} · Rétention ${retentionRatePct ?? 0}%`
        : trackedCount > 0
        ? `${trackedCount}/${tBucket.items.length} révisées · Rétention ${retentionRatePct ?? 0}%`
        : `${tBucket.items.length} items disponibles · À initier (${userLevel})`;

    const sampleWords = [...tBucket.items]
      .sort((a, b) => {
        const ra = recordById.get(a.itemId)?.retentionScore ?? 60;
        const rb = recordById.get(b.itemId)?.retentionScore ?? 60;
        return ra - rb;
      })
      .slice(0, 3)
      .map((it) => ({
        itemId: it.itemId,
        english: it.english,
        french: it.french,
        cefrLevel: it.cefrLevel
      }));

    if (urgencyLevel === 'urgent' || urgencyLevel === 'high') {
      catBuckets.get(tBucket.skillCategoryId)!.priorityTopicsCount += 1;
    }

    priorityTopics.push({
      topic: tBucket.topic,
      skillCategoryId: tBucket.skillCategoryId,
      skillCategoryLabel,
      dominantType,
      totalItems: tBucket.items.length,
      trackedItems: trackedCount,
      dueCount: tBucket.dueCount,
      mistakesCount: tBucket.mistakesCount,
      retentionRatePct,
      avgResponseTimeMs,
      nextReviewDateIso: tBucket.earliestNextReviewIso,
      nextReviewLabelFr,
      priorityScore,
      urgencyLevel,
      urgencyLabelFr,
      reasonFr,
      sampleWords
    });
  }

  priorityTopics.sort((a, b) => b.priorityScore - a.priorityScore);

  const categories: SkillCategoryRetentionPoint[] = SKILL_CATEGORY_ORDER.map((catId) => {
    const desc = SKILL_CATEGORY_DESCRIPTORS[catId];
    const b = catBuckets.get(catId)!;
    const activeSkills = b.skills.filter((s) => s.enabled);

    let skillMasteryAvgPct = 0;
    if (activeSkills.length > 0) {
      const sum = activeSkills.reduce(
        (acc, sk) => acc + computeMasterSkillProgress(sk, user, avgScore).percentage,
        0
      );
      skillMasteryAvgPct = Math.round(sum / activeSkills.length);
    }

    let measuredRetentionPct: number | null = null;
    if (b.records.length > 0) {
      const avgSrs = b.retentionSum / b.records.length;
      const accuracyPct =
        b.totalReviews > 0 ? (b.correctReviews / b.totalReviews) * 100 : avgSrs;
      measuredRetentionPct = Math.max(
        0,
        Math.min(100, Math.round(avgSrs * 0.65 + accuracyPct * 0.35))
      );
    }

    const coveragePct =
      b.catalogItems.length > 0
        ? Math.round((b.records.length / b.catalogItems.length) * 100)
        : 0;

    return {
      categoryId: catId,
      categoryLabel: categoryLabelById.get(catId) ?? desc.label,
      shortLabel: desc.shortLabel,
      pedagogicalFocusFr: desc.pedagogicalFocusFr,
      skillsCount: b.skills.length,
      activeSkillsCount: activeSkills.length,
      skillTitles: b.skills.map((s) => s.title),
      catalogItemsCount: b.catalogItems.length,
      trackedItemsCount: b.records.length,
      coveragePct,
      masteredItemsCount: b.masteredItemsCount,
      dueItemsCount: b.dueItemsCount,
      mistakesCount: b.mistakesCount,
      totalReviews: b.totalReviews,
      measuredRetentionPct,
      chartRetentionPct: measuredRetentionPct ?? 0,
      skillMasteryAvgPct,
      targetThresholdPct: 80,
      priorityTopicsCount: b.priorityTopicsCount
    };
  });

  const totalTrackedCards = records.length;
  const totalDueCards = records.filter((r) =>
    isItemDueForReview(r.nextReviewDate, nowDate)
  ).length;

  let overallRetentionPct: number | null = null;
  if (totalTrackedCards > 0) {
    const avgSrs =
      records.reduce((sum, r) => sum + (r.retentionScore ?? 0), 0) /
      totalTrackedCards;
    const totalReviews = records.reduce((sum, r) => sum + (r.totalReviews ?? 0), 0);
    const correctReviews = records.reduce(
      (sum, r) => sum + (r.correctReviews ?? 0),
      0
    );
    const acc = totalReviews > 0 ? (correctReviews / totalReviews) * 100 : avgSrs;
    overallRetentionPct = Math.max(
      0,
      Math.min(100, Math.round(avgSrs * 0.65 + acc * 0.35))
    );
  }

  const trackedCategories = categories.filter(
    (c) => c.measuredRetentionPct !== null
  );
  const weakestCategory =
    trackedCategories.length > 0
      ? [...trackedCategories].sort(
          (a, b) =>
            (a.measuredRetentionPct ?? 100) - (b.measuredRetentionPct ?? 100)
        )[0]
      : [...categories].sort(
          (a, b) => a.skillMasteryAvgPct - b.skillMasteryAvgPct
        )[0] ?? null;

  const strongestCategory =
    trackedCategories.length > 0
      ? [...trackedCategories].sort(
          (a, b) => (b.measuredRetentionPct ?? 0) - (a.measuredRetentionPct ?? 0)
        )[0]
      : [...categories].sort(
          (a, b) => b.skillMasteryAvgPct - a.skillMasteryAvgPct
        )[0] ?? null;

  return {
    totalMasterSkills: effectiveSkills.length,
    activeMasterSkills: effectiveSkills.filter((s) => s.enabled).length,
    totalTrackedCards,
    totalCatalogCards: catalog.length,
    overallRetentionPct,
    totalDueCards,
    categories,
    priorityTopics,
    weakestCategory,
    strongestCategory
  };
}
