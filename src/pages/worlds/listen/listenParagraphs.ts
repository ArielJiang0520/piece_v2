import type { SpeechLanguage } from '@/preferences/speechVoice'
import { splitParagraphs } from '../generate/paragraphs'

// The unit the listen screen reads, highlights and lets the reader tap to start from: a paragraph.
// The speech model reads a whole paragraph in one go, so the voice carries across its sentences.
export interface ListenParagraph {
  index: number
  // Exactly as it appears in the piece body (the speech route checks that), trimmed.
  text: string
  // False for a paragraph with nothing to say (a "* * *" break): shown, skipped when reading.
  speakable: boolean
}

const HAN_RE = /\p{Script=Han}/gu
const LATIN_WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g

// Decided by the story's own text, not the UI language: Chinese when Han characters outnumber
// Latin words. A Chinese story with an English name in it stays Chinese, and the reverse.
export function detectSpeechLanguage(text: string): SpeechLanguage {
  const han = text.match(HAN_RE)?.length ?? 0
  const words = text.match(LATIN_WORD_RE)?.length ?? 0
  return han > words ? 'zh' : 'en'
}

export function splitListenParagraphs(body: string): ListenParagraph[] {
  return splitParagraphs(body).map((paragraph, index) => {
    const text = paragraph.text.trim()
    return { index, text, speakable: /[\p{L}\p{N}]/u.test(text) }
  })
}
