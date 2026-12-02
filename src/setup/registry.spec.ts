import { describe, expect, it } from 'vitest'
import { CORE_STEP_IDS, FLOWS, STEPS } from './registry'

describe('setup flows', () => {
  it('merges quick and advanced into a unified flow with optional feature steps', () => {
    expect(FLOWS.quick).toEqual(FLOWS.advanced)
    expect(FLOWS.quick).toEqual(['welcome', 'database', 'admin', 'urls', 'storage', 'libraries', 'providers', 'transcoding', 'features', 'finish'])
    expect(CORE_STEP_IDS).toEqual(['database', 'admin', 'urls'])
    expect(STEPS.storage.optional).toBe(true)
    expect(STEPS.libraries.optional).toBe(true)
    expect(STEPS.providers.optional).toBe(true)
    expect(STEPS.transcoding.optional).toBe(true)
    expect(STEPS.features.optional).toBe(true)
    expect(STEPS.database.optional).toBeUndefined()
  })
})
