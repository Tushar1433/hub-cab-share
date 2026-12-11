import { useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  CheckCircle2,
  Clock,
  Crosshair,
  Info,
  MapPin,
  PlaneLanding,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Bus,
  User,
  Users,
  Car,
  Phone,
  Zap,
} from 'lucide-react'
import { reverseGeocode } from '../api'
import HubMap from './HubMap'
import PlaceAutocomplete from './PlaceAutocomplete'

const HUB_ICONS = {
  airport: PlaneLanding,
  railway: TrainFront,
  bus: Bus,
}

export default function SetupScreen({
  loginForm,
  setLoginForm,
  authUser,
  isLoggingIn,
  loginStatusMsg,
  onDemoLogin,
  hubs,
  localities,
  rideForm,
  setRideForm,
  isSubmittingRide,
  errorMsg,
  onSubmitRide,
}) {
  const [isReversingPin, setIsReversingPin] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const [dropSubtitle, setDropSubtitle] = useState('Central-East, Raipur')
  const [showMapPicker, setShowMapPicker] = useState(true)

  const seededHub = hubs.find((h) => h.id === rideForm.hubId) || hubs[0] || null
  const activePickupHub =
    rideForm.useCustomPickup && rideForm.customPickup
      ? {
          id: 'custom_pickup',
          name: rideForm.customPickup.name,
          code: 'PICKUP',
          hub_type: 'bus',
          lat: rideForm.customPickup.lat,
          lng: rideForm.customPickup.lng,
        }
      : seededHub
  const HubIcon = HUB_ICONS[activePickupHub?.hub_type] || PlaneLanding
  const isFemaleProfile = loginForm.gender === 'female'

  const handleGenderChange = (gender) => {
    setLoginForm((prev) => ({ ...prev, gender }))
    if (gender !== 'female' && rideForm.womenOnly) {
      setRideForm((prev) => ({ ...prev, womenOnly: false }))
    }
  }

  const handleMapPin = async ({ lat, lng }) => {
    setGpsError('')
    setIsReversingPin(true)
    setRideForm((prev) => ({
      ...prev,
      localityId: 'custom',
      dropLocation: {
        lat,
        lng,
        name: `Resolving (${lat.toFixed(4)}, ${lng.toFixed(4)})...`,
      },
    }))

    try {
      const rev = await reverseGeocode(lat, lng)
      setDropSubtitle(rev.subtitle)
      setRideForm((prev) => ({
        ...prev,
        localityId: 'custom',
        dropLocation: {
          lat: rev.lat,
          lng: rev.lng,
          name: rev.name,
        },
      }))
    } catch {
      setDropSubtitle('Custom Map Location, India')
      setRideForm((prev) => ({
        ...prev,
        localityId: 'custom',
        dropLocation: {
          lat,
          lng,
          name: `Pinned Drop (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        },
      }))
    } finally {
      setIsReversingPin(false)
    }
  }

  const handleUseCurrentGps = () => {
    setGpsError('')
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser.')
      return
    }
    setIsReversingPin(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleMapPin({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        })
      },
      (err) => {
        setIsReversingPin(false)
        setGpsError(err.message || 'Unable to access GPS location.')
      },
      { enableHighAccuracy: true, timeout: 6000 }
    )
  }

  const applyPreset = (preset) => {
    if (preset === 'kavya') {
      setLoginForm({
        name: 'Kavya Sharma',
        gender: 'female',
        phone: '+91-9826100199',
        verified: true,
      })
    } else {
      setLoginForm({
        name: 'Arjun Mehta',
        gender: 'male',
        phone: '+91-9826100198',
        verified: true,
      })
      setRideForm((prev) => ({ ...prev, womenOnly: false }))
    }
  }

  return (
    <div className="space-y-4">
      {/* Screen 1A: Quick Demo Login */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#E0E7FF] text-[#4F46E5] flex items-center justify-center">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-headline font-bold text-base text-slate-900">
                Quick Demo Login
              </h1>
              <p className="text-[11px] text-slate-500">Instant profile for safety &amp; matching</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => applyPreset('kavya')}
              className="text-[11px] font-headline font-bold px-2.5 py-1 rounded-full bg-teal-50 text-[#0D9488] hover:bg-teal-100 transition"
            >
              Kavya (F)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('arjun')}
              className="text-[11px] font-headline font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-[#4F46E5] hover:bg-indigo-100 transition"
            >
              Arjun (M)
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-headline font-semibold text-slate-600" htmlFor="demo-name">
            Full Name
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="demo-name"
              type="text"
              value={loginForm.name}
              onChange={(e) => setLoginForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Ananya Verma"
              className="w-full pl-9 pr-3 py-2.5 bg-[#EEF1F3] border border-slate-200 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D9488] focus:bg-white transition"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-headline font-semibold text-slate-600">Gender</span>
          <div className="grid grid-cols-3 gap-2">
            {[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'other', label: 'Other' },
            ].map((option) => {
              const active = loginForm.gender === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleGenderChange(option.value)}
                  className={`py-2 px-3 rounded-xl text-xs font-headline font-bold transition-all ${
                    active
                      ? 'bg-[#0D9488] text-white shadow-sm'
                      : 'bg-[#EEF1F3] text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-7 space-y-1.5">
            <label className="block text-xs font-headline font-semibold text-slate-600" htmlFor="demo-phone">
              Phone Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="demo-phone"
                type="tel"
                value={loginForm.phone}
                onChange={(e) => setLoginForm((prev) => ({ ...prev, phone: e.target.value }))}
                className="w-full pl-9 pr-3 py-2.5 bg-[#EEF1F3] border border-slate-200 rounded-xl text-sm font-medium tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D9488] focus:bg-white transition"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLoginForm((prev) => ({ ...prev, verified: !prev.verified }))}
            className={`sm:col-span-5 flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-headline font-bold transition ${
              loginForm.verified
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-[#EEF1F3] border-slate-200 text-slate-600'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <BadgeCheck className={`w-4 h-4 ${loginForm.verified ? 'text-emerald-600' : 'text-slate-400'}`} />
              Verified
            </span>
            <span
              className={`w-8 h-4 rounded-full relative transition-colors ${
                loginForm.verified ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                  loginForm.verified ? 'left-4' : 'left-0.5'
                }`}
              />
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onDemoLogin}
          disabled={isLoggingIn}
          className="w-full bg-[#0D9488] hover:bg-[#00675E] disabled:opacity-60 text-white font-headline font-bold text-sm py-3 rounded-xl shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{isLoggingIn ? 'Signing in...' : 'Instant Demo Login'}</span>
        </button>

        {(authUser || loginStatusMsg) && (
          <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl text-xs font-medium">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {loginStatusMsg || `Logged in as ${authUser.name} (${authUser.gender})`}
              </span>
            </span>
            {authUser?.verified && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                ID Verified
              </span>
            )}
          </div>
        )}
      </section>

      {/* Screen 1B: Hub Ride Setup */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#CCFBF1] text-[#00675E] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-headline font-bold text-base text-slate-900">Hub Ride Setup</h2>
              <p className="text-[11px] text-slate-500">Pick transit hub &amp; drop locality</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-headline font-bold bg-[#FEF3C7] text-[#92400E] px-2.5 py-1 rounded-full">
            Save up to 50%
          </span>
        </div>

        {/* Transit Hub Selector or Custom Pickup Search */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-headline font-semibold text-slate-600" htmlFor="transit-hub">
              {rideForm.useCustomPickup ? 'Custom Pickup Location' : 'Transit Hub (Pickup)'}
            </label>
            <button
              type="button"
              onClick={() =>
                setRideForm((prev) => ({
                  ...prev,
                  useCustomPickup: !prev.useCustomPickup,
                }))
              }
              className={`text-[11px] font-headline font-bold px-2.5 py-0.5 rounded-full transition ${
                rideForm.useCustomPickup
                  ? 'bg-[#4F46E5] text-white'
                  : 'bg-[#EEF1F3] text-slate-600 hover:bg-slate-200'
              }`}
            >
              {rideForm.useCustomPickup ? 'Use Transit Hub List' : '+ Custom Pickup'}
            </button>
          </div>

          {rideForm.useCustomPickup ? (
            <PlaceAutocomplete
              id="custom-pickup-search"
              placeholder="Search any railway station, airport, or landmark..."
              valueName={rideForm.customPickup?.name || ''}
              quickSuggestions={hubs.map((h) => ({
                name: h.name,
                zone: h.hub_type.toUpperCase(),
                city: h.city,
                lat: h.lat,
                lng: h.lng,
              }))}
              biasLat={seededHub?.lat}
              biasLon={seededHub?.lng}
              accentColor="#4F46E5"
              onSelect={(place) =>
                setRideForm((prev) => ({
                  ...prev,
                  customPickup: { lat: place.lat, lng: place.lng, name: place.name },
                }))
              }
              onClear={() =>
                setRideForm((prev) => ({
                  ...prev,
                  customPickup: null,
                }))
              }
            />
          ) : (
            <div className="relative">
              <HubIcon className="w-4 h-4 text-[#4F46E5] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="transit-hub"
                value={rideForm.hubId}
                onChange={(e) => setRideForm((prev) => ({ ...prev, hubId: e.target.value }))}
                className="w-full pl-9 pr-4 py-2.5 bg-[#EEF1F3] border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5] focus:bg-white transition"
              >
                {hubs.map((hub) => (
                  <option key={hub.id} value={hub.id}>
                    {hub.name} ({hub.code})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Rapido-style Drop Search + Interactive Map Picker & GPS */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-headline font-semibold text-slate-600" htmlFor="drop-search">
              Drop Location (Anywhere in India)
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUseCurrentGps}
                className="inline-flex items-center gap-1 text-[11px] font-headline font-bold px-2 py-0.5 rounded-full bg-teal-50 text-[#0D9488] hover:bg-teal-100 transition"
              >
                <Crosshair className="w-3 h-3" />
                Use Current GPS
              </button>
              <button
                type="button"
                onClick={() => setShowMapPicker((prev) => !prev)}
                className="text-[11px] font-headline font-bold px-2 py-0.5 rounded-full bg-[#EEF1F3] text-slate-600 hover:bg-slate-200 transition"
              >
                {showMapPicker ? 'Hide Map' : 'Pick on Map'}
              </button>
            </div>
          </div>

          <PlaceAutocomplete
            id="drop-search"
            placeholder="Search any area, mall, hospital, or street..."
            valueName={rideForm.dropLocation.name}
            quickSuggestions={localities}
            biasLat={activePickupHub?.lat}
            biasLon={activePickupHub?.lng}
            accentColor="#0D9488"
            onSelect={(place) => {
              setDropSubtitle(place.subtitle)
              setRideForm((prev) => ({
                ...prev,
                localityId: place.source === 'seeded' ? place.name : 'custom',
                dropLocation: {
                  lat: place.lat,
                  lng: place.lng,
                  name: place.name,
                },
              }))
            }}
            onClear={() => setDropSubtitle('')}
          />

          {gpsError && (
            <p className="text-[11px] text-rose-600 font-medium">{gpsError}</p>
          )}

          {showMapPicker && (
            <HubMap
              hub={activePickupHub}
              userDrop={rideForm.dropLocation}
              interactivePin
              onPinChange={handleMapPin}
              heightClass="h-44"
              overlayBadge={
                <div className="bg-white/95 backdrop-blur-sm border border-slate-200 px-2.5 py-1 rounded-lg shadow-sm text-[11px] font-headline font-bold text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#4F46E5]" />
                  <span>
                    {isReversingPin ? 'Resolving address...' : 'Tap map or drag pin to set drop'}
                  </span>
                </div>
              }
            />
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
            <span className="truncate">
              {dropSubtitle ? `${dropSubtitle} • ` : ''}
              {rideForm.dropLocation.lat.toFixed(4)}, {rideForm.dropLocation.lng.toFixed(4)}
            </span>
            <span className="shrink-0 text-[10px] text-slate-400">
              © OpenStreetMap contributors
            </span>
          </div>
        </div>

        {/* Arrival Time + Window Chips */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-headline font-semibold text-slate-600" htmlFor="arrival-time">
              Arrival Time &amp; Flex Window
            </label>
            <span className="text-[11px] font-semibold text-[#4F46E5] tabular-nums">
              Window: ±{rideForm.windowMinutes}m
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[155px]">
              <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="arrival-time"
                type="datetime-local"
                value={rideForm.arrivalLocal}
                onChange={(e) => setRideForm((prev) => ({ ...prev, arrivalLocal: e.target.value }))}
                className="w-full pl-9 pr-2 py-2 bg-[#EEF1F3] border border-slate-200 rounded-xl text-xs font-semibold tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5] focus:bg-white transition"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {[15, 30].map((mins) => {
                const active = rideForm.windowMinutes === mins
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setRideForm((prev) => ({ ...prev, windowMinutes: mins }))}
                    className={`px-3 py-2 rounded-xl text-xs font-headline font-bold tabular-nums transition ${
                      active
                        ? 'bg-[#4F46E5] text-white shadow-sm'
                        : 'bg-[#EEF1F3] text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    ±{mins}m
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Luggage Units (1-3) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-headline font-semibold text-slate-600">Luggage Units</span>
            <span className="text-[11px] text-slate-500">Shared cab max 4 units total</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((units) => {
              const active = rideForm.luggageUnits === units
              return (
                <button
                  key={units}
                  type="button"
                  onClick={() => setRideForm((prev) => ({ ...prev, luggageUnits: units }))}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-headline font-bold tabular-nums border transition ${
                    active
                      ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                      : 'bg-[#EEF1F3] border-slate-200 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Briefcase className={`w-3.5 h-3.5 ${active ? 'text-[#D97706]' : 'text-slate-400'}`} />
                  <span>
                    {units} {units === 1 ? 'Unit' : 'Units'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Women-Only Toggle (Validated for Female Profile) */}
        <div
          className={`flex items-center justify-between px-3.5 py-3 rounded-xl border transition ${
            isFemaleProfile
              ? 'bg-indigo-50/70 border-indigo-200'
              : 'bg-slate-50 border-slate-200 opacity-80'
          }`}
        >
          <div className="flex items-center gap-2.5 pr-2">
            <div className="w-8 h-8 rounded-lg bg-[#4F46E5] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-headline font-bold text-slate-900">Women-Only Cab</span>
                <span className="text-[10px] font-headline font-bold bg-[#CCFBF1] text-[#005951] px-2 py-0.5 rounded-full">
                  Female-Verified
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {isFemaleProfile
                  ? 'Match strictly with verified female co-passengers'
                  : 'Select Female gender above to enable Women-Only mode'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={rideForm.womenOnly}
            disabled={!isFemaleProfile}
            onClick={() =>
              isFemaleProfile &&
              setRideForm((prev) => ({ ...prev, womenOnly: !prev.womenOnly }))
            }
            className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors ${
              !isFemaleProfile
                ? 'bg-slate-300 cursor-not-allowed'
                : rideForm.womenOnly
                  ? 'bg-[#4F46E5] cursor-pointer'
                  : 'bg-slate-300 cursor-pointer'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                rideForm.womenOnly ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Shared vs Private Switch */}
        <div className="bg-[#EEF1F3] p-1 rounded-xl grid grid-cols-2 gap-1 border border-slate-200">
          <button
            type="button"
            onClick={() => setRideForm((prev) => ({ ...prev, rideMode: 'shared' }))}
            className={`py-2.5 px-3 rounded-lg text-xs font-headline font-bold flex items-center justify-center gap-1.5 transition ${
              rideForm.rideMode === 'shared'
                ? 'bg-white text-[#0D9488] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Shared Cab</span>
          </button>
          <button
            type="button"
            onClick={() => setRideForm((prev) => ({ ...prev, rideMode: 'private' }))}
            className={`py-2.5 px-3 rounded-lg text-xs font-headline font-bold flex items-center justify-center gap-1.5 transition ${
              rideForm.rideMode === 'private'
                ? 'bg-white text-[#4F46E5] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>Private Cab</span>
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2.5 rounded-xl text-xs font-medium">
            <Info className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onSubmitRide}
          disabled={isSubmittingRide}
          className="w-full bg-[#0D9488] hover:bg-[#00675E] disabled:opacity-60 text-white font-headline font-bold text-sm py-3.5 rounded-xl shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
        >
          <span>
            {isSubmittingRide
              ? 'Finding Corridor Matches...'
              : rideForm.rideMode === 'private'
                ? 'Check Private Cab Estimate'
                : 'Find Co-Passengers & Fair Split'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  )
}
