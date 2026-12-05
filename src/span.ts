export type Span = readonly [from: number, to: number]

export function shiftSpan(span: Span, start: number, end: number, length: number): Span | undefined {
  const [from, to] = span
  const delta = length - (end - start)

  if (start === end && (start === from || start === to)) return [from, to + length]
  if (end <= from) return [from + delta, to + delta]
  if (start >= to) return span
  if (start >= from && end <= to) return [from, to + delta]
  return undefined
}

export function shiftSpans(spans: readonly Span[], start: number, end: number, length: number): Span[] | undefined {
  const result: Span[] = []
  for (const span of spans) {
    const shifted = shiftSpan(span, start, end, length)
    if (!shifted) return undefined
    result.push(shifted)
  }
  return result
}

/*
 * SPAN — сдвиг отслеживаемого диапазона [from, to] (смещения в документе) при правке [start, end) → length символов.
 *  Вставка на краю диапазона расширяет его (как AlwaysGrowsWhenTypingAtEdges в редакторе).
 *  Правка до диапазона сдвигает, после — не трогает, внутри — меняет длину.
 *  Правка через границу → undefined: связь больше не достоверна.
 */
