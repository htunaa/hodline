// How the board looks for a player, apart from what happens on it.
//
// Everything here is drawn and nothing is simulated: the engine reads these
// only inside render(), never in a tick, so a skin cannot change a run, its
// record or its replay. The server replays without a canvas and never sees them.
//
// The one skin so far is Conviction's (src/conviction.ts says who earns it),
// after Conviction's own mock-up: charcoal towers, mint battlements, their ring
// at every tower's foot; then a mint glow, then shot trails, for longer locks.

export interface Cosmetics {
  skin: 'conviction' | null
  /** The mint trim and the mark glow. */
  glow: boolean
  /** A fading line behind every shot in flight. */
  trail: boolean
}

export const NO_COSMETICS: Cosmetics = Object.freeze({ skin: null, glow: false, trail: false })

/** Conviction's own colours (conviction.locker). */
export const CONVICTION = {
  green: '#5ed693',
  greenRgb: [94, 214, 147] as const,
  ink: '#0a0b0d',
  paper: '#eeeff2',
}

/** A colour ramp: stops of [position 0-1, r, g, b], read at `t`. */
function ramp(stops: readonly (readonly [number, number, number, number])[], t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t))
  for (let i = 1; i < stops.length; i++) {
    const [p1, r1, g1, b1] = stops[i]
    if (x <= p1) {
      const [p0, r0, g0, b0] = stops[i - 1]
      const k = (x - p0) / (p1 - p0 || 1)
      return [r0 + (r1 - r0) * k, g0 + (g1 - g0) * k, b0 + (b1 - b0) * k]
    }
  }
  const [, r, g, b] = stops[stops.length - 1]
  return [r, g, b]
}

/** Charcoal stone, neutral grey as in Conviction's own mock-up. */
const CHARCOAL = [
  [0, 12, 12, 13],
  [0.25, 34, 35, 37],
  [0.5, 66, 67, 70],
  [0.75, 112, 114, 118],
  [1, 214, 216, 219],
] as const
/** Conviction mint: deep emerald up to a near-white glow. */
const MINT = [
  [0, 6, 52, 34],
  [0.3, 24, 128, 84],
  [0.6, 78, 208, 144],
  [0.85, 146, 246, 194],
  [1, 236, 255, 246],
] as const

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Towers whose weapon has bronze bands the colour of the battlement trim. */
const BANDED = new Set(['mortar', 'lance'])

export interface SkinnedTower {
  img: HTMLCanvasElement
  /** The mint parts alone, blurred: laid over the tower so they glow (30+ days). */
  glow: HTMLCanvasElement
}

const skinned = new WeakMap<CanvasImageSource, SkinnedTower | null>()

/**
 * A tower sprite in Conviction's skin, after their own mock-up: charcoal stone,
 * mint caps on the battlements, and their mark at the tower's foot. Only the
 * body: the weapon on top keeps its own colours, so every tower still reads as
 * its kind at a glance. Made once per sprite and kept.
 *
 * Colour alone cannot tell the battlement trim from a bronze cannon or a window
 * frame: the art paints all three the same orange. Position can. In each column
 * the highest stone pixel is the top of the battlements; orange there is trim,
 * orange below it is a window frame (back to stone), and anything above it is
 * the weapon, left as it is.
 */
export function convictionTower(im: HTMLImageElement, kind: string): SkinnedTower | null {
  if (skinned.has(im)) return skinned.get(im) ?? null
  const w = im.naturalWidth || im.width
  const h = im.naturalHeight || im.height
  const out = w && h ? build(im, w, h, kind) : null
  skinned.set(im, out)
  return out
}

