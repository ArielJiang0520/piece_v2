import { useEffect, useMemo, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2, Pause, Play } from 'lucide-react'
import { apiFetch } from '@/api'
import { useTopNavConfig } from '@/components/topNavConfig'
import { entityLabel } from '@/config'
import { useUiText } from '@/i18n'
import { useLanguageId } from '@/preferences/language'
import { useReadingFont } from '@/preferences/readingFont'
import { useReadingFontSize } from '@/preferences/readingFontSize'
import {
  nextSpeechSpeed,
  setSpeechModel,
  setSpeechSpeed,
  setSpeechVoice,
  useSpeechModel,
  useSpeechSpeed,
  useSpeechVoice,
} from '@/preferences/speechVoice'
import { ProseText, proseTextClass, proseTextStyle } from '../shared/ProseBody'
import type { PieceDetail } from '../shared/types'
import { detectSpeechLanguage, splitListenParagraphs } from './listenParagraphs'
import { useSpeechPlayback } from './useSpeechPlayback'
import VoiceSelector from './VoiceSelector'

// Listening to a saved piece: its text, read aloud a paragraph at a time with the paragraph being
// read highlighted. Its own screen — separate from the static reader and the generate screen. Tap
// any paragraph to read from there.
export default function ListenScreen() {
  const t = useUiText()
  const language = useLanguageId()
  const { id, promptId, pieceId: pieceIdParam } = useParams<{ id: string; promptId: string; pieceId: string }>()
  const pieceId = pieceIdParam ? Number(pieceIdParam) : null
  const readingFont = useReadingFont()
  const readingFontSize = useReadingFontSize()

  useTopNavConfig({ mainTitle: t.listen, backHref: `/worlds/${id}/prompt/${promptId}` })

  const pieceQuery = useQuery({
    queryKey: ['piece', pieceId],
    queryFn: () => apiFetch(`/api/pieces/${pieceId}`) as Promise<PieceDetail>,
    enabled: pieceId != null,
  })
  const body = pieceQuery.data?.body ?? ''

  const speechLanguage = useMemo(() => detectSpeechLanguage(body), [body])
  const paragraphs = useMemo(() => splitListenParagraphs(body), [body])
  const model = useSpeechModel()
  const voice = useSpeechVoice(model, speechLanguage)
  const speed = useSpeechSpeed()

  const { current, status, play, pause, playAt } = useSpeechPlayback({ pieceId, paragraphs, model, voice, speed })
  const active = status !== 'idle'

  // Keep the paragraph being read in view as the reading moves on.
  const paragraphRefs = useRef(new Map<number, HTMLParagraphElement>())
  useEffect(() => {
    if (status !== 'playing' && status !== 'loading') return
    const el = paragraphRefs.current.get(current)
    if (!el) return
    // Its top just under the nav, so a long paragraph is read from its start.
    const rect = el.getBoundingClientRect()
    if (rect.top < 64 || rect.top > window.innerHeight * 0.6) {
      window.scrollTo({ top: window.scrollY + rect.top - 72, behavior: 'smooth' })
    }
  }, [current, status])

  return (
    <div className="page-fade-in page-width px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6">
      {pieceQuery.isLoading ? (
        <div className="flex justify-center py-16 text-ink-4">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
        </div>
      ) : pieceQuery.isError || !body ? (
        <p className="t-meta py-16 text-center text-ink-4">
          {t.couldNotLoad(entityLabel('piece', {}, language))}
        </p>
      ) : (
        <div className="px-2">
          {paragraphs.map(paragraph => (
            <p
              key={paragraph.index}
              ref={el => {
                if (el) paragraphRefs.current.set(paragraph.index, el)
                else paragraphRefs.current.delete(paragraph.index)
              }}
              onClick={paragraph.speakable ? () => playAt(paragraph.index) : undefined}
              className={`${proseTextClass(readingFont)} -mx-2 mb-2 rounded-sm px-2 py-1 transition-colors duration-300 last:mb-0 ${
                active && paragraph.index === current ? 'bg-rose-pale' : ''
              }`}
              style={proseTextStyle(readingFontSize)}
            >
              <ProseText text={paragraph.text} />
            </p>
          ))}
        </div>
      )}

      {/* Bottom-left, under the left thumb: play/pause, then the voice. */}
      {body && (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 right-4 z-30">
          {status === 'error' && (
            <p className="t-meta mb-2 text-signal-red">{t.listenFailed}</p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={status === 'playing' || status === 'loading' ? pause : play}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-pale px-3.5 py-2.5 font-serif-zh text-[13px] italic leading-none text-rose-deep shadow-(--shadow-cta) transition-transform active:translate-y-px"
            >
              {status === 'loading' ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : status === 'playing' ? (
                <Pause aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Play aria-hidden="true" className="h-4 w-4" />
              )}
              {status === 'playing' || status === 'loading' ? t.pause : t.play}
            </button>
            {/* Steps through the speeds on each tap; applies at once, mid-paragraph. */}
            <button
              type="button"
              aria-label={t.speed}
              onClick={() => setSpeechSpeed(nextSpeechSpeed(speed))}
              className="inline-flex min-w-12 shrink-0 items-center justify-center rounded-full bg-paper/95 px-3 py-2.5 font-serif-zh text-[13px] italic leading-none text-ink-3 tabular-nums shadow-(--shadow-cta) transition-transform active:translate-y-px"
            >
              {speed}×
            </button>
            <VoiceSelector
              language={speechLanguage}
              model={model}
              voice={voice}
              onModelChange={setSpeechModel}
              onVoiceChange={next => setSpeechVoice(model, speechLanguage, next)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
