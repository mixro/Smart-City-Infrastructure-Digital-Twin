import type { Dept } from '../engine/city'
import type { LabId } from './labs'

export type Block =
  | { k: 'p'; text: string }
  | { k: 'h'; text: string }
  | { k: 'list'; items: string[] }
  | { k: 'key'; text: string }
  | { k: 'formula'; expr: string; where: [symbol: string, meaning: string, unit?: string][] }
  | { k: 'example'; title: string; steps: string[] }
  | { k: 'chain'; steps: { dept: Dept; text: string }[]; caption?: string }
  | { k: 'live'; title: string; keys: string[] }
  | { k: 'lab'; id: LabId }

export interface Question {
  q: string
  options: string[]
  answer: number
  why: string
}

export interface Lesson {
  id: string
  title: string
  minutes: number
  /** One line shown in the course outline. */
  summary: string
  objectives: string[]
  blocks: Block[]
  quiz: Question[]
}

export interface Module {
  id: string
  title: string
  dept: Dept | 'system'
  intro: string
  lessons: Lesson[]
}
