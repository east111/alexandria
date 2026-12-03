// npm ci && npm run build regenerates the offline browser module from Google's release.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = await mkdtemp(join(tmpdir(), 'workout-assist-'))
const files = {
  'model.json':
    '957721af760b24a1abc93ce5d42caf0cb7795723ab873d3791f5f42f5cb8c7ca',
  'group1-shard1of3.bin':
    '58dd47fd600a4849c342ce14e2ec32102744ca3d5f7fd9e6888d284f7f922cba',
  'group1-shard2of3.bin':
    '08da980bc00886854f29b49b9c14528cd41626c0498c67b450de394713f1d0bc',
  'group1-shard3of3.bin':
    'c1c6b712e33456aa95aa556b6425528d04fe8730ce9b92de38ec58e947fede34',
}
try {
  const url =
    'https://www.kaggle.com/api/v1/models/google/movenet/tfJs/singlepose-thunder/4/download'
  execFileSync('curl', [
    '--fail',
    '--location',
    '--silent',
    '--show-error',
    url,
    '-o',
    join(dir, 'model.tgz'),
  ])
  execFileSync('tar', [
    '-xzf',
    join(dir, 'model.tgz'),
    '-C',
    dir,
    ...Object.keys(files),
  ])
  for (const [file, expected] of Object.entries(files)) {
    const bytes = await readFile(join(dir, file))
    if (createHash('sha256').update(bytes).digest('hex') !== expected)
      throw Error('Unexpected ' + file)
  }
  const model = JSON.parse(await readFile(join(dir, 'model.json'), 'utf8'))
  const weights = Buffer.concat(
    await Promise.all(
      model.weightsManifest[0].paths.map((p) => readFile(join(dir, p))),
    ),
  )
  await writeFile(join(dir, 'weights.bin'), weights)
  await build({
    entryPoints: ['inference.js'],
    outfile: '../ui/vendor/movenet.js',
    alias: {
      'pose-graph': join(dir, 'model.json'),
      'pose-weights': join(dir, 'weights.bin'),
    },
    loader: { '.bin': 'binary' },
    bundle: true,
    format: 'esm',
    minify: true,
    legalComments: 'eof',
    target: 'es2020',
  })
} finally {
  await rm(dir, { recursive: true, force: true })
}
