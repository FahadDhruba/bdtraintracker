import { useEffect, useState } from 'react'
import { ArrowUpRight, Clock3 } from 'lucide-react'
import { performanceFor, type Train } from '../core/catalog'
import { livePages, partners, usualDelay, type Usual } from '../core/partners'

// How late this train usually runs, and where to see it live. The map has no
// live positions of its own.
export function Partners({ train }: { train: Train }) {
  const [found, setFound] = useState<{ num: string; usual?: Usual }>()
  useEffect(() => {
    let current = true
    performanceFor(train.num)
      .then((data) => {
        if (current) setFound({ num: train.num, usual: data?.usual })
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [train])
  const usual = found?.num === train.num ? found.usual : undefined
  return (
    <section className="partners" aria-label="Delays and live position">
      {usual && (
        <p>
          <Clock3 size={15} />
          <span>
            <b>{usualDelay(usual)}</b>
            <small>
              {usual[2]}% on time · {usual[0]} trips in 30 days · {partners.kothay.name}
            </small>
          </span>
        </p>
      )}
      <div>
        <span>See it live on</span>
        {livePages(train.num).map(({ name, url }) => (
          <a key={name} href={url} target="_blank" rel="noreferrer">
            {name} <ArrowUpRight size={13} />
          </a>
        ))}
      </div>
    </section>
  )
}
