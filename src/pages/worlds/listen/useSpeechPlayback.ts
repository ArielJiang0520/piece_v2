import { useCallback, useEffect, useRef, useState } from 'react'
import type { ListenParagraph } from './listenParagraphs'

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

// How many paragraphs past the one playing are fetched ahead, so the next one is ready when the
// current one ends.
const PREFETCH_AHEAD = 2

interface UseSpeechPlaybackOptions {
  pieceId: number | null
  paragraphs: ListenParagraph[]
  model: string
  voice: string
  speed: number
}

// Reads a piece aloud one paragraph at a time through one <audio> element. Audio is fetched per
// paragraph and held only for this visit (object URLs, released on leave or voice change) — nothing
// is stored.
export function useSpeechPlayback({ pieceId, paragraphs, model, voice, speed }: UseSpeechPlaybackOptions) {
  const [current, setCurrent] = useState(0)
  const [status, setStatus] = useState<PlaybackStatus>('idle')

  const audioRef = useRef<HTMLAudioElement | null>(null)
  // index -> object URL of its mp3 (null: nothing to read there).
  const clipsRef = useRef(new Map<number, Promise<string | null>>())
  const fetchAbortRef = useRef(new AbortController())
  // Which paragraph the <audio> element currently holds, so Play after Pause resumes it in place.
  const loadedRef = useRef<number | null>(null)
  // Bumped on every new playFrom, so a slow fetch for a paragraph the reader has moved past
  // doesn't start playing over the one they picked.
  const runRef = useRef(0)
  const unlockedRef = useRef(false)

  const paragraphsRef = useRef(paragraphs)
  paragraphsRef.current = paragraphs

  // Speed is the audio element's rate, so a change lands immediately with nothing refetched.
  const speedRef = useRef(speed)
  speedRef.current = speed
  useEffect(() => {
    const el = audioRef.current
    if (!el) return
    el.defaultPlaybackRate = speed
    el.playbackRate = speed
  }, [speed])

  const releaseClips = useCallback(() => {
    fetchAbortRef.current.abort()
    fetchAbortRef.current = new AbortController()
    for (const clip of clipsRef.current.values()) {
      clip.then(url => { if (url) URL.revokeObjectURL(url) }, () => {})
    }
    clipsRef.current = new Map()
    loadedRef.current = null
  }, [])

  const fetchClip = useCallback((index: number): Promise<string | null> => {
    const cached = clipsRef.current.get(index)
    if (cached) return cached
    const paragraph = paragraphsRef.current[index]
    const signal = fetchAbortRef.current.signal
    const clip = (async () => {
      if (!paragraph?.speakable || pieceId == null) return null
      const res = await fetch(`/api/pieces/${pieceId}/speech`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: paragraph.text, model, voice }),
        signal,
      })
      if (res.status === 204) return null
      if (!res.ok) throw new Error(`speech ${res.status}`)
      return URL.createObjectURL(await res.blob())
    })()
    clipsRef.current.set(index, clip)
    // A failed fetch is forgotten, so trying again actually asks again.
    clip.catch(() => {
      if (clipsRef.current.get(index) === clip) clipsRef.current.delete(index)
    })
    return clip
  }, [pieceId, model, voice])

  const audio = useCallback(() => {
    if (!audioRef.current) audioRef.current = new Audio()
    return audioRef.current
  }, [])

  // iOS only lets an <audio> element play from inside a tap. The first clip arrives after a
  // network round trip — outside the tap — so the element is started on a silent clip within the
  // tap itself, which lets every later play() through.
  const unlock = useCallback(() => {
    if (unlockedRef.current) return
    unlockedRef.current = true
    const el = audio()
    el.src = SILENT_WAV
    // Cut short by the real clip replacing it is expected; only a refusal means try again next tap.
    el.play().catch(error => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') unlockedRef.current = false
    })
  }, [audio])

  const playFrom = useCallback(async (start: number) => {
    const run = ++runRef.current
    const el = audio()
    el.pause()
    let index = start
    // Skip past anything with nothing to read.
    while (index < paragraphsRef.current.length && !paragraphsRef.current[index].speakable) index++
    if (index >= paragraphsRef.current.length) {
      setStatus('idle')
      setCurrent(0)
      loadedRef.current = null
      return
    }
    setCurrent(index)
    setStatus('loading')

    for (let ahead = 1; ahead <= PREFETCH_AHEAD; ahead++) {
      if (index + ahead < paragraphsRef.current.length) fetchClip(index + ahead).catch(() => {})
    }

    let url: string | null
    try {
      url = await fetchClip(index)
    } catch {
      if (run === runRef.current) setStatus('error')
      return
    }
    if (run !== runRef.current) return
    if (!url) {
      void playFrom(index + 1)
      return
    }

    el.src = url
    el.defaultPlaybackRate = speedRef.current
    el.playbackRate = speedRef.current
    loadedRef.current = index
    try {
      await el.play()
      if (run === runRef.current) setStatus('playing')
    } catch {
      // Blocked by the browser (no tap to play from): wait for the reader to press Play.
      if (run === runRef.current) setStatus('paused')
    }
  }, [audio, fetchClip])

  // One paragraph ends, the next begins.
  const currentRef = useRef(current)
  currentRef.current = current
  useEffect(() => {
    const el = audio()
    const onEnded = () => {
      if (loadedRef.current !== currentRef.current) return
      void playFrom(currentRef.current + 1)
    }
    el.addEventListener('ended', onEnded)
    return () => el.removeEventListener('ended', onEnded)
  }, [audio, playFrom])

  const pause = useCallback(() => {
    runRef.current++
    audio().pause()
    setStatus('paused')
  }, [audio])

  const play = useCallback(() => {
    unlock()
    const el = audio()
    if (loadedRef.current === currentRef.current && el.src && !el.ended) {
      runRef.current++
      el.play().then(() => setStatus('playing'), () => setStatus('paused'))
      return
    }
    void playFrom(currentRef.current)
  }, [audio, playFrom, unlock])

  // Tapping a paragraph starts reading from it, whether or not something is playing.
  const playAt = useCallback((index: number) => {
    unlock()
    void playFrom(index)
  }, [playFrom, unlock])

  // A new model or voice makes every fetched clip wrong. Whatever was playing picks up again from
  // the same paragraph in the new voice; a paused one waits for Play.
  const statusRef = useRef(status)
  statusRef.current = status
  const firstVoiceRef = useRef(true)
  useEffect(() => {
    if (firstVoiceRef.current) {
      firstVoiceRef.current = false
      return
    }
    const wasRunning = statusRef.current === 'playing' || statusRef.current === 'loading'
    runRef.current++
    audio().pause()
    releaseClips()
    if (wasRunning) void playFrom(currentRef.current)
    else if (statusRef.current !== 'idle') setStatus('paused')
  }, [model, voice, audio, playFrom, releaseClips])

  // Leaving the screen stops the voice and lets go of every clip.
  useEffect(() => () => {
    runRef.current++
    const el = audioRef.current
    if (el) {
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
    releaseClips()
  }, [releaseClips])

  return { current, status, play, pause, playAt }
}

// 0.05s of 8 kHz mono silence, as a WAV data URI — just enough for iOS to count the element as
// started by the reader.
const SILENT_WAV = (() => {
  const samples = 400
  const buffer = new ArrayBuffer(44 + samples)
  const view = new DataView(buffer)
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 8000, true)
  view.setUint32(28, 8000, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  write(36, 'data')
  view.setUint32(40, samples, true)
  for (let i = 0; i < samples; i++) view.setUint8(44 + i, 128)
  let binary = ''
  new Uint8Array(buffer).forEach(byte => { binary += String.fromCharCode(byte) })
  return `data:audio/wav;base64,${btoa(binary)}`
})()
