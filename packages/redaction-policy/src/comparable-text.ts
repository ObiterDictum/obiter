const CHARACTER =
  /(?<ignored>\p{Default_Ignorable_Code_Point})|(?<space>\s[\s\p{Default_Ignorable_Code_Point}]*)|(?<mark>\p{M})|[^]/gu
const PRESENTATION_FORM =
  /[\u0132\u0133\uFB00-\uFDFF\uFE70-\uFEFE\uFF01-\uFFEE]/gu
const APOSTROPHE = /[\u2018\u2019\u201B\u02BC\u2032`\u00B4]/gu
const HYPHEN = /[\u2010-\u2013\u2212\uFE63]/gu
const LINE_BREAK = /\r\n|[\n\r\u2028]/gu
const PARAGRAPH_BREAK = /[\f\u2029]/u

export interface ComparableText {
  text: string
  starts: number[]
  ends: number[]
}

function comparableCharacter(value: string) {
  return value
    .normalize('NFC')
    .replace(PRESENTATION_FORM, (form) => form.normalize('NFKC'))
    .replace(APOSTROPHE, "'")
    .replace(HYPHEN, '-')
    .toLowerCase()
    .replace('ς', 'σ')
}

function comparableSpace(value: string) {
  const breaks = value.match(LINE_BREAK)?.length ?? 0
  return breaks > 1 || PARAGRAPH_BREAK.test(value) ? '\n' : ' '
}

export function comparableText(source: string): ComparableText {
  const parts: string[] = []
  const starts: number[] = []
  const ends: number[] = []
  let character = ''
  let start = 0
  let end = 0
  const add = (text: string) => {
    parts.push(text)
    for (let unit = 0; unit < text.length; unit += 1) {
      starts.push(start)
      ends.push(end)
    }
  }
  const addCharacter = () => {
    if (character) add(comparableCharacter(character))
    character = ''
  }

  for (const match of source.matchAll(CHARACTER)) {
    if (match.groups?.ignored) continue
    if (match.groups?.mark && character) character += match[0]
    else {
      addCharacter()
      start = match.index
      character = match.groups?.space ? '' : match[0]
    }
    end = match.index + match[0].length
    if (match.groups?.space) add(comparableSpace(match[0]))
  }
  addCharacter()
  return { text: parts.join(''), starts, ends }
}
