import * as vscode from 'vscode'

type Scenario = {
  name: string
  language: string
  content: string
  before?: { cursor: [line: number, character: number]; text: string }
  cursor: [line: number, character: number]
  selectFrom?: number
  erase: number
  type: string
  expected: string
  nativeWorks: boolean
}

const TSX_PREFIX = 'export const A = () => '

const scenarios: Scenario[] = [
  {
    name: 'HTML, без атрибутов',
    language: 'html',
    content: '<div>\n  <p>x</p>\n</div>\n',
    cursor: [0, 4],
    erase: 3,
    type: 'section',
    expected: '<section>\n  <p>x</p>\n</section>\n',
    nativeWorks: true
  },
  {
    name: 'HTML, с атрибутом',
    language: 'html',
    content: '<div class="a">text</div>\n',
    cursor: [0, 4],
    erase: 3,
    type: 'span',
    expected: '<span class="a">text</span>\n',
    nativeWorks: false
  },
  {
    name: 'HTML, с атрибутом, правка закрывающего',
    language: 'html',
    content: '<div class="a">\n  text\n</div>\n',
    cursor: [2, 5],
    erase: 3,
    type: 'nav',
    expected: '<nav class="a">\n  text\n</nav>\n',
    nativeWorks: false
  },
  {
    name: 'HTML, с атрибутом, выделение имени + Backspace',
    language: 'html',
    content: '<div class="a">text</div>\n',
    cursor: [0, 4],
    selectFrom: 1,
    erase: 1,
    type: 'p',
    expected: '<p class="a">text</p>\n',
    nativeWorks: false
  },
  {
    name: 'HTML, дописала атрибут, потом переименовала',
    language: 'html',
    content: '<div>text</div>\n',
    before: { cursor: [0, 4], text: ' hidden' },
    cursor: [0, 4],
    erase: 3,
    type: 'p',
    expected: '<p hidden>text</p>\n',
    nativeWorks: false
  },
  {
    name: 'HTML, вложенные одноимённые с атрибутом',
    language: 'html',
    content: '<div id="o"><div>x</div></div>\n',
    cursor: [0, 4],
    erase: 3,
    type: 'main',
    expected: '<main id="o"><div>x</div></main>\n',
    nativeWorks: false
  },
  {
    name: 'TSX, с атрибутом',
    language: 'typescriptreact',
    content: `${TSX_PREFIX}<div className="a"><b /></div>\n`,
    cursor: [0, 27],
    erase: 3,
    type: 'section',
    expected: `${TSX_PREFIX}<section className="a"><b /></section>\n`,
    nativeWorks: false
  },
  {
    name: 'TSX, с атрибутом, правка закрывающего',
    language: 'typescriptreact',
    content: `${TSX_PREFIX}<div className="a"><b /></div>\n`,
    cursor: [0, 52],
    erase: 3,
    type: 'nav',
    expected: `${TSX_PREFIX}<nav className="a"><b /></nav>\n`,
    nativeWorks: false
  },
  {
    name: 'TSX, без атрибутов (фрагмент)',
    language: 'typescriptreact',
    content: `${TSX_PREFIX}<div><b /></div>\n`,
    cursor: [0, 27],
    erase: 3,
    type: 'main',
    expected: `${TSX_PREFIX}<main><b /></main>\n`,
    nativeWorks: true
  }
]

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

async function linkedRanges(document: vscode.TextDocument, position: vscode.Position): Promise<unknown[] | undefined> {
  const result = await vscode.commands.executeCommand<{ ranges?: unknown[] } | null>(
    '_executeLinkedEditingProvider',
    document.uri,
    { lineNumber: position.line + 1, column: position.character + 1 }
  )
  return result?.ranges
}

async function typeText(text: string): Promise<void> {
  for (const ch of text) {
    await vscode.commands.executeCommand('type', { text: ch })
    await sleep(80)
  }
}

async function runScenario(s: Scenario): Promise<string> {
  const document = await vscode.workspace.openTextDocument({ language: s.language, content: s.content })
  const editor = await vscode.window.showTextDocument(document)
  const cursor = new vscode.Position(...s.cursor)
  editor.selection = new vscode.Selection(cursor, cursor)

  const deadline = Date.now() + 60_000
  while (!(await linkedRanges(document, cursor))?.length) {
    if (Date.now() > deadline) throw new Error(`${s.name}: провайдер linked editing не ответил`)
    await sleep(250)
  }

  if (s.before) {
    const at = new vscode.Position(...s.before.cursor)
    editor.selection = new vscode.Selection(at, at)
    await sleep(400)
    await typeText(s.before.text)
    await sleep(400)
  }

  const origin = new vscode.Position(0, 0)
  editor.selection = new vscode.Selection(origin, origin)
  await sleep(300)
  const anchor = new vscode.Position(cursor.line, s.selectFrom ?? cursor.character)
  editor.selection = new vscode.Selection(anchor, cursor)
  await sleep(500)

  for (let i = 0; i < s.erase; i++) {
    await vscode.commands.executeCommand('deleteLeft')
    await sleep(80)
  }
  await sleep(700)

  await typeText(s.type)
  await sleep(500)

  const text = document.getText()
  await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor')
  return text
}

export async function run(): Promise<void> {
  const expectFix = process.env.EXPECT_FIX === '1'
  await vscode.workspace.getConfiguration('editor').update('linkedEditing', true, vscode.ConfigurationTarget.Global)
  await sleep(500)

  const failures: string[] = []
  for (const s of scenarios) {
    const text = await runScenario(s)
    const ok = text === s.expected
    const shouldPass = expectFix || s.nativeWorks
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${s.name}\n     ${JSON.stringify(text)}`)
    if (ok !== shouldPass) failures.push(`${s.name}: ожидалось ${shouldPass ? 'OK' : 'FAIL'}`)
  }

  if (failures.length) throw new Error(failures.join('\n'))
}
