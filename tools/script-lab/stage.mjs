#!/usr/bin/env node
// Produce a private, disposable variant. Never write to an installed profile here.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from '../build.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))

export function stage(target) {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  mkdirSync(target)
  writeFileSync(join(target, 'package.json'), JSON.stringify({ ...pkg, private: true }, null, 2))
  for (const name of pkg.files) {
    if (name === 'client.js') continue
    const path = name === 'locale/*.json' ? 'locale' : name
    cpSync(join(root, path), join(target, path), { recursive: true })
  }
  writeFileSync(join(target, 'client.js'), build())
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) throw new Error('Usage: node tools/script-lab/stage.mjs NEW_DIRECTORY')
  stage(resolve(process.argv[2]))
}
