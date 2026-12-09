import { createPreference } from './createPreference'

// Text-to-speech for the listen screen. Shared by client and server (the speech route only accepts
// a model and voice from this list), like generationModel.ts.

// A story's language is read off its text, not the UI language: an English story is read with an
// English voice even in the Chinese UI, and the reverse.
export type SpeechLanguage = 'en' | 'zh'
export type VoiceGender = 'female' | 'male'

export interface SpeechVoice {
  id: string
  label: string
  gender: VoiceGender
  // The story languages this voice is offered for.
  languages: readonly SpeechLanguage[]
}

export interface SpeechModel {
  id: string
  label: string
  voices: readonly SpeechVoice[]
}

const en = ['en'] as const
const zh = ['zh'] as const

// One entry per speech model the reader can pick from. With a single entry the listen screen shows
// no model switch; add another (with its voices) and the switch appears.
export const SPEECH_MODELS: readonly SpeechModel[] = [
  {
    id: 'hexgrad/kokoro-82m',
    label: 'Kokoro',
    voices: [
      { id: 'af_heart', label: 'Heart', gender: 'female', languages: en },
      { id: 'af_bella', label: 'Bella', gender: 'female', languages: en },
      { id: 'af_nicole', label: 'Nicole', gender: 'female', languages: en },
      { id: 'af_sarah', label: 'Sarah', gender: 'female', languages: en },
      { id: 'af_sky', label: 'Sky', gender: 'female', languages: en },
      { id: 'am_michael', label: 'Michael', gender: 'male', languages: en },
      { id: 'am_fenrir', label: 'Fenrir', gender: 'male', languages: en },
      { id: 'am_onyx', label: 'Onyx', gender: 'male', languages: en },
      { id: 'bf_emma', label: 'Emma (UK)', gender: 'female', languages: en },
      { id: 'bf_isabella', label: 'Isabella (UK)', gender: 'female', languages: en },
      { id: 'bm_george', label: 'George (UK)', gender: 'male', languages: en },
      { id: 'bm_fable', label: 'Fable (UK)', gender: 'male', languages: en },
      { id: 'zf_xiaobei', label: '晓北', gender: 'female', languages: zh },
      { id: 'zf_xiaoni', label: '晓妮', gender: 'female', languages: zh },
      { id: 'zf_xiaoxiao', label: '晓晓', gender: 'female', languages: zh },
      { id: 'zf_xiaoyi', label: '晓伊', gender: 'female', languages: zh },
      { id: 'zm_yunjian', label: '云健', gender: 'male', languages: zh },
      { id: 'zm_yunxi', label: '云希', gender: 'male', languages: zh },
      { id: 'zm_yunxia', label: '云夏', gender: 'male', languages: zh },
      { id: 'zm_yunyang', label: '云扬', gender: 'male', languages: zh },
    ],
  },
]

export function findSpeechModel(modelId: unknown): SpeechModel | undefined {
  return SPEECH_MODELS.find(model => model.id === modelId)
}

export function isSpeechVoiceOf(modelId: unknown, voiceId: unknown): boolean {
  return !!findSpeechModel(modelId)?.voices.some(voice => voice.id === voiceId)
}

export function voicesFor(modelId: string, language: SpeechLanguage): SpeechVoice[] {
  return (findSpeechModel(modelId) ?? SPEECH_MODELS[0]).voices.filter(voice => voice.languages.includes(language))
}

// --- Preferences -------------------------------------------------------------------------------

const DEFAULT_MODEL_ID = SPEECH_MODELS[0].id

const modelPreference = createPreference<string>({
  key: 'piece:speech-model',
  defaultValue: DEFAULT_MODEL_ID,
  parse: raw => (findSpeechModel(raw) ? raw! : DEFAULT_MODEL_ID),
})

export const useSpeechModel = modelPreference.use
export const setSpeechModel = modelPreference.set

// One remembered voice per (model, language), so switching model or reading a story in the other
// language doesn't throw away a pick made elsewhere.
function voicePreference(modelId: string, language: SpeechLanguage) {
  const fallback = voicesFor(modelId, language)[0].id
  return createPreference<string>({
    key: `piece:speech-voice:${modelId}:${language}`,
    defaultValue: fallback,
    parse: raw => (raw && voicesFor(modelId, language).some(voice => voice.id === raw) ? raw : fallback),
  })
}

const VOICE_PREFERENCES = new Map(
  SPEECH_MODELS.flatMap(model =>
    (['en', 'zh'] as const).map(language => [`${model.id}:${language}`, voicePreference(model.id, language)] as const),
  ),
)

function voicePreferenceFor(modelId: string, language: SpeechLanguage) {
  return VOICE_PREFERENCES.get(`${modelId}:${language}`) ?? VOICE_PREFERENCES.get(`${DEFAULT_MODEL_ID}:${language}`)!
}

export function useSpeechVoice(modelId: string, language: SpeechLanguage): string {
  // Every voice preference is subscribed on every render so the hook order never depends on which
  // model or language is current.
  const values = new Map<string, string>()
  for (const [key, preference] of VOICE_PREFERENCES) values.set(key, preference.use())
  return values.get(`${modelId}:${language}`) ?? voicePreferenceFor(modelId, language).get()
}

export function setSpeechVoice(modelId: string, language: SpeechLanguage, voiceId: string) {
  voicePreferenceFor(modelId, language).set(voiceId)
}

// Playback speed is applied by the player (the audio element's rate), not sent to the model: a
// change takes effect mid-sentence and doesn't make the clips already fetched wrong.
export const SPEECH_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const
export type SpeechSpeed = (typeof SPEECH_SPEEDS)[number]

const speedPreference = createPreference<SpeechSpeed>({
  key: 'piece:speech-speed',
  defaultValue: 1,
  parse: raw => SPEECH_SPEEDS.find(speed => String(speed) === raw) ?? 1,
})

export const useSpeechSpeed = speedPreference.use
export const setSpeechSpeed = speedPreference.set

// The speed after this one, wrapping around: the dock's speed pill steps through them.
export function nextSpeechSpeed(speed: SpeechSpeed): SpeechSpeed {
  const at = SPEECH_SPEEDS.indexOf(speed)
  return SPEECH_SPEEDS[(at + 1) % SPEECH_SPEEDS.length]
}