function build(im: HTMLImageElement, w: number, h: number, kind: string): SkinnedTower | null {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(im, 0, 0, w, h)
  let data: ImageData
  try {
    data = g.getImageData(0, 0, w, h)
  } catch {
    return null // a sprite the browser will not let us read keeps its own look
  }
  const px = data.data
  const n = w * h
  const hueOf = new Float32Array(n)
  const satOf = new Float32Array(n)
  const maxOf = new Float32Array(n)
  const lumOf = new Float32Array(n)
  const slate = new Uint8Array(n)
  // The highest stone pixel in each column.
  const top = new Int32Array(w).fill(h)
  for (let i = 0; i < n; i++) {
    const o = i * 4
    if (px[o + 3] < 40) continue
    const r = px[o] / 255
    const gn = px[o + 1] / 255
    const b = px[o + 2] / 255
    const max = Math.max(r, gn, b)
    const min = Math.min(r, gn, b)
    const d = max - min
    let hue = 0
    if (d > 0) {
      if (max === r) hue = ((gn - b) / d) % 6
      else if (max === gn) hue = (b - r) / d + 2
      else hue = (r - gn) / d + 4
      hue = (hue * 60 + 360) % 360
    }
    hueOf[i] = hue
    satOf[i] = max ? d / max : 0
    maxOf[i] = max
    lumOf[i] = 0.299 * r + 0.587 * gn + 0.114 * b
    // Measured on the sprites: the stone sits at hue 200-210, saturation up to
    // 0.7, brightness up to 0.75. Crystal and lightning are brighter or purer.
    const isSlate = hue > 180 && hue < 255 && max < 0.75 && satOf[i] < 0.75
    // Moss and grass at the foot count as stone too.
    const isMoss = hue > 70 && hue <= 180 && max < 0.8
    if (isSlate || isMoss) {
      slate[i] = 1
      const x = i % w
      const y = (i / w) | 0
      if (y < top[x]) top[x] = y
    }
  }
  // The battlements' top: the median of the columns that have stone, so the odd
  // stray pixel cannot move it.
  const tops = [...top].filter((t) => t < h).sort((a, b) => a - b)
  const rim = tops.length ? tops[(tops.length * 0.5) | 0] : h * 0.3

  // The coloured pixels, grouped into connected pieces. A battlement cap is a
  // small piece up at the battlements; a window frame is a small piece lower
  // down on the face; the weapon is one big piece. Measured on the sprites: caps
  // are under 1% of the sprite, the weapons several times that.
  const colourOf = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (px[i * 4 + 3] === 0 || slate[i]) continue
    colourOf[i] = smooth(0.3, 0.5, satOf[i]) * smooth(0.3, 0.45, maxOf[i])
  }
  const part = new Int32Array(n).fill(-1)
  const kindOfPart: number[] = [] // 0 stone, 1 mint, 2 steel
  const faceFrom = rim + h * 0.2
  const small = w * h * 0.01
  const stack: number[] = []
  for (let i = 0; i < n; i++) {
    if (colourOf[i] < 0.25 || part[i] >= 0) continue
    const id = kindOfPart.length
    const members: number[] = []
    let sumY = 0
    let sumX = 0
    let sumHue = 0
    let sumMax = 0
    part[i] = id
    stack.push(i)
    while (stack.length) {
      const j = stack.pop()!
      members.push(j)
      sumY += (j / w) | 0
      sumX += j % w
      sumHue += hueOf[j]
      sumMax += maxOf[j]
      const x = j % w
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= n || part[k] >= 0 || colourOf[k] < 0.25) continue
        if ((k === j - 1 && x === 0) || (k === j + 1 && x === w - 1)) continue
        part[k] = id
        stack.push(k)
      }
    }
    const cy = sumY / members.length
    // Small and level with the battlements: a cap. Small and lower: on the face.
    // Anything else, including small bits of a weapon up above the battlements,
    // is weapon.
    // The trim is one bright orange (hue 15-40, brightness 0.55 up); the bronze
    // of a mortar or cannon is darker and redder, so its bits are not mistaken.
    const hueAvg = sumHue / members.length
    const maxAvg = sumMax / members.length
    const trimColour = hueAvg >= 15 && hueAvg <= 40 && maxAvg >= 0.55
    // The mortar and the lance carry bronze bands that look like trim and sit
    // level with the battlements; for them, nothing in the middle of the top
    // counts as a cap but the front row.
    const cx = sumX / members.length
    const overWeapon = BANDED.has(kind) && cx > w * 0.2 && cx < w * 0.85 && cy < rim + h * 0.1
    const cap = members.length <= small && trimColour && !overWeapon && cy >= rim - h * 0.04 && cy < faceFrom
    const face = members.length <= small && cy >= faceFrom
    kindOfPart.push(cap ? 1 : face ? 0 : 2)
  }

  const glowMask = new Uint8ClampedArray(n * 4)
  // Only the tower's body takes the skin; the weapon keeps its own colours.
  // Above this line is weapon whatever its colour (the battlements stop below it).
  const weaponAbove = rim - h * 0.08
  for (let i = 0; i < n; i++) {
    const o = i * 4
    if (px[o + 3] === 0) continue
    const kindHere = part[i] >= 0 ? kindOfPart[part[i]] : 0
    if (kindHere === 2 || ((i / w) | 0) < weaponAbove) continue
    const lum = lumOf[i]
    const stone = ramp(CHARCOAL, Math.pow(lum, 0.9) * 1.06)
    const k = colourOf[i]
    const target = kindHere === 1 ? ramp(MINT, Math.pow(lum, 0.7) * 1.15) : stone
    px[o] = stone[0] + (target[0] - stone[0]) * k
    px[o + 1] = stone[1] + (target[1] - stone[1]) * k
    px[o + 2] = stone[2] + (target[2] - stone[2]) * k
    if (kindHere === 1 && k > 0.2) {
      glowMask[o] = px[o]
      glowMask[o + 1] = px[o + 1]
      glowMask[o + 2] = px[o + 2]
      glowMask[o + 3] = 255 * k
    }
  }
  g.putImageData(data, 0, 0)

  // The glow: the mint parts, blurred, to be added on top.
  const pad = 0
  const glow = document.createElement('canvas')
  glow.width = w
  glow.height = h
  const gg = glow.getContext('2d')
  const mask = document.createElement('canvas')
  mask.width = w
  mask.height = h
  const mg = mask.getContext('2d')
  if (gg && mg) {
    mg.putImageData(new ImageData(glowMask, w, h), 0, 0)
    gg.shadowColor = CONVICTION.green
    gg.shadowBlur = Math.max(4, w * 0.05)
    gg.drawImage(mask, pad, pad)
    gg.drawImage(mask, pad, pad)
  }

  return { img: c, glow }
}

