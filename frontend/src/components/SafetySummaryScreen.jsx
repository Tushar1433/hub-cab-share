import { useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Car,
  CarFront,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  PhoneCall,
  Route,
  Share2,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import {
  INDIAN_PLATE_REGEX,
  dedupeRouteStops,
  logGroupVehicle,
  logPrivateVehicle,
  maskPhone,
} from '../api'
import CabPlateBadge from './CabPlateBadge'

export default function SafetySummaryScreen({
  hub,
  activeRequest,
  joinedMatch = null,
  joinedGroup = null,
  confirmedPrivateTrip = null,
  authToken = '',
  onGroupUpdated = null,
  onPrivateVehicleUpdated = null,
  onBackToLobby,
}) {
  const [copied, setCopied] = useState(false)
  const isPrivate = Boolean(confirmedPrivateTrip)

  const vehicleInfo = isPrivate
    ? confirmedPrivateTrip?.vehicle_info || null
    : joinedGroup?.vehicle_info || null

  const [plateInput, setPlateInput] = useState(vehicleInfo?.plate_number || '')
  const [cabNoteInput, setCabNoteInput] = useState(vehicleInfo?.cab_note || '')
  const [plateError, setPlateError] = useState('')
  const [plateSavedMsg, setPlateSavedMsg] = useState('')
  const [isSavingPlate, setIsSavingPlate] = useState(false)

  const tripCode = isPrivate
    ? confirmedPrivateTrip.trip_reference
    : `HR-${activeRequest.id.replace('req_', '').toUpperCase()}`

  const pickupHubText = isPrivate
    ? `${confirmedPrivateTrip.hub_name} • ${confirmedPrivateTrip.pickup_gate}`
    : `${hub?.name || activeRequest.hub_id} • Gate 2`

  const routeSummary = isPrivate
    ? dedupeRouteStops([
        confirmedPrivateTrip.hub_code || hub?.code || 'Hub',
        confirmedPrivateTrip.drop_location.name,
      ]).join(' → ')
    : dedupeRouteStops([hub?.code || 'Hub', ...(joinedMatch?.drop_order || [])]).join(' → ')

  const coPassenger = joinedMatch?.passenger || null
  const maskedPartnerPhone = coPassenger ? maskPhone(coPassenger.phone) : ''
  const isBoarded = !isPrivate && joinedGroup?.meetup_status === 'boarded'

  const vehicleSummaryLines = vehicleInfo?.plate_number
    ? [
        `Cab Number Plate: ${vehicleInfo.plate_number}`,
        ...(vehicleInfo.cab_note ? [`Cab Note: ${vehicleInfo.cab_note}`] : []),
      ]
    : []

  const summaryText = isPrivate
    ? [
        `HubRide Private Trip Safety Summary (#${tripCode})`,
        `Traveller: ${activeRequest.passenger.name}`,
        `Cab Tier: ${confirmedPrivateTrip.selected_option.title} (${confirmedPrivateTrip.selected_option.vehicle_examples})`,
        ...vehicleSummaryLines,
        `Pickup Hub: ${pickupHubText}`,
        `Route: ${routeSummary} (${confirmedPrivateTrip.distance_km.toFixed(1)} km • ${Math.round(confirmedPrivateTrip.duration_min)} min direct)`,
        `Estimated Fare: INR ${Math.round(confirmedPrivateTrip.selected_option.estimated_fare_inr)} (Solo Private Cab)`,
        'Emergency Helpline: 112',
      ].join('\n')
    : [
        `HubRide Trip Safety Summary (#${tripCode})`,
        `Pickup Hub: ${pickupHubText}`,
        ...(isBoarded ? ['Meetup Status: Boarded • PIN Verified'] : []),
        `Traveller: ${activeRequest.passenger.name}`,
        `Co-Passenger: ${coPassenger.name} (${coPassenger.verified ? 'Verified ID' : 'Demo Profile'}, ${maskedPartnerPhone})`,
        joinedMatch.women_only || activeRequest.women_only
          ? 'Safety Mode: Women-Only Verified Cab'
          : 'Safety Mode: Standard Shared Cab',
        ...vehicleSummaryLines,
        `Route: ${routeSummary} (${joinedMatch.shared_route_distance_km.toFixed(1)} km, +${joinedMatch.detour_km.toFixed(2)} km detour)`,
        `Fare Split Paid: INR ${Math.round(joinedMatch.fare.shared_fare_inr)} (Saved ${joinedMatch.fare.savings_percent}%)`,
        'Emergency Helpline: 112',
      ].join('\n')

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText)
    } catch {
      // ignore if clipboard unavailable
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }

  const handleSavePlate = async (e) => {
    e.preventDefault()
    setPlateError('')
    setPlateSavedMsg('')
    const normalized = plateInput.trim().toUpperCase().replace(/\s+/g, ' ')
    if (!INDIAN_PLATE_REGEX.test(normalized)) {
      setPlateError('Use valid Indian plate format (e.g., CG 04 TX 4821).')
      return
    }
    setIsSavingPlate(true)
    try {
      if (isPrivate) {
        const resp = await logPrivateVehicle(
          confirmedPrivateTrip.request_id,
          {
            plate_number: normalized,
            cab_note: cabNoteInput.trim() || null,
            logged_by: activeRequest.passenger.name,
          },
          authToken
        )
        if (onPrivateVehicleUpdated) onPrivateVehicleUpdated(resp.vehicle_info)
        setPlateInput(resp.vehicle_info.plate_number || normalized)
      } else {
        const groupId = joinedGroup?.group_id || joinedMatch.group_id || `grp_${joinedMatch.matched_request_id}`
        const resp = await logGroupVehicle(
          groupId,
          {
            plate_number: normalized,
            cab_note: cabNoteInput.trim() || null,
            logged_by: activeRequest.passenger.name,
          },
          authToken
        )
        if (onGroupUpdated && joinedGroup) {
          onGroupUpdated({ ...joinedGroup, vehicle_info: resp.vehicle_info })
        }
        setPlateInput(resp.vehicle_info.plate_number || normalized)
      }
      setPlateSavedMsg('Cab plate updated on Safety Card!')
    } catch (err) {
      setPlateError(err.message)
    } finally {
      setIsSavingPlate(false)
    }
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(summaryText)}`

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToLobby}
          className="inline-flex items-center gap-1.5 text-xs font-headline font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-full shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {isPrivate ? 'Back to Cab Options' : 'Back to Lobby'}
        </button>

        <span className="inline-flex items-center gap-1.5 text-xs font-headline font-bold bg-emerald-100 text-emerald-800 px-3 py-1.5 rounded-full">
          <PhoneCall className="w-3.5 h-3.5" />
          SOS 112 Ready
        </span>
      </div>

      {/* Header Banner */}
      <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
        <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-headline font-extrabold text-base text-emerald-950">
            Trip Safety Summary
          </h1>
          <p className="text-xs text-emerald-800">
            {isPrivate
              ? 'Confirmed Private Cab • Share trip card with family or friends'
              : isBoarded
                ? 'Boarded • PIN Verified • Share with family or friends'
                : 'Verified Shared Ride • Share with family or friends'}
          </p>
        </div>
      </div>

      {/* Main Shareable Safety Card */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-headline font-bold uppercase tracking-wider text-slate-400">
              Trip Reference
            </span>
            <p className="font-headline font-extrabold text-lg text-slate-900 tabular-nums">
              #{tripCode}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-headline font-bold ${
              isPrivate
                ? 'bg-[#E0E7FF] text-[#3730A3]'
                : isBoarded
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full animate-pulse ${
                isPrivate
                  ? 'bg-[#4F46E5]'
                  : isBoarded
                    ? 'bg-white'
                    : 'bg-emerald-500'
              }`}
            />
            {isPrivate ? 'Private Ride' : isBoarded ? 'Boarded • PIN Verified' : 'Active Ride'}
          </span>
        </div>

        {/* Pickup Hub */}
        <div className="flex items-start gap-2.5">
          <MapPin className="w-4 h-4 text-[#4F46E5] mt-0.5 shrink-0" />
          <div>
            <p className="text-[11px] font-headline font-semibold text-slate-500">Pickup Hub &amp; Gate</p>
            <p className="text-xs font-headline font-bold text-slate-900">{pickupHubText}</p>
          </div>
        </div>

        {/* Private Cab Tier Card vs Co-Passenger Details */}
        {isPrivate ? (
          <div className="bg-[#EEF2FF]/70 border border-indigo-200 rounded-xl p-3.5 space-y-2">
            <p className="text-[11px] font-headline font-bold uppercase tracking-wide text-[#4F46E5]">
              Selected Private Cab Tier
            </p>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#4F46E5] text-white flex items-center justify-center shrink-0">
                  <Car className="w-4 h-4" />
                </div>
                <div>
                  <p className="font-headline font-bold text-sm text-slate-900">
                    {confirmedPrivateTrip.selected_option.title}
                  </p>
                  <p className="text-xs text-slate-600">
                    {confirmedPrivateTrip.selected_option.vehicle_examples}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-headline font-bold bg-white text-slate-700 border border-indigo-200 px-2.5 py-1 rounded-full tabular-nums">
                <Briefcase className="w-3 h-3 text-[#4F46E5]" />
                Up to {confirmedPrivateTrip.selected_option.max_luggage_units} bags
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              {confirmedPrivateTrip.selected_option.pickup_note}
            </p>
          </div>
        ) : (
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3.5 space-y-2">
            <p className="text-[11px] font-headline font-bold uppercase tracking-wide text-slate-500">
              Co-Passenger Details
            </p>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="font-headline font-bold text-sm text-slate-900">
                  {coPassenger.name}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">{maskedPartnerPhone}</p>
              </div>
              <div className="flex items-center gap-1.5">
                {coPassenger.verified && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-headline font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                    <BadgeCheck className="w-3 h-3" />
                    Verified ID
                  </span>
                )}
                {(joinedMatch.women_only || activeRequest.women_only) && (
                  <span className="text-[10px] font-headline font-bold bg-[#E0E7FF] text-[#4F46E5] px-2 py-0.5 rounded-full">
                    Women-Only
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Logged Cab Number Plate Display & Quick Editor */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-headline font-bold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
              <CarFront className="w-3.5 h-3.5 text-[#D97706]" />
              Cab Number Plate
            </span>
          </div>

          <CabPlateBadge vehicleInfo={vehicleInfo} />

          <form onSubmit={handleSavePlate} className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={plateInput}
                onChange={(e) => {
                  setPlateInput(e.target.value.toUpperCase())
                  setPlateError('')
                  setPlateSavedMsg('')
                }}
                placeholder="CG 04 TX 4821"
                className="w-full px-3 py-2 bg-[#EEF1F3] border border-slate-200 rounded-xl text-xs font-mono font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-white"
              />
              <input
                type="text"
                value={cabNoteInput}
                onChange={(e) => setCabNoteInput(e.target.value)}
                placeholder="White Dzire • Prepaid Gate 2"
                className="w-full px-3 py-2 bg-[#EEF1F3] border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#F59E0B] focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={isSavingPlate}
              className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-headline font-bold text-xs py-2 rounded-xl transition"
            >
              {isSavingPlate
                ? 'Saving Cab Plate...'
                : vehicleInfo?.plate_number
                  ? 'Update Cab Number Plate'
                  : 'Log Cab Number Plate'}
            </button>
            {plateError && (
              <p className="text-xs text-rose-600 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{plateError}</span>
              </p>
            )}
            {plateSavedMsg && (
              <p className="text-xs text-emerald-700 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{plateSavedMsg}</span>
              </p>
            )}
          </form>
        </div>

        {/* Route & Fare */}
        <div className="space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Route className="w-4 h-4 text-[#0D9488] mt-0.5 shrink-0" />
            <div>
              <p className="text-[11px] font-headline font-semibold text-slate-500">Route Summary</p>
              <p className="text-xs font-headline font-bold text-slate-900 tabular-nums">
                {isPrivate
                  ? `${routeSummary} • ${confirmedPrivateTrip.distance_km.toFixed(1)} km (${Math.round(confirmedPrivateTrip.duration_min)} min direct)`
                  : `${routeSummary} • ${joinedMatch.shared_route_distance_km.toFixed(1)} km (+${joinedMatch.detour_km.toFixed(2)} km detour)`}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Wallet className="w-4 h-4 text-[#F59E0B] mt-0.5 shrink-0" />
            <div>
              <p className="text-[11px] font-headline font-semibold text-slate-500">
                {isPrivate ? 'Estimated Fare' : 'Fare Split'}
              </p>
              <p className="text-xs font-headline font-bold text-slate-900 tabular-nums">
                {isPrivate
                  ? `₹${Math.round(confirmedPrivateTrip.selected_option.estimated_fare_inr)} • Solo Private Cab`
                  : `₹${Math.round(joinedMatch.fare.shared_fare_inr)} your share • Saved ₹${Math.round(joinedMatch.fare.savings_inr)} (${joinedMatch.fare.savings_percent}%)`}
              </p>
            </div>
          </div>
        </div>

        {/* Live Status */}
        <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 px-3 py-2.5 rounded-xl text-xs font-headline font-bold text-emerald-900">
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Active • SOS Helpline 112 Ready
          </span>
          <a
            href="tel:112"
            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 transition"
          >
            SOS 112
          </a>
        </div>
      </section>

      {/* Bottom Share Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={handleCopy}
          className="w-full bg-[#4F46E5] hover:bg-[#3D30D4] text-white font-headline font-bold text-sm py-3.5 rounded-xl shadow-sm flex items-center justify-center gap-2 transition"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? 'Summary Copied!' : 'Copy Safety Summary'}</span>
        </button>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full bg-[#0D9488] hover:bg-[#00675E] text-white font-headline font-bold text-sm py-3.5 rounded-xl shadow-sm flex items-center justify-center gap-2 transition"
        >
          <Share2 className="w-4 h-4" />
          <span>Share via WhatsApp</span>
        </a>
      </div>
    </div>
  )
}
