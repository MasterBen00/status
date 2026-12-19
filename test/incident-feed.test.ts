import { expect, it } from 'vitest'
import { incidentFeed } from '../worker/lib/incident-feed'

it('publishes each incident event separately, newest first, with escaped content', () => {
  const feed = incidentFeed([{
    id: 7, monitorId: 4, monitorName: 'A & B', severity: 'down', startedAt: 1000, endedAt: 3000,
    durationMs: 2000, cause: '<timeout>', updates: [
      { id: 8, phase: 'identified', postedAt: 2000, message: 'Upstream < 1s\u0000' },
    ],
  }], 'https://status.example')
  expect(feed).toContain('A &amp; B · Recovered')
  expect(feed).toContain('Upstream &lt; 1s</description>')
  expect(feed).toContain('&lt;timeout&gt;')
  expect([...feed.matchAll(/incidents\.rss#([^<]+)<\/guid>/g)].map((match) => match[1]))
    .toEqual(['7/recovery', '7/update/8', '7/start'])
})
