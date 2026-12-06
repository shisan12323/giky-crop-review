import { callMcpTool } from '@openpen/module-api/testing'
import { expect, it } from 'vitest'
import { cropReview } from './review'

const input = {
  source: { width: 1920, height: 1080 },
  variants: [
    { id: 'landscape', width: 1920, height: 1080 },
    { id: 'square', width: 1080, height: 1080 },
    { id: 'vertical', width: 1080, height: 1920 },
  ],
  regions: [
    { id: 'subject', x: 840, y: 340, width: 220, height: 420 },
    { id: 'caption', x: 420, y: 900, width: 120, height: 100 },
    { id: 'logo', x: 390, y: 40, width: 100, height: 45 },
    { id: 'bleed', x: 0, y: 0, width: 100, height: 100 },
  ],
}

it('returns structured content with unrounded crop decisions and three variants', async () => {
  const result = await callMcpTool(cropReview, input)
  expect(result.isError).toBeUndefined()
  expect(result.structuredContent?.marginPercent).toBe(5)
  const variants = result.structuredContent?.variants as Array<Record<string, unknown>>
  expect(variants[0].crop).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
  expect(variants[1].crop).toEqual({ x: 420, y: 0, width: 1080, height: 1080 })
  expect(variants[2].crop).toEqual({ x: 656.25, y: 0, width: 607.5, height: 1080 })
  expect(variants[1].regions).toEqual([
    { id: 'subject', status: 'inside_safe_area', visiblePercent: 100 },
    { id: 'caption', status: 'inside_crop_outside_safe_area', visiblePercent: 100 },
    { id: 'logo', status: 'clipped', visiblePercent: 70 },
    { id: 'bleed', status: 'outside_crop', visiblePercent: 0 },
  ])
})

it('classifies a region touching the crop from outside as fully outside', async () => {
  const result = await callMcpTool(cropReview, { ...input, variants: [input.variants[1]],
    regions: [{ id: 'touching', x: 320, y: 25, width: 100, height: 20 }] })
  expect(result.structuredContent?.variants).toMatchObject([
    { regions: [{ id: 'touching', status: 'outside_crop', visiblePercent: 0 }] },
  ])
})

it('uses the whole crop with zero margin', async () => {
  const result = await callMcpTool(cropReview, { ...input, marginPercent: 0 })
  expect(result.structuredContent?.variants).toMatchObject([
    {}, { regions: [{ status: 'inside_safe_area' }, { status: 'inside_safe_area' }, {}, {}] }, {},
  ])
})

it('rejects a source coordinate outside its frame', async () => {
  const result = await callMcpTool(cropReview, {
    ...input, regions: [{ id: 'outside', x: 1900, y: 0, width: 21, height: 10 }],
  })
  expect(result.errorKind).toBe('invalid_params')
  expect(result.content[0]).toMatchObject({ text: expect.stringContaining('Next step:') })
})

it('rejects duplicate IDs', async () => {
  const result = await callMcpTool(cropReview, { ...input, variants: [input.variants[0], input.variants[0]] })
  expect(result.errorKind).toBe('invalid_params')
})

it('passes invalid-type or excessive lists back as SDK schema errors', async () => {
  const invalidType = await callMcpTool(cropReview, { ...input, source: { ...input.source, width: '1920' } })
  expect(invalidType.errorKind).toBe('invalid_params')
  const tooMany = await callMcpTool(cropReview, { ...input, regions: Array(41).fill(input.regions[0]) })
  expect(tooMany.errorKind).toBe('invalid_params')
})
