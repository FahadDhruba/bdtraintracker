import { type ReactNode } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { fmt } from '../core/time'
import { site } from '../core/site'

export const enquiryUrl = site.enquiry
export const delayTone = (n: number) => (n > 4 ? 'late' : n < 0 ? 'early' : 'ok')
export const readable = (v: number) => fmt(Math.round(v))
export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="source" href={href} rel="noreferrer" target="_blank">
      {children}
      <ArrowUpRight size={14} />
    </a>
  )
}
export function Facts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <div className="facts">
      {facts.map(([k, v]) => (
        <div className="fact" key={k}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  )
}