/**
 * Conviction's mark, drawn from their own logo (conviction.locker/favicon.svg):
 * a ring of radius 11 and stroke 4 in #eeeff2, dashed 52 on and 17 off from
 * twelve o'clock clockwise, round caps, so the gap sits at the top left. Here
 * on a dark disc at the tower's foot so it reads on any ground; with `glow`
 * above zero (0-1) it glows mint.
 */
export function drawMark(g: CanvasRenderingContext2D, x: number, y: number, r: number, glow: number) {
  const circumference = 2 * Math.PI * 11
  const sweep = (52 / circumference) * Math.PI * 2
  const start = -Math.PI / 2
  g.save()
  g.fillStyle = CONVICTION.ink
  g.globalAlpha = 0.9
  g.beginPath()
  g.arc(x, y, r + 3.5, 0, Math.PI * 2)
  g.fill()
  g.globalAlpha = 1
  if (glow > 0) {
    g.shadowColor = `rgba(94,214,147,${(0.65 + 0.35 * glow).toFixed(3)})`
    g.shadowBlur = r * (1.2 + glow)
  }
  g.strokeStyle = CONVICTION.paper
  g.lineWidth = r * (4 / 11)
  g.lineCap = 'round'
  g.beginPath()
  g.arc(x, y, r, start, start + sweep)
  g.stroke()
  g.restore()
}

/** A shot's recent positions, oldest first: a green streak with a bright core that fades out behind it. */
export function drawTrail(g: CanvasRenderingContext2D, pts: { x: number; y: number }[], width: number) {
  if (pts.length < 2) return
  const [r, gg, b] = CONVICTION.greenRgb
  g.save()
  g.lineCap = 'round'
  for (const [w, core] of [
    [width * 2.2, false],
    [width * 0.8, true],
  ] as const) {
    for (let i = 1; i < pts.length; i++) {
      const a = i / pts.length
      g.strokeStyle = core ? `rgba(235,255,244,${(a * 0.9).toFixed(3)})` : `rgba(${r},${gg},${b},${(a * 0.7).toFixed(3)})`
      g.lineWidth = w * (0.4 + 0.6 * a)
      g.beginPath()
      g.moveTo(pts[i - 1].x, pts[i - 1].y)
      g.lineTo(pts[i].x, pts[i].y)
      g.stroke()
    }
  }
  g.restore()
}
