'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
execFileSync(process.execPath, [path.join(root, 'docs', 'v4', 'build.cjs')], {
  cwd: path.join(root, 'docs', 'v4'),
  stdio: 'inherit'
})

const out = path.join(root, 'dist')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
fs.copyFileSync(path.join(root, 'docs', '格外快时尚客服-v4.html'), path.join(out, 'index.html'))
console.log('Vercel build complete: dist/index.html')
