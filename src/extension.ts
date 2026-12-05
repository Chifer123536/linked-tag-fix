import * as vscode from 'vscode'
import { Span, shiftSpans } from './span'

type Session = {
  readonly uri: string
  readonly version: number
  readonly spans: readonly Span[]
}

type EditorRange = {
  startLineNumber: number
  startColumn: number
  endLineNumber: number
  endColumn: number
}

const LINKED_EDITING_COMMAND = '_executeLinkedEditingProvider'
const WORD_PATTERN = /[^\s<>/"'={}]*/
const TAG_NAME = /^[^\s<>/"'={}]*$/
const TAG_NAME_BEFORE_CURSOR = /<\/?[^\s<>/"'={}]*$/
const AFTER_EMPTY_NAME = /[\s>]/

let session: Session | undefined
let requestSeq = 0

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.languages.registerLinkedEditingRangeProvider('*', { provideLinkedEditingRanges }),
    vscode.workspace.onDidChangeTextDocument(onDocumentChange),
    vscode.workspace.onDidCloseTextDocument(onDocumentClose),
    vscode.window.onDidChangeTextEditorSelection(e => void refresh(e.textEditor)),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (editor) void refresh(editor)
    }),
    { dispose: () => (session = undefined) }
  )

  const editor = vscode.window.activeTextEditor
  if (editor) void refresh(editor)
}

export function deactivate(): void {
  session = undefined
}

function provideLinkedEditingRanges(
  document: vscode.TextDocument,
  position: vscode.Position
): vscode.LinkedEditingRanges | undefined {
  const current = session
  if (!current || current.uri !== document.uri.toString() || current.version !== document.version) return undefined
  if (!containsOffset(current.spans, document.offsetAt(position))) return undefined
  if (!current.spans.every(span => isEmptyTagName(document, span))) return undefined

  const ranges = current.spans.map(([from]) => {
    const at = document.positionAt(from)
    return new vscode.Range(at, at)
  })
  return new vscode.LinkedEditingRanges(ranges, WORD_PATTERN)
}

function onDocumentChange(e: vscode.TextDocumentChangeEvent): void {
  const current = session
  if (!current || e.contentChanges.length === 0 || current.uri !== e.document.uri.toString()) return

  if (e.document.version !== current.version + 1) {
    session = undefined
    return
  }

  let spans: Span[] | undefined = [...current.spans]
  for (const change of e.contentChanges) {
    spans = shiftSpans(spans, change.rangeOffset, change.rangeOffset + change.rangeLength, change.text.length)
    if (!spans) {
      session = undefined
      return
    }
  }

  const document = e.document
  if (!spans.every(span => TAG_NAME.test(document.getText(toRange(document, span))))) {
    session = undefined
    return
  }

  session = { uri: current.uri, version: document.version, spans }
}

function onDocumentClose(document: vscode.TextDocument): void {
  if (session?.uri === document.uri.toString()) session = undefined
}

async function refresh(editor: vscode.TextEditor): Promise<void> {
  const document = editor.document
  if (document.isClosed || editor.selections.length !== 1) return

  const position = editor.selection.active
  const uri = document.uri.toString()
  const current = session
  if (current?.uri === uri && current.version === document.version && containsOffset(current.spans, document.offsetAt(position))) return

  const linePrefix = document.lineAt(position.line).text.slice(0, position.character)
  if (!TAG_NAME_BEFORE_CURSOR.test(linePrefix)) return
  if (!vscode.workspace.getConfiguration('editor', document).get<boolean>('linkedEditing')) return

  const seq = ++requestSeq
  const version = document.version

  let result: { ranges?: unknown } | null | undefined
  try {
    result = await vscode.commands.executeCommand(LINKED_EDITING_COMMAND, document.uri, {
      lineNumber: position.line + 1,
      column: position.character + 1
    })
  } catch {
    return
  }

  if (seq !== requestSeq || document.isClosed || document.version !== version) return

  const spans = toSpans(document, result?.ranges)
  if (spans) session = { uri, version, spans }
}

function toSpans(document: vscode.TextDocument, ranges: unknown): Span[] | undefined {
  if (!Array.isArray(ranges) || ranges.length < 2) return undefined

  const spans: Span[] = []
  for (const range of ranges) {
    if (!isEditorRange(range) || range.startLineNumber !== range.endLineNumber) return undefined
    const from = document.offsetAt(new vscode.Position(range.startLineNumber - 1, range.startColumn - 1))
    const to = document.offsetAt(new vscode.Position(range.endLineNumber - 1, range.endColumn - 1))
    if (to < from) return undefined
    spans.push([from, to])
  }
  return spans
}

function isEditorRange(value: unknown): value is EditorRange {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return (
    Number.isInteger(r.startLineNumber) &&
    Number.isInteger(r.startColumn) &&
    Number.isInteger(r.endLineNumber) &&
    Number.isInteger(r.endColumn)
  )
}

function isEmptyTagName(document: vscode.TextDocument, [from, to]: Span): boolean {
  if (from !== to || from < 1) return false

  const before = document.getText(new vscode.Range(document.positionAt(Math.max(0, from - 2)), document.positionAt(from)))
  if (!before.endsWith('<') && !before.endsWith('</')) return false

  const after = document.getText(new vscode.Range(document.positionAt(from), document.positionAt(from + 1)))
  return AFTER_EMPTY_NAME.test(after)
}

function toRange(document: vscode.TextDocument, [from, to]: Span): vscode.Range {
  return new vscode.Range(document.positionAt(from), document.positionAt(to))
}

function containsOffset(spans: readonly Span[], offset: number): boolean {
  return spans.some(([from, to]) => from <= offset && offset <= to)
}

/*
 * LINKED TAG FIX — КАК РАБОТАЕТ
 *  Встроенные провайдеры linked editing (HTML, TS/JSX) возвращают null, когда имя тега стёрто целиком,
 *  и VS Code разрывает связь пары. Расширение держит её само.
 *  Сессия: курсор в имени тега → _executeLinkedEditingProvider → пара диапазонов как смещения.
 *  Каждая правка документа сдвигает диапазоны (span.ts); пропуск версии или правка через границу → сброс.
 *  Провайдер ('*', приоритет ниже языковых) отвечает только когда оба имени пустые и стоят после '<' / '</'.
 *  Дальше синхронизацию набираемого имени делает сам редактор.
 */
