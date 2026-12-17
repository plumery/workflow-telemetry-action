// Runs against the tsc output in lib/ (`npm test` builds first).
const test = require('node:test')
const assert = require('node:assert/strict')
const { downsample, renderLineChart } = require('../lib/mermaidChart')

const series = (n, stepMs, f) =>
  Array.from({ length: n }, (_, i) => ({ x: 1_700_000_000_000 + i * stepMs, y: f(i) }))

test('downsample passes short series through unchanged', () => {
  assert.deepEqual(downsample([]), [])
  assert.deepEqual(downsample([5]), [5])
  const hundred = Array.from({ length: 100 }, (_, i) => i)
  assert.deepEqual(downsample(hundred), hundred)
})

test('downsample caps long series at 100 bucket means', () => {
  assert.equal(downsample(Array.from({ length: 101 }, () => 1)).length, 51)
  const values = Array.from({ length: 1000 }, (_, i) => i % 7)
  const out = downsample(values)
  assert.ok(out.length <= 100)
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length
  assert.ok(Math.abs(mean(out) - mean(values)) < 0.01)
})

test('renderLineChart emits an xychart with one line per series', () => {
  const out = renderLineChart({
    title: 'CPU Load (%)',
    yLabel: 'Load (%)',
    yMax: 100,
    series: [
      { label: 'User', color: '#e41a1c', colorName: 'red', points: series(360, 5000, i => i % 100) },
      { label: 'System', color: '#ff7f00', colorName: 'orange', points: series(360, 5000, () => 3) }
    ]
  })
  assert.ok(out.startsWith('```mermaid\n'))
  assert.match(out, /plotColorPalette": "#e41a1c,#ff7f00"/)
  assert.match(out, /\nxychart-beta\n/)
  assert.match(out, /x-axis "Time \(min\)" 0 --> 29\.92/)
  assert.match(out, /y-axis "Load \(%\)" 0 --> 100/)
  const lines = out.split('\n').filter(l => l.trim().startsWith('line ['))
  assert.equal(lines.length, 2)
  for (const l of lines) {
    assert.ok(l.split(',').length <= 100)
  }
  assert.doesNotMatch(out, /NaN|undefined|Infinity/)
  assert.match(out, /Legend: User \(red\), System \(orange\)/)
})

test('renderLineChart uses seconds for short jobs and auto-scales y', () => {
  const out = renderLineChart({
    title: 'Memory',
    yLabel: 'MB',
    series: [{ label: 'Used', color: '#377eb8', colorName: 'blue', points: series(10, 5000, () => 1000) }]
  })
  assert.match(out, /x-axis "Time \(s\)" 0 --> 45/)
  assert.match(out, /y-axis "MB" 0 --> 1100/)
})

test('renderLineChart aligns unequal series to the shortest', () => {
  const out = renderLineChart({
    title: 'IO',
    yLabel: 'MB',
    series: [
      { label: 'Read', color: '#be4d25', colorName: 'brown', points: series(5, 1000, () => 1) },
      { label: 'Write', color: '#6c25be', colorName: 'purple', points: series(3, 1000, () => 2) }
    ]
  })
  const lines = out.split('\n').filter(l => l.trim().startsWith('line ['))
  assert.deepEqual(lines, ['  line [1, 1, 1]', '  line [2, 2, 2]'])
})

test('renderLineChart skips a chart with an empty series', () => {
  assert.equal(
    renderLineChart({
      title: 'x',
      yLabel: 'y',
      series: [
        { label: 'a', color: '#000', colorName: 'black', points: series(3, 1000, () => 1) },
        { label: 'b', color: '#fff', colorName: 'white', points: [] }
      ]
    }),
    null
  )
  assert.equal(renderLineChart({ title: 'x', yLabel: 'y', series: [] }), null)
})

test('renderLineChart sanitizes quotes in titles', () => {
  const out = renderLineChart({
    title: 'a "b"',
    yLabel: 'y',
    series: [{ label: 'a', color: '#000', colorName: 'black', points: series(2, 1000, () => 1) }]
  })
  assert.match(out, /title "a 'b'"/)
})
