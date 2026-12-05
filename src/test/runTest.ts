import * as path from 'path'
import { runTests } from '@vscode/test-electron'

async function main(): Promise<void> {
  const root = path.resolve(__dirname, '../..')
  const extensionTestsPath = path.resolve(__dirname, './suite/index')
  const cachePath = process.env.VSCODE_TEST_CACHE ?? path.join(root, '.vscode-test')
  const runs: [label: string, devPath: string, expectFix: string][] = [
    ['baseline (без расширения)', path.join(root, 'test-stub'), '0'],
    ['fix (с расширением)', root, '1']
  ]

  for (const [label, extensionDevelopmentPath, expectFix] of runs) {
    console.log(`\n=== ${label} ===`)
    await runTests({
      cachePath,
      extensionDevelopmentPath,
      extensionTestsPath,
      launchArgs: ['--disable-extensions', '--disable-workspace-trust'],
      extensionTestsEnv: { EXPECT_FIX: expectFix }
    })
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
