import type { PublicIncident } from '../../shared/types'

const escapeXml = (text: string) => text
  .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')

export function incidentFeed(incidents: PublicIncident[], origin: string): string {
  const link = new URL('/', origin).href
  const feed = new URL('/api/incidents.rss', origin).href
  const events = incidents.flatMap((incident) => {
    const name = incident.monitorName
    const opened = {
      id: `${incident.id}/start`,
      at: incident.startedAt,
      title: `${name} · ${incident.severity === 'down' ? 'Outage' : 'Degraded'}`,
      description: incident.cause ?? 'The monitor detected an incident.',
    }
    const updates = incident.updates.map((update) => ({
      id: `${incident.id}/update/${update.id}`,
      at: update.postedAt,
      title: `${name} · ${update.phase[0]!.toUpperCase()}${update.phase.slice(1)}`,
      description: update.message,
    }))
    if (incident.endedAt !== null) updates.push({
      id: `${incident.id}/recovery`,
      at: incident.endedAt,
      title: `${name} · Recovered`,
      description: 'The monitor returned to its normal state.',
    })
    return [opened, ...updates]
  }).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)).slice(0, 50)

  const items = events.map(({ id, at, title, description }) =>
    `<item><title>${escapeXml(title)}</title><link>${escapeXml(`${link}#incidents`)}</link><guid isPermaLink="false">${escapeXml(`${feed}#${id}`)}</guid><pubDate>${new Date(at).toUTCString()}</pubDate><description>${escapeXml(description)}</description></item>`,
  )
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>baniamin.com status</title><link>${escapeXml(link)}</link>
<description>Incidents, updates and recoveries for baniamin.com and its apps.</description>
<atom:link href="${escapeXml(feed)}" rel="self" type="application/rss+xml" />
${items.join('\n')}
</channel></rss>`
}
