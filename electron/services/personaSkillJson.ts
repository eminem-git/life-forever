export interface ParsedJsonObjectResponse {
  value: unknown
  extracted: string
  repaired: boolean
}

export function extractJsonBlock(raw: string): string {
  const text = String(raw || '').replace(/^\uFEFF/, '').trim()
  if (!text) return text

  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fencedMatch?.[1]) return fencedMatch[1].trim()

  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1)
  }

  return text
}

function escapeControlCharsInsideStrings(text: string): string {
  let output = ''
  let inString = false
  let escaped = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (!inString) {
      output += char
      if (char === '"') inString = true
      continue
    }

    if (escaped) {
      output += char
      escaped = false
      continue
    }

    if (char === '\\') {
      output += char
      escaped = true
      continue
    }

    if (char === '"') {
      output += char
      inString = false
      continue
    }

    if (char === '\n') {
      output += '\\n'
      continue
    }

    if (char === '\r') {
      output += '\\r'
      continue
    }

    if (char === '\t') {
      output += '\\t'
      continue
    }

    const code = char.charCodeAt(0)
    if (code < 0x20) {
      output += ' '
      continue
    }

    output += char
  }

  return output
}

function escapeSuspiciousQuotesInsideStrings(text: string): string {
  let output = ''
  let inString = false
  let escaped = false

  const nextNonWhitespace = (from: number): string => {
    for (let index = from; index < text.length; index += 1) {
      const char = text[index]
      if (!/\s/.test(char)) return char
    }
    return ''
  }

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (!inString) {
      output += char
      if (char === '"') inString = true
      continue
    }

    if (escaped) {
      output += char
      escaped = false
      continue
    }

    if (char === '\\') {
      output += char
      escaped = true
      continue
    }

    if (char === '"') {
      const next = nextNonWhitespace(index + 1)
      const isLegitCloser = next === '' || next === ',' || next === '}' || next === ']' || next === ':'
      if (isLegitCloser) {
        output += char
        inString = false
        continue
      }

      output += '\\"'
      continue
    }

    output += char
  }

  return output
}

function removeTrailingCommas(text: string): string {
  let output = ''
  let inString = false
  let escaped = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (inString) {
      output += char
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
      output += char
      continue
    }

    if (char === ',') {
      let lookahead = index + 1
      while (lookahead < text.length && /\s/.test(text[lookahead])) {
        lookahead += 1
      }
      const next = text[lookahead]
      if (next === '}' || next === ']') {
        continue
      }
    }

    output += char
  }

  return output
}

function normalizeJsonCandidate(raw: string): string {
  return removeTrailingCommas(
    escapeSuspiciousQuotesInsideStrings(
      escapeControlCharsInsideStrings(extractJsonBlock(raw))
    )
  )
}

export function parseJsonObjectResponse(raw: string): ParsedJsonObjectResponse {
  const extracted = extractJsonBlock(raw)

  try {
    return {
      value: JSON.parse(extracted),
      extracted,
      repaired: false
    }
  } catch {
    const repairedText = normalizeJsonCandidate(raw)
    return {
      value: JSON.parse(repairedText),
      extracted: repairedText,
      repaired: repairedText !== extracted
    }
  }
}
