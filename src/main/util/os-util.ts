import { OS } from '#src/main/business/enum/os-enum'

export const osUtil = {
  resolvePlatform(): OS {
    switch (process.platform) {
      case 'darwin': {
        return OS.MACOS
      }
      case 'win32': {
        return OS.WINDOWS
      }
      default: {
        return OS.LINUX
      }
    }
  },
}
