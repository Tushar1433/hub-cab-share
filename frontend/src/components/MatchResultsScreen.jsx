import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Car,
  CarFront,
  Clock,
  ExternalLink,
  Navigation,
  Route,
  ShieldCheck,
  Sparkles,
  Ticket,
  TrendingDown,
  Truck,
  Users,
} from 'lucide-react'
import HubMap from './HubMap'
import { dedupeRouteStops, formatTimeIST } from '../api'

const PRIVATE_OPTION_ICONS = {
  prepaid_counter: Ticket,
  mini_hatch: Car,
  comfort_sedan: CarFront,
  family_suv: Truck,
}

export default function MatchResultsScreen({
  hub,
  activeRequest,
  matchResponse,
  selectedMatchId,
  onSelectMatchId,
  onJoinMatch,
  joiningMatchId = null,
  joinError = '',
  onSwitchPrivate,
  isLoadingPrivate = false,
  privateOptions = null,
  selectedPrivateOptionId = 'comfort_sedan',
  onSelectPrivateOptionId,
  onConfirmPrivateRide,
  isConfirmingPrivate = false,
  onSwitchToShared,
  isSwitchingToShared = false,
  onBackToSetup,
}) {
  const isPrivateMode =
    activeRequest?.ride_mode === 'private' || matchResponse?.ride_mode === 'private'

  const matches = matchResponse?.matches || []
  const activeMatch =
    matches.find((m) => m.matched_request_id === selectedMatchId) || matches[0] || null
  const activeDropStops = activeMatch ? dedupeRouteStops(activeMatch.drop_order) : []

  const effectiveRouteGeometry = isPrivateMode
    ? privateOptions?.route_geometry || null
    : activeMatch?.route_geometry || null

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToSetup}
          className="inline-flex items-center gap-1.5 text-xs font-headline font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-full shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Edit Ride
        </button>

        {isPrivateMode ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-headline font-bold bg-[#E0E7FF] text-[#3730A3] px-3 py-1.5 rounded-full tabular-nums">
            <Car className="w-3.5 h-3.5" />
            Private Mode • Direct Route
            {privateOptions
              ? ` (${privateOptions.distance_km.toFixed(1)} km • ${Math.round(privateOptions.duration_min)} min)`
              : ''}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-headline font-bold bg-[#CCFBF1] text-[#005951] px-3 py-1.5 rounded-full">
            <Route className="w-3.5 h-3.5" />
            {matches.length} Corridor {matches.length === 1 ? 'Match' : 'Matches'}
          </span>
        )}
      </div>

      {joinError && (
        <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-800 px-3.5 py-2.5 rounded-xl text-xs font-medium">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{joinError}</span>
        </div>
      )}

      {/* MapLibre GL Route Card */}
      <section className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200/80 space-y-2.5">
        <HubMap
          hub={hub}
          userDrop={activeRequest?.drop_location}
          coPassengerDrop={isPrivateMode ? null : activeMatch?.drop_location || null}
          routeGeometry={effectiveRouteGeometry}
          heightClass="h-60"
          overlayBadge={
            isPrivateMode && privateOptions ? (
              <div className="bg-white/95 backdrop-blur-sm border border-indigo-200 px-3 py-1.5 rounded-full shadow-md flex items-center gap-2 text-xs font-headline font-bold text-slate-800 tabular-nums">
                <span className="w-2 h-2 rounded-full bg-[#4F46E5]" />
                <span>{privateOptions.distance_km.toFixed(1)} km direct</span>
                <span className="text-slate-300">•</span>
                <span className="text-[#0D9488]">{Math.round(privateOptions.duration_min)} min ETA</span>
              </div>
            ) : activeMatch ? (
              <div className="bg-white/95 backdrop-blur-sm border border-teal-200 px-3 py-1.5 rounded-full shadow-md flex items-center gap-2 text-xs font-headline font-bold text-slate-800 tabular-nums">
                <span className="w-2 h-2 rounded-full bg-[#0D9488]" />
                <span>+{activeMatch.detour_km.toFixed(2)} km detour</span>
                <span className="text-slate-300">•</span>
                <span className="text-[#0D9488]">{activeMatch.fare.savings_percent}% saved</span>
              </div>
            ) : (
              <div className="bg-white/95 backdrop-blur-sm border border-slate-200 px-3 py-1.5 rounded-full shadow-sm text-xs font-headline font-bold text-slate-700">
                {hub?.code || 'Hub'} → {activeRequest?.drop_location?.name}
              </div>
            )
          }
        />

        {isPrivateMode && privateOptions ? (
          <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-600">
            <span className="font-medium truncate">
              Direct route:{' '}
              <strong className="text-slate-900">
                {privateOptions.hub_code} → {privateOptions.drop_location.name}
              </strong>
            </span>
            <span className="shrink-0 px-2 py-0.5 rounded-md bg-indigo-50 text-[#4F46E5] font-semibold uppercase tracking-wide text-[10px]">
              {privateOptions.route_source === 'osrm' ? 'OSRM Direct' : 'Geo Estimate'}
            </span>
          </div>
        ) : (
          activeMatch && (
            <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-600">
              <span className="font-medium truncate">
                Drop order: <strong className="text-slate-900">{activeDropStops.join(' → ')}</strong>
              </span>
              <span className="shrink-0 px-2 py-0.5 rounded-md bg-slate-100 font-semibold uppercase tracking-wide text-[10px]">
                {activeMatch.route_source === 'osrm' ? 'OSRM Live' : 'Geo Estimate'}
              </span>
            </div>
          )
        )}
      </section>

      {/* Private Mode: 4 Actionable Cab Options */}
      {isPrivateMode ? (
        <div className="space-y-3">
          {privateOptions ? (
            <>
              <div className="flex items-center justify-between px-1">
                <h2 className="font-headline font-bold text-sm text-slate-900">
                  Select Private Cab Option
                </h2>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  Your luggage: {activeRequest.luggage_units}{' '}
                  {activeRequest.luggage_units === 1 ? 'unit' : 'units'}
                </span>
              </div>

              <div className="space-y-2.5">
                {privateOptions.options.map((opt) => {
                  const Icon = PRIVATE_OPTION_ICONS[opt.option_id] || Car
                  const isSelected = selectedPrivateOptionId === opt.option_id
                  return (
                    <button
                      key={opt.option_id}
                      type="button"
                      onClick={() => onSelectPrivateOptionId(opt.option_id)}
                      className={`w-full text-left bg-white rounded-2xl p-4 shadow-sm border-2 transition space-y-2 ${
                        isSelected
                          ? 'border-[#4F46E5] ring-2 ring-indigo-100'
                          : 'border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-[#4F46E5] text-white'
                                : 'bg-[#EEF1F3] text-slate-700'
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="font-headline font-bold text-sm text-slate-900">
                                {opt.title}
                              </h3>
                              {opt.recommended && (
                                <span className="px-2 py-0.5 rounded-full bg-[#CCFBF1] text-[#005951] text-[10px] font-headline font-extrabold">
                                  Recommended
                                </span>
                              )}
                              {opt.surge_free && (
                                <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-headline font-bold">
                                  Zero Surge
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{opt.vehicle_examples}</p>
                            <p className="text-[11px] text-slate-600 mt-1">{opt.pickup_note}</p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <p className="text-lg font-headline font-extrabold text-slate-900">
                            ₹{Math.round(opt.estimated_fare_inr)}
                          </p>
                          <p className="text-[10px] text-slate-400">Est. solo fare</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-headline font-bold px-2.5 py-1 rounded-full tabular-nums ${
                            opt.luggage_fits
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          <Briefcase className="w-3 h-3" />
                          {opt.luggage_fits
                            ? `Up to ${opt.max_luggage_units} bags • Fits your ${activeRequest.luggage_units}`
                            : `Max ${opt.max_luggage_units} bags (Tight for ${activeRequest.luggage_units})`}
                        </span>
                        <span className="text-[11px] font-headline font-bold text-[#4F46E5]">
                          {isSelected ? 'Selected ✓' : 'Select'}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={isConfirmingPrivate}
                  onClick={onConfirmPrivateRide}
                  className="w-full bg-[#0D9488] hover:bg-[#00675E] disabled:opacity-60 text-white font-headline font-bold text-sm py-3.5 rounded-xl shadow-md flex items-center justify-center gap-2 transition"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {isConfirmingPrivate
                      ? 'Confirming Private Ride...'
                      : 'Confirm Private Ride & Open Safety Card'}
                  </span>
                </button>

                <a
                  href={privateOptions.uber_deep_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-headline font-bold text-sm py-3 rounded-xl shadow-sm flex items-center justify-center gap-2 transition"
                >
                  <span>Open in Uber</span>
                  <ExternalLink className="w-4 h-4" />
                </a>

                <button
                  type="button"
                  disabled={isSwitchingToShared}
                  onClick={onSwitchToShared}
                  className="w-full py-2.5 text-center text-xs font-headline font-bold text-[#4F46E5] hover:text-[#3D30D4] transition"
                >
                  {isSwitchingToShared
                    ? 'Checking Shared Corridor Matches...'
                    : 'Switch to Shared Mode (Save ~45%)'}
                </button>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl p-6 text-center text-xs text-slate-500 border border-slate-200">
              Loading direct route &amp; private cab options...
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Shared Mode: Match Cards */}
          {matches.length > 0 ? (
            <div className="space-y-3">
              {matches.map((match) => {
                const isSelected = activeMatch?.matched_request_id === match.matched_request_id
                const isJoining = joiningMatchId === match.matched_request_id
                return (
                  <article
                    key={match.matched_request_id}
                    onClick={() => onSelectMatchId(match.matched_request_id)}
                    className={`bg-white rounded-2xl p-4 shadow-sm border-2 transition cursor-pointer space-y-3 ${
                      isSelected ? 'border-[#0D9488]' : 'border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#0D9488] to-[#4F46E5] text-white font-headline font-extrabold text-sm flex items-center justify-center shrink-0">
                          {match.passenger.name
                            .split(' ')
                            .map((part) => part[0])
                            .slice(0, 2)
                            .join('')}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="font-headline font-bold text-sm text-slate-900">
                              {match.passenger.name}
                            </h3>
                            {match.passenger.verified && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-headline font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                <BadgeCheck className="w-3 h-3" />
                                Verified
                              </span>
                            )}
                            {match.women_only && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-headline font-bold bg-[#E0E7FF] text-[#4F46E5] px-2 py-0.5 rounded-full">
                                <ShieldCheck className="w-3 h-3" />
                                Women-Only
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Drop:{' '}
                            <span className="font-medium text-slate-700">
                              {match.drop_location.name}
                            </span>
                          </p>
                        </div>
                      </div>

                      <span className="px-2 py-1 rounded-lg bg-[#CCFBF1] text-[#005951] text-[11px] font-headline font-extrabold tabular-nums">
                        {match.match_score}% match
                      </span>
                    </div>

                    {/* Constraints Pills */}
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-slate-600 tabular-nums">
                      <span className="inline-flex items-center gap-1 bg-[#EEF1F3] px-2.5 py-1 rounded-full">
                        <Briefcase className="w-3 h-3 text-[#D97706]" />
                        {match.luggage_units} unit (Total {match.combined_luggage_units}/4)
                      </span>
                      <span className="inline-flex items-center gap-1 bg-[#EEF1F3] px-2.5 py-1 rounded-full">
                        <Clock className="w-3 h-3 text-[#4F46E5]" />
                        {formatTimeIST(match.arrival_time)} • {match.overlap_minutes}m overlap
                      </span>
                      <span className="inline-flex items-center gap-1 bg-[#EEF1F3] px-2.5 py-1 rounded-full">
                        <Navigation className="w-3 h-3 text-[#0D9488]" />+
                        {match.detour_km.toFixed(2)} km detour
                      </span>
                    </div>

                    {/* Highlighted Solo vs Shared Fare Comparison */}
                    <div className="bg-gradient-to-r from-[#FEF3C7]/85 via-amber-50 to-[#CCFBF1]/80 border border-amber-200/80 rounded-xl p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-headline font-bold text-amber-900 uppercase tracking-wide">
                          Distance-Weighted Fare Split
                        </p>
                        <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                          <span className="text-xs text-slate-500 line-through">
                            Solo ₹{Math.round(match.fare.solo_fare_inr)}
                          </span>
                          <span className="text-lg font-headline font-extrabold text-[#00675E]">
                            Shared ₹{Math.round(match.fare.shared_fare_inr)}
                          </span>
                        </div>
                      </div>

                      <div className="text-right tabular-nums">
                        <span className="inline-flex items-center gap-1 bg-[#0D9488] text-white text-xs font-headline font-extrabold px-2.5 py-1 rounded-full shadow-sm">
                          <TrendingDown className="w-3.5 h-3.5" />
                          Save {match.fare.savings_percent}%
                        </span>
                        <p className="text-[11px] font-semibold text-emerald-800 mt-1">
                          You save ₹{Math.round(match.fare.savings_inr)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(joiningMatchId)}
                      onClick={(e) => {
                        e.stopPropagation()
                        onJoinMatch(match)
                      }}
                      className="w-full bg-[#0D9488] hover:bg-[#00675E] disabled:opacity-60 text-white font-headline font-bold text-sm py-2.5 rounded-xl shadow-sm flex items-center justify-center gap-1.5 transition"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {isJoining ? 'Confirming Seat...' : 'Join Shared Ride & Open Lobby'}
                      </span>
                    </button>
                  </article>
                )
              })}
            </div>
          ) : (
            <section className="bg-white rounded-2xl p-5 shadow-sm border border-amber-200 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
                  <Car className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-headline font-bold text-sm text-slate-900">
                    No Corridor Matches Right Now
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {matchResponse?.message ||
                      'No co-passengers matched within ±window, luggage <= 4, and <= 2.5 km detour.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onBackToSetup}
                className="w-full bg-[#4F46E5] hover:bg-[#3D30D4] text-white font-headline font-bold text-xs py-2.5 rounded-xl transition"
              >
                Adjust Arrival Window or Drop Pin
              </button>
            </section>
          )}

          {/* Private Ride Fallback Card (only shown in Shared Mode) */}
          <section className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#4F46E5] flex items-center justify-center shrink-0">
                <Car className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-headline font-bold text-xs text-slate-900">
                  Private Ride Fallback
                </h4>
                <p className="text-[11px] text-slate-500">
                  Prefer a dedicated cab? Switch to Private Mode immediately.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isLoadingPrivate}
              onClick={onSwitchPrivate}
              className="shrink-0 px-3 py-2 rounded-xl bg-[#EEF1F3] hover:bg-slate-200 disabled:opacity-60 text-xs font-headline font-bold text-slate-800 transition"
            >
              {isLoadingPrivate ? 'Loading...' : 'Go Private'}
            </button>
          </section>
        </>
      )}
    </div>
  )
}
