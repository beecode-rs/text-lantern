import { TtsProvider, type Voice } from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'
import { voiceLabelUtil } from '#src/shared/voice/voice-label'

export const voiceLangUtil = {
  isMacOsLanguageSelected(params: { code: string; macOsVoiceLanguages: string[] | undefined }): boolean {
    const { code, macOsVoiceLanguages } = params
    if (macOsVoiceLanguages === undefined) {
      return true
    }

    return macOsVoiceLanguages.includes(code)
  },

  isVoiceOffered(params: { macOsVoiceLanguages: string[] | undefined; voice: Voice }): boolean {
    const { macOsVoiceLanguages, voice } = params
    if (voice.provider !== TtsProvider.MACOS) {
      return true
    }

    return this.isMacOsLanguageSelected({ code: voice.lang, macOsVoiceLanguages })
  },

  resolveLangCode(params: { id: string; voices: Voice[] }): string {
    const { id, voices } = params
    const parsed = voiceIdParser.parse({ id })
    const listedVoice = voices.find((voice) => {
      return voice.provider === parsed.provider && voice.name === parsed.name
    })
    if (listedVoice) {
      return listedVoice.lang
    }

    return voiceLabelUtil.langCode({ id })
  },

  resolveSelectedMacOsVoiceLanguages(params: {
    availableCodes: string[]
    macOsVoiceLanguages: string[] | undefined
  }): string[] {
    const { availableCodes, macOsVoiceLanguages } = params
    if (macOsVoiceLanguages === undefined) {
      return availableCodes
    }

    return availableCodes.filter((code) => {
      return macOsVoiceLanguages.includes(code)
    })
  },

  toggleMacOsVoiceLanguage(params: {
    availableCodes: string[]
    code: string
    macOsVoiceLanguages: string[] | undefined
  }): string[] | undefined {
    const { availableCodes, code, macOsVoiceLanguages } = params
    const selectedCodes = this.resolveSelectedMacOsVoiceLanguages({ availableCodes, macOsVoiceLanguages })
    if (!availableCodes.includes(code)) {
      return this.toStoredMacOsVoiceLanguages({ availableCodes, selectedCodes })
    }
    if (selectedCodes.includes(code)) {
      const remainingCodes = selectedCodes.filter((selectedCode) => {
        return selectedCode !== code
      })

      return this.toStoredMacOsVoiceLanguages({ availableCodes, selectedCodes: remainingCodes })
    }

    return this.toStoredMacOsVoiceLanguages({ availableCodes, selectedCodes: [...selectedCodes, code] })
  },

  toStoredMacOsVoiceLanguages(params: { availableCodes: string[]; selectedCodes: string[] }): string[] | undefined {
    const { availableCodes, selectedCodes } = params
    const isEveryLanguageSelected = availableCodes.every((code) => {
      return selectedCodes.includes(code)
    })
    if (isEveryLanguageSelected) {
      return undefined
    }

    return selectedCodes
  },
}
