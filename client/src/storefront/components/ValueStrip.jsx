import { Cake, Clock3, MapPin, Sparkles } from 'lucide-react'

const values = [
  { icon: Cake, title: 'Baked in small batches', body: 'Limited orders each day' },
  { icon: Sparkles, title: 'Eggless options', body: 'Same tender crumb' },
  { icon: Clock3, title: '48-hour notice', body: 'Made fresh for your date' },
  { icon: MapPin, title: 'Koregaon Park pickup', body: 'Or local delivery' },
]

export function ValueStrip() {
  return (
    <section aria-label="The atelier promise" className="border-y border-line/55 bg-sand/25">
      <div className="container-editorial grid grid-cols-2 divide-x divide-line/45 py-0 sm:grid-cols-4">
        {values.map((value, index) => {
          const Icon = value.icon
          return (
            <div
              key={value.title}
              className={`flex items-start gap-3 py-5 sm:justify-center sm:py-6 ${
                index % 2 === 1 ? 'pl-4 sm:pl-0' : 'pr-4 sm:pr-0'
              } ${index > 1 ? 'border-t border-line/45 sm:border-t-0' : ''}`}
            >
              <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" strokeWidth={1.4} />
              <div>
                <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink">
                  {value.title}
                </p>
                <p className="mt-0.5 text-[0.68rem] text-muted">{value.body}</p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
