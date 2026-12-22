import type { ClientConfig, ModuleConfig, Question } from './types';

export type SurveyConfig = Record<string, ModuleConfig[]>;
export type SurveyModule = ModuleConfig & { serviceName: string };

const RATING_10_SUFFIX = '--rating10';
const textKey = (text: string) => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

export function baseQuestionId(id: string): string {
  return id.endsWith(RATING_10_SUFFIX) ? id.slice(0, -RATING_10_SUFFIX.length) : id;
}

export function ratingMax(question: Question): 5 | 10 | null {
  if (question.type === 'rating10') return 10;
  if (question.type === 'rating') return 5;
  return null;
}

// Keep the scale in the answer's existing questionId field so old answers
// remain distinguishable even after an administrator changes the question type.
export function withQuestionType(question: Question, type: Question['type']): Question {
  const id = baseQuestionId(question.id);
  return { ...question, type, id: type === 'rating10' ? id + RATING_10_SUFFIX : id };
}

export function scoreOutOfTen(questionId: string, value: number): number | null {
  const max = questionId.endsWith(RATING_10_SUFFIX) ? 10 : 5;
  if (!Number.isInteger(value) || value < 1 || value > max) return null;
  return value * 10 / max;
}

function normalizeQuestions(questions: Question[]): Question[] {
  const byId = new Map<string, Question>();
  for (const question of questions) {
    if (!question?.id || typeof question.text !== 'string') continue;
    // Recover the type even if an older backend sends the legacy rating type.
    const type = question.type === 'rating' && question.id.endsWith(RATING_10_SUFFIX)
      ? 'rating10' : question.type;
    const normalized = withQuestionType(question, type);
    byId.set(baseQuestionId(normalized.id), normalized);
  }
  const seenText = new Set<string>();
  return [...byId.values()].filter(question => {
    const key = JSON.stringify([textKey(question.text), question.type]);
    if (seenText.has(key)) return false;
    seenText.add(key);
    return true;
  });
}

// A duplicated module can contain additional questions in another copy.
// Merge by ID rather than dropping the entire repeated row.
export function normalizeSurveyConfig(config: SurveyConfig): SurveyConfig {
  return Object.fromEntries(Object.entries(config || {}).map(([service, modules]) => {
    const byId = new Map<string, ModuleConfig>();
    for (const module of Array.isArray(modules) ? modules : []) {
      if (!module?.id) continue;
      const previous = byId.get(module.id);
      byId.set(module.id, {
        ...previous,
        ...module,
        questions: [...(previous?.questions || []), ...(Array.isArray(module.questions) ? module.questions : [])],
      });
    }
    return [service, [...byId.values()].map(module => ({
      ...module, questions: normalizeQuestions(module.questions),
    }))];
  }));
}

export function normalizeClient<T extends Partial<ClientConfig>>(client: T): T {
  return {
    ...client,
    ...(client.services !== undefined ? { services: [...new Set(client.services)] } : {}),
    ...(client.activeModules !== undefined ? { activeModules: [...new Set(client.activeModules)] } : {}),
  };
}

export function getServiceModules(services: string[], config: SurveyConfig): SurveyModule[] {
  const seen = new Set<string>();
  const result: SurveyModule[] = [];
  for (const serviceName of new Set(services)) {
    for (const module of config[serviceName] || []) {
      if (seen.has(module.id)) continue;
      seen.add(module.id);
      result.push({ ...module, serviceName });
    }
  }
  return result;
}
