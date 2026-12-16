// Telegram rich messages (Bot API 10.3+): the `blocks` form of `InputRichMessage`, builders, and the
// limits check. User-controlled text goes into a block only as a plain string `RichText`, which is text
// by construction: no markdown/HTML syntax is ever parsed from it, so nothing needs escaping.

export type RichText = string | RichText[] | { type: 'bold' | 'italic' | 'code'; text: RichText }
export type RichTableCell = { text?: RichText; is_header?: true; align?: 'left' | 'center' | 'right' }
export type RichListItem = { blocks: RichBlock[] }
export type RichBlock =
  | { type: 'paragraph'; text: RichText }
  | { type: 'heading'; text: RichText; size: 1 | 2 | 3 | 4 | 5 | 6 }
  | { type: 'footer'; text: RichText }
  | { type: 'divider' }
  | { type: 'list'; items: RichListItem[] }
  | { type: 'blockquote'; blocks: RichBlock[] }
  | { type: 'table'; cells: RichTableCell[][]; is_bordered?: true; is_striped?: true; is_compact?: true }

export type InputRichMessage = {
  blocks: RichBlock[]
  skip_entity_detection?: boolean
}

// The limits of the Bot API docs ("Rich Message Limits").
export const RICH_MAX_CHARS = 32768
export const RICH_MAX_BLOCKS = 500
export const RICH_MAX_DEPTH = 16
export const RICH_MAX_TABLE_COLUMNS = 20

export const paragraph = (text: RichText): RichBlock => ({ type: 'paragraph', text })
export const heading = (text: RichText, size: 1 | 2 | 3 | 4 | 5 | 6 = 3): RichBlock => ({ type: 'heading', text, size })
export const quote = (blocks: RichBlock[]): RichBlock => ({ type: 'blockquote', blocks })
export const bulletList = (items: RichText[]): RichBlock => ({ type: 'list', items: items.map((t) => ({ blocks: [paragraph(t)] })) })
export const cell = (text: RichText, header = false): RichTableCell => ({ text, ...(header ? { is_header: true as const } : {}) })
export const table = (cells: RichTableCell[][]): RichBlock => ({ type: 'table', cells, is_bordered: true, is_compact: true })

/** One paragraph per non-empty line of a label that may hold line breaks. */
export function paragraphs(text: string): RichBlock[] {
  return text.split('\n').filter((l) => l.trim()).map((l) => paragraph(l))
}

function textLength(t: RichText | undefined): number {
  if (t === undefined) return 0
  if (typeof t === 'string') return [...t].length
  if (Array.isArray(t)) return t.reduce((n, x) => n + textLength(x), 0)
  return textLength(t.text)
}

type Measure = { chars: number; blocks: number; depth: number; columns: number }

function measure(blocks: RichBlock[], depth: number, m: Measure): void {
  m.depth = Math.max(m.depth, depth)
  for (const b of blocks) {
    m.blocks++
    switch (b.type) {
      case 'paragraph':
      case 'heading':
      case 'footer':
        m.chars += textLength(b.text)
        break
      case 'blockquote':
        measure(b.blocks, depth + 1, m)
        break
      case 'list':
        for (const item of b.items) {
          m.blocks++
          measure(item.blocks, depth + 2, m)
        }
        break
      case 'table':
        for (const row of b.cells) {
          m.blocks++
          m.columns = Math.max(m.columns, row.length)
          for (const c of row) m.chars += textLength(c.text)
        }
        break
      case 'divider':
        break
    }
  }
}

/** True when the blocks are within the documented limits; a view that is not goes out as plain text. */
export function fitsRichLimits(blocks: RichBlock[]): boolean {
  const m: Measure = { chars: 0, blocks: 0, depth: 1, columns: 0 }
  measure(blocks, 1, m)
  return blocks.length > 0 && m.chars <= RICH_MAX_CHARS && m.blocks <= RICH_MAX_BLOCKS && m.depth <= RICH_MAX_DEPTH && m.columns <= RICH_MAX_TABLE_COLUMNS
}

/** The characters of the text of a block list (what the 32768 limit counts); for the window budget. */
export function richChars(blocks: RichBlock[]): number {
  const m: Measure = { chars: 0, blocks: 0, depth: 1, columns: 0 }
  measure(blocks, 1, m)
  return m.chars
}
