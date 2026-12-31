import { registerMigration } from './migration.mjs'
import { registerPanelContext } from './pre-step.mjs'
import { applyScriptLab } from './prompt.mjs'
import { IUI_PRINCIPLES, IUI_ENCOURAGEMENT_TEXT, IUI_VISUAL_GUIDANCE, readSetting } from './presentation.js'
export { Config } from './presentation.js'

export function apply(ctx, config) {
  registerPanelContext(ctx)
  registerMigration(ctx)
  applyScriptLab(ctx, {
    principles: () => [
      IUI_ENCOURAGEMENT_TEXT[readSetting(config?.encouragement)],
      IUI_PRINCIPLES,
      readSetting(config?.enhancedVisuals) && IUI_VISUAL_GUIDANCE,
    ].filter(Boolean).join('\n'),
  })
}
