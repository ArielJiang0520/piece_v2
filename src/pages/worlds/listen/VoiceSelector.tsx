import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useUiText } from '@/i18n'
import { SPEECH_MODELS, findSpeechModel, voicesFor, type SpeechLanguage } from '@/preferences/speechVoice'

interface VoiceSelectorProps {
  language: SpeechLanguage
  model: string
  voice: string
  onModelChange: (model: string) => void
  onVoiceChange: (voice: string) => void
}

// The speech model and its voices for the story's language, in the model selector's dropdown
// style. Model and voice live in one menu because the voices depend on the model. It sits in the
// bottom dock, so the menu opens upward.
export default function VoiceSelector({ language, model, voice, onModelChange, onVoiceChange }: VoiceSelectorProps) {
  const t = useUiText()
  const buttonId = useId()
  const listboxId = `${buttonId}-listbox`
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const selectedModel = findSpeechModel(model) ?? SPEECH_MODELS[0]
  const voices = voicesFor(selectedModel.id, language)
  const selected = voices.find(option => option.id === voice) ?? voices[0]
  const hasModelChoice = SPEECH_MODELS.length > 1

  useEffect(() => {
    if (!menuOpen) return
    function handlePointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [menuOpen])

  return (
    <div ref={menuRef} className="relative flex min-w-0">
      <button
        id={buttonId}
        type="button"
        className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-paper/95 px-3 py-2.5 font-serif-zh text-[13px] italic leading-none text-ink-3 shadow-(--shadow-cta) transition-transform active:translate-y-px"
        aria-label={t.voice}
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        aria-controls={listboxId}
        onClick={() => setMenuOpen(open => !open)}
      >
        <span className="shrink-0 text-ink-4">{hasModelChoice ? selectedModel.label : t.voice}:</span>
        <span className="min-w-0 truncate">{selected.label}</span>
        <span className="shrink-0 text-ink-4">· {t[selected.gender]}</span>
        <ChevronDown
          className={`size-3 shrink-0 text-ink-4 transition-transform ${menuOpen ? '' : 'rotate-180'}`}
          aria-hidden="true"
        />
      </button>

      {menuOpen && (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-[min(15rem,calc(100vw-2rem))] overflow-hidden rounded-sm border border-rose-line bg-paper p-0.5 shadow-(--shadow-menu)">
          {/* Which model reads: the voices below are that model's. Only when there's a choice. */}
          {hasModelChoice && (
            <div className="flex gap-1 border-b border-rose-line/70 p-1.5" role="radiogroup" aria-label={t.model}>
              {SPEECH_MODELS.map(option => {
                const isSelected = option.id === selectedModel.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`flex-1 rounded-full px-3 py-1.5 font-serif-zh text-[13px] italic leading-none transition-colors ${
                      isSelected ? 'bg-rose-pale text-rose-deep' : 'text-ink-3 active:bg-paper-2'
                    }`}
                    onClick={() => onModelChange(option.id)}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          )}
          <div
            id={listboxId}
            className="max-h-[50vh] overflow-y-auto"
            role="listbox"
            aria-labelledby={buttonId}
          >
            {voices.map(option => {
              const isSelected = option.id === selected.id
              return (
                <button
                  key={option.id}
                  type="button"
                  className="flex w-full items-center gap-2.5 rounded-xs px-2.5 py-2 text-left text-ink transition-colors active:bg-rose-pale/55"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onVoiceChange(option.id)
                    setMenuOpen(false)
                  }}
                >
                  <span className="min-w-0 flex-1 truncate font-serif-zh text-[13px] italic">{option.label}</span>
                  <span className="shrink-0 font-serif-zh text-[12px] italic text-ink-4">{t[option.gender]}</span>
                  <Check
                    className={`size-3.5 shrink-0 text-rose-deep ${isSelected ? 'opacity-100' : 'opacity-0'}`}
                    aria-hidden="true"
                  />
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
