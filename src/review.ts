import { InvalidParamsError, defineMcpTool, z } from '@openpen/module-api'

const pixelSize = z.number().int().min(1).max(24_000)
const axisOffset = z.number().int().min(0).max(23_999)
const identifier = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/)
const size = z.object({ width: pixelSize, height: pixelSize })
const output = size.extend({ id: identifier })
const region = size.extend({ id: identifier, x: axisOffset, y: axisOffset })
const inputSchema = z.object({
  source: size.describe('Dimensions of the media preview itself, before any crop.'),
  regions: z.array(region).min(1).max(40).describe('Marked rectangular regions in source pixels, relative to the preview top-left.'),
  variants: z.array(output).min(1).max(12).describe('Output sizes and short IDs, such as square or vertical.'),
  marginPercent: z.number().min(0).max(25).default(5)
    .describe('Safety margin per edge as a percentage of the cropped frame, default 5.'),
})

type Box = { x: number; y: number; width: number; height: number }
type Size = { width: number; height: number }
const edgeTolerance = 1e-8

function centerCrop(source: Size, variant: Size): Box {
  const scale = Math.max(variant.width / source.width, variant.height / source.height)
  const width = Math.min(source.width, variant.width / scale)
  const height = Math.min(source.height, variant.height / scale)
  return { x: (source.width - width) / 2, y: (source.height - height) / 2, width, height }
}

function withMargin(crop: Box, fraction: number): Box {
  const xInset = crop.width * fraction
  const yInset = crop.height * fraction
  return {
    x: crop.x + xInset,
    y: crop.y + yInset,
    width: crop.width - 2 * xInset,
    height: crop.height - 2 * yInset,
  }
}

function contains(outer: Box, inner: Box): boolean {
  return inner.x >= outer.x - edgeTolerance &&
    inner.y >= outer.y - edgeTolerance &&
    inner.x + inner.width <= outer.x + outer.width + edgeTolerance &&
    inner.y + inner.height <= outer.y + outer.height + edgeTolerance
}

function intersectionArea(first: Box, second: Box): number {
  const width = Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x)
  const height = Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y)
  return width > edgeTolerance && height > edgeTolerance ? width * height : 0
}

function describeBox(box: Box): Box {
  return {
    x: Number(box.x.toFixed(3)),
    y: Number(box.y.toFixed(3)),
    width: Number(box.width.toFixed(3)),
    height: Number(box.height.toFixed(3)),
  }
}

function distinctIds(entries: { id: string }[], label: string): void {
  if (new Set(entries.map(entry => entry.id)).size !== entries.length) {
    throw new InvalidParamsError(`Duplicate ${label} IDs.`, `Give each ${label} a distinct ID and resend the full list.`)
  }
}

export const cropReview = defineMcpTool({
  name: 'review_center_crops',
  title: 'Review centered crop safety',
  description: 'Checks supplied preview rectangles against centered cover crops for output variants. ' +
    'Use when marked text, products or faces should remain visible across aspect ratios. ' +
    'Provide preview dimensions and rectangles relative to the preview, not the entire display. ' +
    'Returns the crop and inset boxes in source pixels, each region’s classification and visible percentage. ' +
    'Does not capture the display, draw, send data over the network or generate media.',
  inputSchema,
  annotations: { readOnly: true, destructive: false, idempotent: true, openWorld: false },
  handler({ source, regions, variants, marginPercent }) {
    distinctIds(regions, 'region')
    distinctIds(variants, 'variant')
    const frame = { x: 0, y: 0, ...source }
    const outside = regions.find(item => !contains(frame, item))
    if (outside) {
      throw new InvalidParamsError(
        `Region ${outside.id} extends beyond the supplied preview.`,
        'Send coordinates relative to the preview and adjust the region to fit within its dimensions.',
      )
    }

    return {
      mode: 'centered_cover',
      marginPercent,
      variants: variants.map(variant => {
        const crop = centerCrop(source, variant)
        const safe = withMargin(crop, marginPercent / 100)
        return {
          id: variant.id,
          crop: describeBox(crop),
          safeArea: describeBox(safe),
          regions: regions.map(item => {
            const visible = intersectionArea(crop, item)
            let status = 'outside_crop'
            if (contains(safe, item)) status = 'inside_safe_area'
            else if (contains(crop, item)) status = 'inside_crop_outside_safe_area'
            else if (visible > 0) status = 'clipped'
            return {
              id: item.id,
              status,
              visiblePercent: Number((100 * visible / (item.width * item.height)).toFixed(3)),
            }
          }),
        }
      }),
    }
  },
})
