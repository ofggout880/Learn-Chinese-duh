import type { SkillAxis } from '../types/learning';
import type { QuestionKind } from './quizGenerator';

export const SKILL_AXES: SkillAxis[] = ['comp', 'listen', 'prod', 'ctx'];

export const SKILL_LABELS: Record<SkillAxis, { label: string; desc: string }> = {
  comp: {
    label: 'Compréhension',
    desc: 'Lire un hanzi et retrouver son sens, son image ou son pinyin',
  },
  listen: {
    label: 'Écoute',
    desc: 'Reconnaître le caractère, le pinyin ou le sens à partir de la piste MP3',
  },
  prod: {
    label: 'Production / Écriture',
    desc: 'Retrouver le caractère chinois à partir du français ou d’une illustration',
  },
  ctx: {
    label: 'Contexte',
    desc: 'Compléter une phrase à trous ou remettre les mots d’une phrase dans l’ordre',
  },
};

export const SKILL_BY_KIND: Record<QuestionKind, SkillAxis> = {
  'hanzi-to-fr': 'comp',
  'hanzi-to-image': 'comp',
  'hanzi-to-pinyin': 'comp',
  'audio-to-hanzi': 'listen',
  'audio-to-pinyin': 'listen',
  'audio-to-fr': 'listen',
  'fr-to-hanzi': 'prod',
  'image-to-hanzi': 'prod',
  'sentence-cloze': 'ctx',
  'sentence-order': 'ctx',
};

export const KNOWN_QUESTION_KINDS: QuestionKind[] = Object.keys(SKILL_BY_KIND) as QuestionKind[];

export function getSkillForKind(kind: string): SkillAxis | null {
  if (Object.prototype.hasOwnProperty.call(SKILL_BY_KIND, kind)) {
    return SKILL_BY_KIND[kind as QuestionKind];
  }
  return null;
}
