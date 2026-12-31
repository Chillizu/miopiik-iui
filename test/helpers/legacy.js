// Regression coverage for archived replies. Never included in the npm package.
import { build } from '../../tools/build.mjs'
export const legacyBundle = build({ scriptLab: false })
