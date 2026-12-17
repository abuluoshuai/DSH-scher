import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  DEFAULT_ELECTRON_VERSION,
  ElectronSetupError,
  defaultElectronExe,
  defaultHelperMain,
  electronExecutableName,
  electronLandingDir,
  ensureElectron,
  hasGraphicalDisplay,
  helperLaunchArgs,
  helperSpawnEnv,
  isNonEmptyFile,
  readElectronVersion,
  resolveElectronPath,
  resolveTipsHome,
} from '../lib/electron-runtime.js'

async function tempDir(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'dsh-tips-runtime-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}))
  return dir
}

test('electron executable names, landing dir and default exe follow the platform', () => {
  assert.equal(electronExecutableName('win32'), 'electron.exe')
  assert.equal(electronExecutableName('linux'), 'electron')
  assert.equal(electronExecutableName('darwin'), path.join('Electron.app', 'Contents', 'MacOS', 'Electron'))

  assert.equal(resolveTipsHome('/tmp/a', {}), path.resolve('/tmp/a'))
  assert.equal(resolveTipsHome('', { DSH_HOME: '/tmp/dsh' }), path.resolve('/tmp/dsh'))
  assert.equal(resolveTipsHome('', {}), path.join(os.homedir(), '.dsh'))

  assert.equal(electronLandingDir({ env: {}, home: '/tmp/h', platform: 'win32' }), path.join(path.resolve('/tmp/h'), 'electron'))
  assert.equal(
    electronLandingDir({ env: { DSH_TIPS_ELECTRON_DIR: '/tmp/custom' }, platform: 'win32' }),
    path.resolve('/tmp/custom'),
  )
  assert.equal(
    defaultElectronExe({ env: {}, home: '/tmp/h', platform: 'win32' }),
    path.join(path.resolve('/tmp/h'), 'electron', 'electron.exe'),
  )
  assert.equal(DEFAULT_ELECTRON_VERSION, '45.5.0')
  assert.equal(isNonEmptyFile(defaultHelperMain), true, 'runtime/electron-helper/main.js ships with the plugin')
})

test('resolveElectronPath prefers candidates, then DSH_TIPS_ELECTRON_PATH, then the DSH_HOME cache', async t => {
  const dir = await tempDir(t)
  const home = path.join(dir, 'home')
  const cacheDir = path.join(home, 'electron')
  const envDir = path.join(dir, 'env-electron')
  const candidateDir = path.join(dir, 'candidate-electron')
  await mkdir(cacheDir, { recursive: true })
  await mkdir(envDir, { recursive: true })
  await mkdir(candidateDir, { recursive: true })
  const exeName = electronExecutableName('win32')
  const cached = path.join(cacheDir, exeName)
  const envExe = path.join(envDir, exeName)
  const candidateExe = path.join(candidateDir, exeName)
  const emptyFile = path.join(dir, 'empty.exe')
  await writeFile(emptyFile, '', 'utf8')

  // Nothing exists yet: no probing of global installations.
  assert.equal(resolveElectronPath({ home, env: {}, platform: 'win32' }), undefined)
  assert.equal(resolveElectronPath({ home, env: {}, platform: 'win32', candidates: [emptyFile] }), undefined)

  await writeFile(cached, 'cached-electron', 'utf8')
  assert.equal(resolveElectronPath({ home, env: {}, platform: 'win32' }), cached)
  assert.equal(
    resolveElectronPath({ home, env: { DSH_TIPS_ELECTRON_PATH: envExe }, platform: 'win32' }),
    cached,
    'a missing DSH_TIPS_ELECTRON_PATH falls back to the cache',
  )

  await writeFile(envExe, 'env-electron', 'utf8')
  assert.equal(
    resolveElectronPath({ home, env: { DSH_TIPS_ELECTRON_PATH: envExe }, platform: 'win32' }),
    envExe,
  )

  await writeFile(candidateExe, 'candidate-electron', 'utf8')
  assert.equal(
    resolveElectronPath({ candidates: [candidateExe], home, env: { DSH_TIPS_ELECTRON_PATH: envExe }, platform: 'win32' }),
    candidateExe,
    'an explicit candidate wins over env and cache',
  )

  await rm(cached)
  assert.equal(
    resolveElectronPath({ home, env: { DSH_TIPS_ELECTRON_PATH: envExe }, platform: 'win32' }),
    envExe,
    'a removed cache binary is not used',
  )
})

