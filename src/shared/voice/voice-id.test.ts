// Supplements: no voice-id.contract.yaml exists for this module on purpose.
// Covers: voiceIdParser build/parse round-trips, including macOS voice names that contain spaces and parentheses.
// This is a Vitest fallback because contract yaml cannot load this subject: the contract runner imports the
// subject module outside Vite's pipeline, so the `#src/shared/types` import (the TtsProvider enum, used at runtime)
// cannot be resolved.
import { describe, expect, it } from 'vitest'

import { TtsProvider } from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'

describe('voiceIdParser.build', () => {
  it('prefixes the voice name with the provider', () => {
    expect(voiceIdParser.build({ name: 'Samantha', provider: TtsProvider.MACOS })).toBe('MACOS/Samantha')

    expect(voiceIdParser.build({ name: 'af_heart', provider: TtsProvider.KOKORO })).toBe('KOKORO/af_heart')

    expect(voiceIdParser.build({ name: 'en_US-lessac-medium', provider: TtsProvider.PIPER })).toBe(
      'PIPER/en_US-lessac-medium',
    )
  })

  it('keeps names that contain spaces and parentheses intact', () => {
    expect(voiceIdParser.build({ name: 'Eddy (English (US))', provider: TtsProvider.MACOS })).toBe(
      'MACOS/Eddy (English (US))',
    )
  })

  it('builds a provider-only id from an empty name', () => {
    expect(voiceIdParser.build({ name: '', provider: TtsProvider.PIPER })).toBe('PIPER/')
  })
})

describe('voiceIdParser.parse', () => {
  it('splits a qualified id into provider and name', () => {
    expect(voiceIdParser.parse({ id: 'MACOS/Samantha' })).toEqual({ name: 'Samantha', provider: TtsProvider.MACOS })

    expect(voiceIdParser.parse({ id: 'MACOS/Eddy (English (US))' })).toEqual({
      name: 'Eddy (English (US))',
      provider: TtsProvider.MACOS,
    })

    expect(voiceIdParser.parse({ id: 'KOKORO/af_heart' })).toEqual({ name: 'af_heart', provider: TtsProvider.KOKORO })

    expect(voiceIdParser.parse({ id: 'PIPER/en_US-lessac-medium' })).toEqual({
      name: 'en_US-lessac-medium',
      provider: TtsProvider.PIPER,
    })
  })

  it('splits only at the first slash', () => {
    expect(voiceIdParser.parse({ id: 'MACOS/a/b' })).toEqual({ name: 'a/b', provider: TtsProvider.MACOS })
  })

  it('treats an unqualified id as a Piper voice', () => {
    expect(voiceIdParser.parse({ id: 'en_US-lessac-medium' })).toEqual({
      name: 'en_US-lessac-medium',
      provider: TtsProvider.PIPER,
    })

    expect(voiceIdParser.parse({ id: '' })).toEqual({ name: '', provider: TtsProvider.PIPER })
  })

  it('treats an unknown provider prefix as a Piper voice name', () => {
    expect(voiceIdParser.parse({ id: 'UNKNOWN/voice' })).toEqual({ name: 'UNKNOWN/voice', provider: TtsProvider.PIPER })
  })
})
