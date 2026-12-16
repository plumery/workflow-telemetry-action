// Starts tcpdump in the background. Place this step BEFORE the action under test:
// post steps run in reverse order, so this post runs after the tested action's post.
const { spawn } = require('child_process')
const fs = require('fs')

const pcap = '/tmp/egress-audit.pcap'
const filter =
  'udp port 53 or (tcp[tcpflags] & (tcp-syn|tcp-ack) == tcp-syn) or (ip6 and tcp)'
const child = spawn(
  'sudo',
  ['tcpdump', '-i', 'any', '-nn', '-U', '-w', pcap, filter],
  { detached: true, stdio: 'ignore' }
)
child.unref()
fs.appendFileSync(process.env.GITHUB_STATE, `pid=${child.pid}\n`)
console.log(`egress audit started (pid ${child.pid})`)