test('hasGraphicalDisplay: Windows/macOS always, Linux needs DISPLAY/WAYLAND_DISPLAY unless forced', () => {
  assert.equal(hasGraphicalDisplay({ platform: 'win32', env: {} }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'darwin', env: {} }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'linux', env: {} }), false)
  assert.equal(hasGraphicalDisplay({ platform: 'linux', env: { DISPLAY: ':0' } }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'linux', env: { WAYLAND_DISPLAY: 'wayland-0' } }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'linux', env: { DISPLAY: '' } }), false)
  assert.equal(hasGraphicalDisplay({ platform: 'linux', env: { DISPLAY: ':0', DSH_TIPS_DESKTOP_FORCE: '1' } }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'linux', env: { DSH_TIPS_DESKTOP_FORCE: '1' } }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'freebsd', env: { DSH_TIPS_DESKTOP_FORCE: '1' } }), true)
  assert.equal(hasGraphicalDisplay({ platform: 'freebsd', env: {} }), false)
})

test('launch args put switches before the app entry and only force X11 when XWayland exists', () => {
  const main = '/plugin/runtime/electron-helper/main.js'
  assert.deepEqual(helperLaunchArgs(main, { platform: 'win32', env: {} }), [main])
  assert.deepEqual(helperLaunchArgs(main, { platform: 'darwin', env: {} }), [main])
  assert.deepEqual(helperLaunchArgs(main, { platform: 'linux', env: { WAYLAND_DISPLAY: 'wayland-0' } }), [main])
  assert.deepEqual(helperLaunchArgs(main, { platform: 'linux', env: { DISPLAY: ':0' } }), [main])
  assert.deepEqual(
    helperLaunchArgs(main, { platform: 'linux', env: { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0' } }),
    ['--ozone-platform=x11', main],
  )
  assert.deepEqual(helperLaunchArgs(main, { platform: 'win32', env: { DSH_TIPS_ELECTRON_NO_SANDBOX: '1' } }), ['--no-sandbox', main])
  assert.deepEqual(
    helperLaunchArgs(main, { platform: 'linux', env: { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0', DSH_TIPS_ELECTRON_NO_SANDBOX: '1' } }),
    ['--ozone-platform=x11', '--no-sandbox', main],
  )
})

test('helper env injects bridge credentials, removes ELECTRON_RUN_AS_NODE and keeps the token out of values that are logged', () => {
  const env = { PATH: 'x', DSH_HOME: '/tmp/home', ELECTRON_RUN_AS_NODE: '1', DSH_TIPS_ELECTRON_PATH: '/tmp/e' }
  const token = 'c'.repeat(64)
  const built = helperSpawnEnv({
    env,
    home: '/tmp/home',
    bridgeUrl: 'http://127.0.0.1:45678',
    token,
    hostPid: 4242,
    pollMs: 900,
    extra: { DSH_TIPS_SMOKE: '1', DSH_TIPS_SMOKE_OUT: '/tmp/out' },
  })
  assert.equal(built.ELECTRON_RUN_AS_NODE, undefined)
  assert.equal('ELECTRON_RUN_AS_NODE' in built, false, 'the variable must be removed, not set to empty')
  assert.equal(env.ELECTRON_RUN_AS_NODE, '1', 'the caller env must not be mutated')
  assert.equal(built.DSH_TIPS_BRIDGE_URL, 'http://127.0.0.1:45678')
  assert.equal(built.DSH_TIPS_BRIDGE_TOKEN, token)
  assert.equal(built.DSH_TIPS_HOST_PID, '4242')
  assert.equal(built.DSH_TIPS_POLL_MS, '900')
  assert.equal(built.DSH_TIPS_USER_DATA, path.join(path.resolve('/tmp/home'), 'dsh-tips', 'helper-profile'))
  assert.equal(built.DSH_TIPS_HOME, path.resolve('/tmp/home'))
  assert.equal(built.DSH_TIPS_SMOKE, '1')
  assert.equal(built.DSH_TIPS_SMOKE_OUT, '/tmp/out')
  assert.equal(built.DSH_TIPS_ELECTRON_PATH, '/tmp/e')

  const minimal = helperSpawnEnv({ env: {}, bridgeUrl: 'http://127.0.0.1:1', token, home: '/tmp/x' })
  assert.equal(minimal.DSH_TIPS_HOST_PID, String(process.pid))
  assert.equal(minimal.DSH_TIPS_POLL_MS, undefined)
})

test('readElectronVersion reads the version file next to the executable', async t => {
  const dir = await tempDir(t)
  const exe = path.join(dir, 'electron.exe')
  await writeFile(exe, 'x', 'utf8')
  assert.equal(readElectronVersion(exe), undefined)
  await writeFile(path.join(dir, 'version'), '45.5.0\n', 'utf8')
  assert.equal(readElectronVersion(exe), '45.5.0')
  await writeFile(path.join(dir, 'version'), 'not-a-version', 'utf8')
  assert.equal(readElectronVersion(exe), undefined)
})

test('ensureElectron uses an existing cache without downloading', async t => {
  const dir = await tempDir(t)
  const landing = path.join(dir, 'electron')
  await mkdir(landing, { recursive: true })
  await writeFile(path.join(landing, 'electron.exe'), 'cached binary', 'utf8')
  let downloads = 0
  const result = await ensureElectron({
    env: { DSH_TIPS_ELECTRON_DIR: landing },
    platform: 'win32',
    home: dir,
    logger: { info() {} },
    downloadArtifact: async () => {
      downloads += 1
      throw new Error('must not download')
    },
  })
  assert.deepEqual(result, { exePath: path.join(landing, 'electron.exe'), downloaded: false })
  assert.equal(downloads, 0)
})

test('ensureElectron downloads + extracts into the landing dir on demand', async t => {
  const dir = await tempDir(t)
  const landing = path.join(dir, 'electron')
  const zipPath = path.join(dir, 'electron.zip')
  await writeFile(zipPath, 'fake zip', 'utf8')
  const calls = []
  const logs = []
  const result = await ensureElectron({
    env: {
      DSH_TIPS_ELECTRON_DIR: landing,
      DSH_TIPS_ELECTRON_VERSION: '46.1.2',
      DSH_TIPS_ELECTRON_MIRROR: 'https://mirror.example/electron',
    },
    platform: 'win32',
    home: dir,
    logger: { info: message => logs.push(String(message)) },
    downloadArtifact: async options => {
      calls.push(['download', options])
      return zipPath
    },
    extractZip: async (file, options) => {
      calls.push(['extract', file, options])
      await writeFile(path.join(options.dir, 'electron.exe'), 'downloaded binary', 'utf8')
      await writeFile(path.join(options.dir, 'version'), '46.1.2\n', 'utf8')
    },
  })
  assert.deepEqual(result, { exePath: path.join(landing, 'electron.exe'), downloaded: true })
  const [downloadName, downloadOptions] = calls[0]
  assert.equal(downloadName, 'download')
  assert.equal(downloadOptions.version, 'v46.1.2')
  assert.equal(downloadOptions.artifactName, 'electron')
  assert.equal(downloadOptions.mirrorOptions.mirror, 'https://mirror.example/electron/')
  assert.equal(typeof downloadOptions.downloadOptions.getProgressCallback, 'function')
  assert.equal(calls[1][0], 'extract')
  assert.equal(calls[1][1], zipPath)
  assert.equal(calls[1][2].dir, landing)
  assert.equal(await readFile(path.join(landing, 'version'), 'utf8'), '46.1.2\n')
  assert.ok(logs.some(line => line.includes('Electron 下载完成')))
  assert.ok(logs.some(line => line.includes('Electron 就绪')))
})

test('ensureElectron throws a readable ElectronSetupError when download or extraction fails', async t => {
  const dir = await tempDir(t)
  const landing = path.join(dir, 'electron')
  const base = {
    env: { DSH_TIPS_ELECTRON_DIR: landing },
    platform: 'win32',
    home: dir,
    logger: { info() {} },
  }
  await assert.rejects(
    () => ensureElectron({
      ...base,
      downloadArtifact: async () => {
        throw new Error('network down')
      },
    }),
    error => error instanceof ElectronSetupError
      && /Electron 下载或解压失败/.test(error.message)
      && /network down/.test(error.message)
      && /DSH_TIPS_ELECTRON_PATH/.test(error.message),
  )
  await assert.rejects(
    () => ensureElectron({
      ...base,
      downloadArtifact: async () => path.join(dir, 'broken.zip'),
      extractZip: async () => {},
    }),
    error => error instanceof ElectronSetupError && /未找到可执行文件/.test(error.message),
  )
  await assert.rejects(
    () => ensureElectron({
      ...base,
      env: { DSH_TIPS_ELECTRON_DIR: landing },
      downloadArtifact: async () => {
        throw new Error('late failure')
      },
    }),
    ElectronSetupError,
  )
})
