// Stops tcpdump and lists queried DNS names and outbound TCP destinations.
const { execSync } = require('child_process')
const fs = require('fs')

const pcap = '/tmp/egress-audit.pcap'
const forbidden = /globadge|stepsecurity|thundra|foresight/i
// Hosts the runner, GitHub API and Ubuntu mirrors use; anything else is listed separately.
const expected =
  /(^|\.)(github\.com|githubusercontent\.com|githubapp\.com|ghcr\.io|blob\.core\.windows\.net|actions\.githubusercontent\.com|windows\.net|azure\.com|microsoft\.com|ubuntu\.com|canonical\.com|launchpad\.net|azureedge\.net|trafficmanager\.net|cloudapp\.net)\.?$/i

execSync(`sudo pkill -INT -f "tcpdump -i any -nn -U -w ${pcap}" || true`)
execSync('sleep 2')
const text = execSync(`sudo tcpdump -nn -r ${pcap} 2>/dev/null || true`, {
  maxBuffer: 64 * 1024 * 1024
}).toString()

const names = new Map()
const dests = new Map()
for (const line of text.split('\n')) {
  const q = line.match(/\s(?:A|AAAA|HTTPS|CNAME)\? (\S+)\s/)
  if (q) names.set(q[1], (names.get(q[1]) || 0) + 1)
  const syn = line.match(/ > (\S+): Flags \[S\]/)
  if (syn && !/^127\.|^::1/.test(syn[1])) dests.set(syn[1], (dests.get(syn[1]) || 0) + 1)
}

const sorted = m => [...m.entries()].sort((a, b) => b[1] - a[1])
const unexpected = sorted(names).filter(([n]) => !expected.test(n))
const bad = sorted(names).filter(([n]) => forbidden.test(n))

const out = [
  '## Egress audit',
  '',
  `DNS names queried: ${names.size}, outbound TCP destinations: ${dests.size}`,
  '',
  '| DNS name | queries |',
  '|---|---|',
  ...sorted(names).map(([n, c]) => `| \`${n}\` | ${c} |`),
  '',
  `Names outside the expected GitHub/Azure/Ubuntu list: ${
    unexpected.length ? unexpected.map(([n]) => `\`${n}\``).join(', ') : 'none'
  }`,
  '',
  `Forbidden hosts (globadge, stepsecurity, thundra, foresight): ${
    bad.length ? bad.map(([n]) => `\`${n}\``).join(', ') : 'none'
  }`,
  '',
  '<details><summary>Outbound TCP destinations (ip.port, SYN count)</summary>',
  '',
  ...sorted(dests).map(([d, c]) => `- \`${d}\` ${c}`),
  '',
  '</details>',
  ''
]
fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join('\n'))
console.log(out.join('\n'))
if (bad.length) {
  console.log('::error::Forbidden host contacted during the job')
  process.exit(1)
}
