import { describe, expect, it } from 'bun:test'
import { detectNer, type TokenClassifier } from './classifier'

describe('inference coverage', () => {
  it('counts normalised text before deciding whether a single window fits', async () => {
    const inputs: string[] = []
    const classifier: TokenClassifier = async (text) => {
      inputs.push(text)
      return []
    }
    classifier.countTokens = (text) => (text.includes('-') ? 1 : text.length)
    await detectNer('Jo-Anne Smith', classifier, 0.4, 8)
    expect(inputs.every((t) => t.length <= 8)).toBe(true)
    expect(inputs.join('')).toContain('Jo Anne ')
    expect(inputs.at(-1)).toBe('Smith')
  })
  it('recounts joined segments when tokenisation depends on neighbouring text', async () => {
    const inputs: string[] = []
    const classifier: TokenClassifier = async (text) => {
      inputs.push(text)
      return []
    }
    const count = (text: string) =>
      text.length + Number(text.includes('a b')) * 10
    classifier.countTokens = count
    const raw = 'a b c d e f g h i j'
    await detectNer(raw, classifier, 0.4, 12)
    expect(inputs.every((text) => count(text) <= 12)).toBe(true)
    expect(inputs[0]).toBe('a ')
    expect(inputs.at(-1)?.endsWith('j')).toBe(true)
  })
  it('rejects a missing batch result instead of reporting a clean window', async () => {
    const classifier: TokenClassifier = async () => []
    classifier.countTokens = (text) => text.length
    classifier.classifyBatch = async () => [[]]
    await expect(
      detectNer('word '.repeat(60), classifier, 0.4, 80),
    ).rejects.toThrow('Incomplete detection batch')
  })
  it('reuses counts for repeated words within one document only', async () => {
    let calls = 0
    const classifier: TokenClassifier = async () => []
    classifier.countTokens = (text) => {
      if (text === 'repeated ') calls++
      return text.length
    }
    await detectNer('repeated '.repeat(100), classifier)
    expect(calls).toBe(1)
    await detectNer('repeated '.repeat(100), classifier)
    expect(calls).toBe(2)
  })
})
