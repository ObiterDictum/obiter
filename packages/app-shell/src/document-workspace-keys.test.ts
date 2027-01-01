import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { handleDocumentWorkspaceKeys } from './document-workspace-keys'

const DEFAULT_PLATFORM = navigator.platform
const DEFAULT_USER_AGENT = navigator.userAgent

function stubPlatform(platform: string, userAgent: string) {
  Object.defineProperty(window.navigator, 'platform', {
    value: platform,
    configurable: true,
  })
  Object.defineProperty(window.navigator, 'userAgent', {
    value: userAgent,
    configurable: true,
  })
}

afterEach(() => {
  stubPlatform(DEFAULT_PLATFORM, DEFAULT_USER_AGENT)
})

describe('document workspace keys', () => {
  it('fires a review letter only when focus is not in a text field', () => {
    const review = {
      onAccept: vi.fn(),
      onReject: vi.fn(),
      onNext: vi.fn(),
      onPrevious: vi.fn(),
    }
    const bare = (key: string, target?: EventTarget) => ({
      key,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      preventDefault: vi.fn(),
      target,
    })

    handleDocumentWorkspaceKeys(bare('a'), { review })
    expect(review.onAccept).toHaveBeenCalledTimes(1)

    const input = document.createElement('input')
    document.body.append(input)
    const typed = bare('a', input)
    handleDocumentWorkspaceKeys(typed, { review })

    expect(review.onAccept).toHaveBeenCalledTimes(1)
    expect(typed.preventDefault).not.toHaveBeenCalled()
  })
})
