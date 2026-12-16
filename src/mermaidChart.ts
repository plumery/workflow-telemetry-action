// Renders metric series as Mermaid `xychart-beta` line charts.
// Pure module (no @actions/* imports) so it can be unit tested from lib/.

export const DEFAULT_MAX_POINTS = 100

export interface ChartPoint {
  readonly x: number
  readonly y: number
}

export interface ChartSeries {
  readonly label: string
  readonly color: string
  readonly colorName: string
  readonly points: ChartPoint[]
}

export interface LineChartOptions {
  readonly title: string
  readonly yLabel: string
  readonly series: ChartSeries[]
  readonly yMin?: number
  readonly yMax?: number
  readonly maxPoints?: number
}

// Reduces a series to at most `maxPoints` values by averaging consecutive buckets.
export function downsample(
  values: number[],
  maxPoints: number = DEFAULT_MAX_POINTS
): number[] {
  if (values.length <= maxPoints) {
    return values.slice()
  }
  const bucketSize = Math.ceil(values.length / maxPoints)
  const result: number[] = []
  for (let i = 0; i < values.length; i += bucketSize) {
    const bucket = values.slice(i, i + bucketSize)
    result.push(bucket.reduce((sum, v) => sum + v, 0) / bucket.length)
  }
  return result
}

function round(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0
}

function quote(text: string): string {
  return `"${text.replace(/"/g, "'")}"`
}

// Returns a fenced Mermaid block plus a legend line, or null when any series is empty.
export function renderLineChart(options: LineChartOptions): string | null {
  const { series } = options
  if (!series.length || series.some(s => !s.points.length)) {
    return null
  }

  const length = Math.min(...series.map(s => s.points.length))
  const aligned = series.map(s => s.points.slice(0, length))
  const maxPoints = options.maxPoints || DEFAULT_MAX_POINTS

  const startTime = aligned[0][0].x
  const endTime = aligned[0][length - 1].x
  const spanSec = Math.max((endTime - startTime) / 1000, 0)
  const useMinutes = spanSec >= 120
  const xMax = round(useMinutes ? spanSec / 60 : spanSec) || 1
  const xLabel = useMinutes ? 'Time (min)' : 'Time (s)'

  const lines = aligned.map(points =>
    downsample(
      points.map(p => p.y),
      maxPoints
    ).map(round)
  )

  const yMin = options.yMin !== undefined ? options.yMin : 0
  let yMax = options.yMax
  if (yMax === undefined) {
    const peak = Math.max(...lines.map(l => Math.max(...l)))
    yMax = peak > 0 ? Math.ceil(peak * 1.1) : 1
  }

  const palette = series.map(s => s.color).join(',')
  const chart: string[] = [
    '```mermaid',
    `%%{init: {"themeVariables": {"xyChart": {"plotColorPalette": "${palette}"}}}}%%`,
    'xychart-beta',
    `  title ${quote(options.title)}`,
    `  x-axis ${quote(xLabel)} 0 --> ${xMax}`,
    `  y-axis ${quote(options.yLabel)} ${yMin} --> ${yMax}`,
    ...lines.map(l => `  line [${l.join(', ')}]`),
    '```',
    '',
    `Legend: ${series.map(s => `${s.label} (${s.colorName})`).join(', ')}`,
    ''
  ]
  return chart.join('\n')
}
