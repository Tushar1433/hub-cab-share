import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, Search, X } from 'lucide-react'
import { searchPlaces } from '../api'

export default function PlaceAutocomplete({
  id,
  placeholder = 'Search any area, mall, hospital, or street...',
  valueName = '',
  quickSuggestions = [],
  biasLat = null,
  biasLon = null,
  accentColor = '#0D9488',
  onSelect,
  onClear,
}) {
  const [inputValue, setInputValue] = useState(valueName)
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [results, setResults] = useState([])
  const containerRef = useRef(null)
  const skipNextFetchRef = useRef(false)

  useEffect(() => {
    setInputValue(valueName)
  }, [valueName])

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  // Debounced search (300ms) once user types >= 3 chars
  useEffect(() => {
    if (!isOpen) return
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false
      return
    }

    const trimmed = inputValue.trim()
    if (trimmed.length < 3) {
      setIsLoading(false)
      const qLower = trimmed.toLowerCase()
      const filteredQuick = quickSuggestions
        .filter(
          (loc) =>
            !qLower ||
            loc.name.toLowerCase().includes(qLower) ||
            (loc.zone || '').toLowerCase().includes(qLower)
        )
        .slice(0, 6)
        .map((loc) => ({
          name: loc.name,
          subtitle: `${loc.zone}, ${loc.city}`,
          lat: loc.lat,
          lng: loc.lng,
          source: 'seeded',
        }))
      setResults(filteredQuick)
      return
    }

    let cancelled = false
    setIsLoading(true)
    const timer = setTimeout(async () => {
      try {
        const list = await searchPlaces(trimmed, biasLat, biasLon, 6)
        if (!cancelled) {
          setResults(list)
        }
      } catch {
        if (!cancelled) {
          setResults([])
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [inputValue, isOpen, biasLat, biasLon, quickSuggestions])

  const handleSelectItem = (item) => {
    skipNextFetchRef.current = true
    setInputValue(item.name)
    setIsOpen(false)
    onSelect(item)
  }

  const handleClearClick = () => {
    setInputValue('')
    setIsOpen(true)
    if (onClear) onClear()
  }

  const hasExternalOsmResults = results.some((r) => r.source === 'photon')

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          value={inputValue}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setInputValue(e.target.value)
            setIsOpen(true)
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full pl-9 pr-9 py-2.5 bg-[#EEF1F3] border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:bg-white transition"
          style={{ '--tw-ring-color': accentColor }}
        />

        {isLoading ? (
          <Loader2 className="w-4 h-4 text-[#0D9488] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        ) : (
          inputValue && (
            <button
              type="button"
              onClick={handleClearClick}
              aria-label="Clear location search"
              className="w-5 h-5 rounded-full bg-slate-300/80 hover:bg-slate-400/80 text-slate-700 flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 transition"
            >
              <X className="w-3 h-3" />
            </button>
          )
        )}
      </div>

      {isOpen && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 bg-white rounded-2xl shadow-lg border border-slate-200 z-40 max-h-72 overflow-y-auto divide-y divide-slate-100"
        >
          {inputValue.trim().length < 3 && (
            <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-headline font-bold uppercase tracking-wider text-slate-500">
              Popular Localities • Type 3+ chars to search anywhere in India
            </div>
          )}

          {results.length === 0 && !isLoading ? (
            <div className="px-3.5 py-3 text-xs text-slate-500">
              No places found for &ldquo;{inputValue}&rdquo;. Try adding city name or tap the map below.
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={`${item.name}-${item.lat}-${item.lng}-${idx}`}
                type="button"
                role="option"
                onClick={() => handleSelectItem(item)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-teal-50/70 flex items-start justify-between gap-2 transition"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <MapPin
                    className="w-4 h-4 mt-0.5 shrink-0"
                    style={{ color: item.source === 'seeded' ? '#0D9488' : '#4F46E5' }}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-headline font-bold text-slate-900 truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                  </div>
                </div>

                <span
                  className={`shrink-0 text-[10px] font-headline font-bold px-2 py-0.5 rounded-full ${
                    item.source === 'seeded'
                      ? 'bg-[#CCFBF1] text-[#005951]'
                      : item.source === 'ola_maps'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-[#E0E7FF] text-[#3730A3]'
                  }`}
                >
                  {item.source === 'seeded' ? 'Popular' : item.source === 'ola_maps' ? 'Ola' : 'OSM'}
                </span>
              </button>
            ))
          )}

          {hasExternalOsmResults && (
            <div className="px-3.5 py-1.5 bg-slate-50 text-[10px] text-slate-500 flex items-center justify-between">
              <span>India-wide place search via Photon</span>
              <span>© OpenStreetMap contributors</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
