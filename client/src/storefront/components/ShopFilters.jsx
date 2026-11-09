import { Check, RotateCcw } from 'lucide-react'
import { flavourProfiles } from '../data/products'
import { formatINR } from '../../design-system/utilities/money'
import { cn } from '../../design-system/utilities/cn'

const leadOptions = [
  { id: 'all', label: 'Any lead time' },
  { id: '48', label: 'Ready in 48 hours' },
  { id: '72', label: 'Pre-order (72 hours)' },
]

function FilterButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex w-full items-center justify-between gap-3 py-1.5 text-left text-[0.8rem] transition-colors',
        active ? 'text-ink' : 'text-muted hover:text-ink',
      )}
    >
      <span className="flex items-center gap-2.5">
        <span
          className={cn(
            'flex size-3.5 items-center justify-center rounded-full border transition-colors',
            active ? 'border-ink bg-ink text-canvas' : 'border-line',
          )}
        >
          {active ? <Check className="size-2" strokeWidth={3} /> : null}
        </span>
        {children}
      </span>
    </button>
  )
}

export function ShopFilters({
  category,
  onCategory,
  flavour,
  onFlavour,
  egglessOnly,
  onEggless,
  lead,
  onLead,
  maxPrice,
  onMaxPrice,
  onClear,
  activeCount,
  resultCount,
  maxPriceLimit = 160000,
  minPriceLimit = 40000,
  categories = [],
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-4 border-b border-line/60 pb-4">
        <p className="text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink">Filters</p>
        {activeCount > 0 ? (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 text-[0.62rem] uppercase tracking-[0.12em] text-brand transition-colors hover:text-ink"
          >
            <RotateCcw className="size-3" /> Clear
          </button>
        ) : null}
      </div>

      <section className="border-b border-line/60 py-5" aria-labelledby="filter-category">
        <h3 id="filter-category" className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-muted">
          Category
        </h3>
        <div className="mt-2.5 space-y-0.5">
          {categories.map((option) => (
            <FilterButton
              key={option.id}
              active={category === option.id}
              onClick={() => onCategory(option.id)}
            >
              {option.label}
            </FilterButton>
          ))}
        </div>
      </section>

      <section className="border-b border-line/60 py-5" aria-labelledby="filter-price">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="filter-price" className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-muted">
            Starting price
          </h3>
          <span className="text-[0.7rem] tabular-nums text-ink">
            Up to {formatINR(maxPrice)}
          </span>
        </div>
        <input
          type="range"
          min={minPriceLimit}
          max={maxPriceLimit}
          step={5000}
          value={maxPrice}
          onChange={(event) => onMaxPrice(Number(event.target.value))}
          aria-label="Maximum starting price"
          aria-valuetext={`Up to ${formatINR(maxPrice)}`}
          className="mt-4 h-1 w-full cursor-pointer appearance-none rounded-full bg-line accent-brand"
        />
        <div className="mt-2 flex justify-between text-[0.6rem] tabular-nums text-muted/70">
          <span>{formatINR(minPriceLimit)}</span>
          <span>{formatINR(maxPriceLimit)}</span>
        </div>
      </section>

      <section className="border-b border-line/60 py-5" aria-labelledby="filter-preference">
        <h3 id="filter-preference" className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-muted">
          Cake preference
        </h3>
        <button
          type="button"
          onClick={() => onEggless(!egglessOnly)}
          aria-pressed={egglessOnly}
          className="mt-3 flex w-full items-center justify-between gap-3 text-[0.8rem] text-ink"
        >
          <span className="flex items-center gap-2.5">
            <span
              className={cn(
                'flex size-3.5 items-center justify-center rounded-[3px] border transition-colors',
                egglessOnly ? 'border-ink bg-ink text-canvas' : 'border-line',
              )}
            >
              {egglessOnly ? <Check className="size-2.5" strokeWidth={3} /> : null}
            </span>
            Eggless available
          </span>
          <span className="text-[0.62rem] text-muted">No egg</span>
        </button>
      </section>

      <section className="border-b border-line/60 py-5" aria-labelledby="filter-flavour">
        <h3 id="filter-flavour" className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-muted">
          Flavour
        </h3>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => onFlavour('all')}
            aria-pressed={flavour === 'all'}
            className={cn(
              'rounded-full border px-3 py-1.5 text-[0.68rem] transition-colors',
              flavour === 'all'
                ? 'border-ink bg-ink text-canvas'
                : 'border-line text-muted hover:border-ink/40 hover:text-ink',
            )}
          >
            All
          </button>
          {flavourProfiles.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onFlavour(option.id)}
              aria-pressed={flavour === option.id}
              className={cn(
                'rounded-full border px-3 py-1.5 text-[0.68rem] transition-colors',
                flavour === option.id
                  ? 'border-ink bg-ink text-canvas'
                  : 'border-line text-muted hover:border-ink/40 hover:text-ink',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="py-5" aria-labelledby="filter-lead">
        <h3 id="filter-lead" className="text-[0.62rem] font-medium uppercase tracking-[0.15em] text-muted">
          Lead time
        </h3>
        <div className="mt-2.5 space-y-0.5">
          {leadOptions.map((option) => (
            <FilterButton key={option.id} active={lead === option.id} onClick={() => onLead(option.id)}>
              {option.label}
            </FilterButton>
          ))}
        </div>
      </section>

      {typeof resultCount === 'number' ? (
        <p className="border-t border-line/60 pt-4 text-[0.68rem] text-muted">
          {resultCount} {resultCount === 1 ? 'cake' : 'cakes'} match these filters
        </p>
      ) : null}
    </div>
  )
}
