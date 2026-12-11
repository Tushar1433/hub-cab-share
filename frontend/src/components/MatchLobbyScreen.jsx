import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  CarFront,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  MessageCircle,
  Radio,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import {
  INDIAN_PLATE_REGEX,
  dedupeRouteStops,
  formatTimeIST,
  getLobbyWebSocketUrl,
  logGroupVehicle,
  verifyMeetupPin,
} from '../api'
import CabPlateBadge from './CabPlateBadge'

const QUICK_REPLIES = [
  'At Gate 2 pillar B',
  'White Dzire outside',
  '5 mins away',
]

function isLightHex(hex = '#00D4AA') {
  return hex.toUpperCase() === '#00D4AA' || hex.toUpperCase() === '#FFB703'
}

export default function MatchLobbyScreen({
  hub,
  activeRequest,
  joinedMatch,
  joinedGroup = null,
  authToken = '',
  onGroupUpdated = null,
  onBackToMatches,
  onOpenSafety,
}) {
  const groupId = joinedGroup?.group_id || joinedMatch.group_id || `grp_${joinedMatch.matched_request_id}`
  const selfUserId = activeRequest.passenger.user_id
  const selfName = activeRequest.passenger.name

  const [wsConnected, setWsConnected] = useState(false)
  const [userReady, setUserReady] = useState(false)
  const [onlineUsers, setOnlineUsers] = useState([])
  const [groupInfo, setGroupInfo] = useState(joinedGroup)
  const [copiedUpi, setCopiedUpi] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [messages, setMessages] = useState([])

  // Feature 1: Color Beacon + Wake Lock
  const [beaconOpen, setBeaconOpen] = useState(false)
  const wakeLockRef = useRef(null)

  // Feature 2: 4-Digit Meetup PIN
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState('')
  const [isVerifyingPin, setIsVerifyingPin] = useState(false)

  // Feature 3: Cab License Plate Logger
  const [plateInput, setPlateInput] = useState(joinedGroup?.vehicle_info?.plate_number || '')
  const [cabNoteInput, setCabNoteInput] = useState(joinedGroup?.vehicle_info?.cab_note || '')
  const [plateError, setPlateError] = useState('')
  const [plateSavedMsg, setPlateSavedMsg] = useState('')
  const [isSavingPlate, setIsSavingPlate] = useState(false)

  const wsRef = useRef(null)

  const updateGroupState = (updater) => {
    setGroupInfo(updater)
  }

  useEffect(() => {
    if (groupInfo && onGroupUpdated) {
      onGroupUpdated(groupInfo)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupInfo])

  useEffect(() => {
    const wsUrl = getLobbyWebSocketUrl(groupId, selfUserId, selfName)
    const ws = new WebSocket(wsUrl)
    wsRef.current = ws

    ws.onopen = () => {
      setWsConnected(true)
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        if (data.type === 'room_snapshot') {
          setOnlineUsers(data.online_users || [])
          if (data.group) {
            updateGroupState(data.group)
            if (data.group.vehicle_info?.plate_number) {
              setPlateInput(data.group.vehicle_info.plate_number)
              setCabNoteInput(data.group.vehicle_info.cab_note || '')
            }
          }
          if (Array.isArray(data.chat_history)) {
            setMessages(data.chat_history)
          }
          const selfOnline = (data.online_users || []).find((u) => u.user_id === selfUserId)
          if (selfOnline) setUserReady(Boolean(selfOnline.ready_at_gate))
        } else if (data.type === 'member_joined' || data.type === 'member_left') {
          if (Array.isArray(data.online_users)) {
            setOnlineUsers(data.online_users)
          }
          if (typeof data.seats_taken === 'number') {
            updateGroupState((prev) =>
              prev ? { ...prev, seats_taken: data.seats_taken, max_seats: data.max_seats } : prev
            )
          }
        } else if (data.type === 'status_updated') {
          if (Array.isArray(data.online_users)) {
            setOnlineUsers(data.online_users)
          }
          if (data.user_id === selfUserId) {
            setUserReady(Boolean(data.ready_at_gate))
          }
        } else if (data.type === 'chat_message' && data.message) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === data.message.id)) return prev
            return [...prev, data.message]
          })
        } else if (data.type === 'meetup_verified') {
          updateGroupState((prev) =>
            prev ? { ...prev, meetup_status: data.meetup_status || 'boarded' } : prev
          )
        } else if (data.type === 'vehicle_logged' && data.vehicle_info) {
          updateGroupState((prev) =>
            prev ? { ...prev, vehicle_info: data.vehicle_info } : prev
          )
          setPlateInput(data.vehicle_info.plate_number || '')
          setCabNoteInput(data.vehicle_info.cab_note || '')
        }
      } catch {
        // ignore malformed WS frames
      }
    }

    ws.onclose = () => {
      setWsConnected(false)
    }

    ws.onerror = () => {
      setWsConnected(false)
    }

    return () => {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close()
      }
      wsRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, selfUserId, selfName])

  // Screen Wake Lock lifecycle for Color Beacon
  useEffect(() => {
    if (!beaconOpen) return

    let active = true
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && navigator.wakeLock?.request) {
          const sentinel = await navigator.wakeLock.request('screen')
          if (active) {
            wakeLockRef.current = sentinel
          } else {
            await sentinel.release()
          }
        }
      } catch {
        // Wake Lock API unsupported or blocked in browser context
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && active) {
        requestWakeLock()
      }
    }

    requestWakeLock()
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      active = false
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {})
        wakeLockRef.current = null
      }
    }
  }, [beaconOpen])

  const beacon = groupInfo?.beacon || { name: 'Neon Teal', hex: '#00D4AA' }
  const meetupPin = groupInfo?.meetup_pin || '----'
  const meetupStatus = groupInfo?.meetup_status || 'waiting'
  const isBoarded = meetupStatus === 'boarded'
  const vehicleInfo = groupInfo?.vehicle_info || null

  const myShare = Math.round(joinedMatch.fare.shared_fare_inr)
  const partnerShare = Math.round(joinedMatch.fare.co_passenger_shared_fare_inr)
  const totalFare = Math.round(joinedMatch.fare.total_cab_fare_inr)
  const dropStops = dedupeRouteStops(joinedMatch.drop_order)

  const handleToggleReady = () => {
    const nextReady = !userReady
    setUserReady(nextReady)
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'toggle_ready',
          ready_at_gate: nextReady,
        })
      )
    }
  }

  const handleVerifyPin = async (e) => {
    e.preventDefault()
    setPinError('')
    const cleaned = pinInput.trim()
    if (!/^\d{4}$/.test(cleaned)) {
      setPinError('Enter the 4-digit numeric Meetup PIN.')
      return
    }
    setIsVerifyingPin(true)
    try {
      const resp = await verifyMeetupPin(groupId, cleaned)
      updateGroupState((prev) =>
        prev ? { ...prev, meetup_status: resp.meetup_status } : prev
      )
      setPinInput('')
    } catch (err) {
      setPinError(err.message)
    } finally {
      setIsVerifyingPin(false)
    }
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
      const resp = await logGroupVehicle(
        groupId,
        {
          plate_number: normalized,
          cab_note: cabNoteInput.trim() || null,
          logged_by: selfName,
        },
        authToken
      )
      updateGroupState((prev) =>
        prev ? { ...prev, vehicle_info: resp.vehicle_info } : prev
      )
      setPlateInput(resp.vehicle_info.plate_number || normalized)
      setPlateSavedMsg('Cab plate saved & synced to lobby!')
    } catch (err) {
      setPlateError(err.message)
    } finally {
      setIsSavingPlate(false)
    }
  }

  const sendChatMessage = (text) => {
    const trimmed = text.trim()
    if (!trimmed) return

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat_message',
          text: trimmed,
        })
      )
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `local_${Date.now()}`,
          user_id: selfUserId,
          sender: selfName,
          text: trimmed,
          timestamp: new Date().toISOString(),
        },
      ])
    }
    setChatInput('')
  }

  const handleCopyUpiSplit = async () => {
    const summary = [
      `HubRide UPI Fare Split (${hub?.name || activeRequest.hub_id})`,
      `Group: ${groupId}`,
      `Route: ${dedupeRouteStops([hub?.code || 'Hub', ...dropStops]).join(' -> ')}`,
      `Total Cab Fare: INR ${totalFare}`,
      `- ${activeRequest.passenger.name}: INR ${myShare} (Saved ${joinedMatch.fare.savings_percent}%)`,
      `- ${joinedMatch.passenger.name}: INR ${partnerShare}`,
    ].join('\n')

    try {
      await navigator.clipboard.writeText(summary)
    } catch {
      // clipboard fallback ignored in restricted contexts
    }
    setCopiedUpi(true)
    setTimeout(() => setCopiedUpi(false), 2200)
  }

  const otherOnlineUsers = onlineUsers.filter((u) => u.user_id !== selfUserId)
  const partnerOnline = otherOnlineUsers.find(
    (u) => u.name.toLowerCase() === joinedMatch.passenger.name.toLowerCase()
  )
  const beaconTextDark = isLightHex(beacon.hex)

  return (
    <div className="space-y-4">
      {/* Full-Screen Color Beacon Overlay */}
      {beaconOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Color Beacon"
          style={{ backgroundColor: beacon.hex }}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-between p-6 text-center transition-all ${
            beaconTextDark ? 'text-slate-950' : 'text-white'
          }`}
        >
          <div
            className={`absolute inset-3 rounded-3xl border-4 pointer-events-none animate-pulse ${
              beaconTextDark ? 'border-slate-950/35' : 'border-white/45'
            }`}
          />

          <div className="relative z-10 w-full flex items-center justify-between pt-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-headline font-extrabold uppercase tracking-wider ${
                beaconTextDark ? 'bg-slate-950/15' : 'bg-white/20'
              }`}
            >
              Hold Up to Spot
            </span>
            <button
              type="button"
              onClick={() => setBeaconOpen(false)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-headline font-extrabold shadow-sm ${
                beaconTextDark
                  ? 'bg-slate-950 text-white'
                  : 'bg-white text-slate-950'
              }`}
            >
              <X className="w-4 h-4" />
              Close Beacon
            </button>
          </div>

          <div className="relative z-10 space-y-4 max-w-sm">
            <p className="text-sm font-headline font-bold uppercase tracking-widest opacity-85">
              HubRide Meetup • {beacon.name}
            </p>
            <h2 className="text-5xl font-headline font-extrabold tracking-tight">
              {selfName.split(' ')[0]}
            </h2>
            <p className="text-lg font-headline font-bold">
              {hub?.code || 'Hub'} • Gate 2 Pickup
            </p>
            <div
              className={`inline-block px-5 py-2.5 rounded-2xl text-base font-headline font-extrabold tabular-nums ${
                beaconTextDark ? 'bg-slate-950/15' : 'bg-white/20'
              }`}
            >
              PIN: {meetupPin}
            </div>
          </div>

          <p className="relative z-10 text-xs font-medium opacity-80 pb-2">
            Screen kept bright for co-passenger pickup spotting
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToMatches}
          className="inline-flex items-center gap-1.5 text-xs font-headline font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-full shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All Matches
        </button>

        <span
          className={`inline-flex items-center gap-1.5 text-xs font-headline font-bold px-3 py-1.5 rounded-full ${
            isBoarded
              ? 'bg-emerald-600 text-white shadow-sm'
              : wsConnected
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
          }`}
        >
          {isBoarded ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Boarded • PIN Verified
            </>
          ) : (
            <>
              <Radio className={`w-3.5 h-3.5 ${wsConnected ? 'animate-pulse' : ''}`} />
              {wsConnected ? `Live WS • ${groupId}` : 'Connecting Lobby...'}
            </>
          )}
        </span>
      </div>

      {/* Top Status Header */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-headline font-bold uppercase tracking-wider text-[#0D9488]">
              {isBoarded ? 'Boarded • PIN Verified' : 'Cab Match Confirmed'}{' '}
              {groupInfo ? `• ${groupInfo.seats_taken}/${groupInfo.max_seats} Seats` : ''}
            </p>
            <h1 className="font-headline font-extrabold text-base text-slate-900">
              {hub?.code || 'Hub'} • Gate 2 Pickup
            </h1>
          </div>

          <button
            type="button"
            onClick={handleToggleReady}
            className={`text-xs font-headline font-bold px-3 py-1.5 rounded-xl transition shadow-sm ${
              userReady
                ? 'bg-[#0D9488] text-white hover:bg-[#00675E]'
                : 'bg-[#EEF1F3] text-slate-800 hover:bg-slate-200'
            }`}
          >
            {userReady ? 'Ready at Gate 2 ✓' : 'Mark Ready at Pickup Gate'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-headline font-bold ${
              userReady ? 'bg-[#CCFBF1] text-[#005951]' : 'bg-amber-100 text-amber-800'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {selfName.split(' ')[0]} • {userReady ? 'Ready at Pickup Gate' : 'Heading to Gate'}
          </span>

          {otherOnlineUsers.length > 0 ? (
            otherOnlineUsers.map((peer) => (
              <span
                key={peer.user_id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-headline font-bold ${
                  peer.ready_at_gate
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-[#E0E7FF] text-[#3730A3]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                {peer.name.split(' ')[0]} • {peer.ready_at_gate ? 'Ready at Pickup Gate' : 'Online in Lobby'}
              </span>
            ))
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-headline font-bold bg-[#E0E7FF] text-[#3730A3]">
              <BadgeCheck className="w-3.5 h-3.5" />
              {joinedMatch.passenger.name.split(' ')[0]} •{' '}
              {partnerOnline?.ready_at_gate ? 'Ready at Pickup Gate' : 'ETA 4 min'}
            </span>
          )}
        </div>

        {/* Open Color Beacon CTA */}
        <button
          type="button"
          onClick={() => setBeaconOpen(true)}
          className="w-full bg-slate-900 hover:bg-slate-800 text-white font-headline font-bold text-xs py-2.5 px-3.5 rounded-xl flex items-center justify-between shadow-sm transition"
        >
          <span className="flex items-center gap-2">
            <span
              className="w-3.5 h-3.5 rounded-full border border-white/60 shrink-0"
              style={{ backgroundColor: beacon.hex }}
            />
            <span>Open Color Beacon ({beacon.name})</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-300">
            <Sun className="w-3.5 h-3.5" />
            Hold Up to Spot
          </span>
        </button>
      </section>

      {/* Feature 2: 4-Digit Meetup PIN Card */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#4F46E5]" />
            <h2 className="font-headline font-bold text-sm text-slate-900">4-Digit Meetup PIN</h2>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500">Lobby PIN:</span>
            <span className="px-2.5 py-1 rounded-lg bg-[#E0E7FF] text-[#3730A3] font-mono font-extrabold text-sm tracking-widest tabular-nums">
              {meetupPin}
            </span>
          </div>
        </div>

        {isBoarded ? (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2.5 rounded-xl text-xs font-headline font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Boarded • PIN Verified across lobby! Ready to open your Safety Card.</span>
          </div>
        ) : (
          <form onSubmit={handleVerifyPin} className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="Enter 4-digit PIN"
                className="flex-1 px-3 py-2 bg-[#EEF1F3] border border-slate-200 rounded-xl text-sm font-mono font-bold tracking-widest tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4F46E5] focus:bg-white"
              />
              <button
                type="submit"
                disabled={isVerifyingPin}
                className="px-4 py-2 rounded-xl bg-[#4F46E5] hover:bg-[#3D30D4] disabled:opacity-60 text-white font-headline font-bold text-xs transition shrink-0"
              >
                {isVerifyingPin ? 'Checking...' : 'Verify Meetup PIN'}
              </button>
            </div>
            {pinError && (
              <p className="text-xs text-rose-600 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{pinError}</span>
              </p>
            )}
          </form>
        )}
      </section>

      {/* Feature 3: Cab License Plate Logger */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CarFront className="w-4 h-4 text-[#D97706]" />
            <h2 className="font-headline font-bold text-sm text-slate-900">
              Cab License Plate Logger
            </h2>
          </div>
          <span className="text-[10px] font-headline font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
            RTO Verified Format
          </span>
        </div>

        <CabPlateBadge vehicleInfo={vehicleInfo} />

        <form onSubmit={handleSavePlate} className="space-y-2">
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
            className="w-full bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-slate-950 font-headline font-extrabold text-xs py-2.5 rounded-xl shadow-sm transition"
          >
            {isSavingPlate ? 'Saving Cab Plate...' : 'Save Cab Number Plate'}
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
      </section>

      {/* Drop-Off Order Timeline */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-3.5">
        <h2 className="font-headline font-bold text-sm text-slate-900">Drop-Off Order Timeline</h2>

        <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-indigo-200">
          <div className="relative">
            <span className="absolute -left-6 top-0.5 w-5 h-5 rounded-full bg-[#4F46E5] text-white text-[10px] font-bold flex items-center justify-center">
              1
            </span>
            <p className="text-xs font-headline font-bold text-slate-900">
              {hub?.name || activeRequest.hub_id}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Shared Pickup • {formatTimeIST(activeRequest.arrival_time)}
            </p>
          </div>

          {dropStops.map((stop, idx) => (
            <div key={`${stop}-${idx}`} className="relative">
              <span
                className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center ${
                  idx === 0 ? 'bg-[#0D9488]' : 'bg-[#F59E0B]'
                }`}
              >
                {idx + 2}
              </span>
              <p className="text-xs font-headline font-bold text-slate-900">{stop}</p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {dropStops.length === 1
                  ? `Shared drop for both riders • ${joinedMatch.shared_route_distance_km.toFixed(1)} km`
                  : idx === 0
                    ? 'Drop A (First stop along corridor)'
                    : `Drop B • +${joinedMatch.detour_km.toFixed(2)} km detour • ${joinedMatch.shared_route_distance_km.toFixed(1)} km total`}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* UPI Fare Split Breakdown */}
      <section className="bg-gradient-to-br from-[#EEF2FF] via-white to-[#CCFBF1]/45 rounded-2xl p-5 shadow-sm border border-indigo-200/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#4F46E5]" />
            <h2 className="font-headline font-bold text-sm text-slate-900">
              UPI Fare Split Breakdown
            </h2>
          </div>
          <span className="text-xs font-headline font-extrabold text-slate-900 tabular-nums">
            Total ₹{totalFare}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 tabular-nums">
          <div className="bg-white rounded-xl p-3 border border-slate-200/80">
            <p className="text-[11px] text-slate-500 truncate">{activeRequest.passenger.name}</p>
            <p className="text-lg font-headline font-extrabold text-[#00675E]">₹{myShare}</p>
            <p className="text-[10px] font-bold text-emerald-700">
              Saved ₹{Math.round(joinedMatch.fare.savings_inr)} ({joinedMatch.fare.savings_percent}%)
            </p>
          </div>
          <div className="bg-white rounded-xl p-3 border border-slate-200/80">
            <p className="text-[11px] text-slate-500 truncate">{joinedMatch.passenger.name}</p>
            <p className="text-lg font-headline font-extrabold text-[#4F46E5]">₹{partnerShare}</p>
            <p className="text-[10px] font-medium text-slate-500">
              Solo was ₹{Math.round(joinedMatch.fare.co_passenger_solo_fare_inr)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyUpiSplit}
          className="w-full bg-[#0D9488] hover:bg-[#00675E] text-white font-headline font-bold text-xs py-2.5 rounded-xl shadow-sm flex items-center justify-center gap-2 transition"
        >
          {copiedUpi ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copiedUpi ? 'Copied UPI Split Breakdown!' : 'Copy UPI Split Breakdown'}</span>
        </button>
      </section>

      {/* Pickup Gate Coordination Chat */}
      <section className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#0D9488]" />
            <h2 className="font-headline font-bold text-sm text-slate-900">
              Pickup Gate Coordination Chat
            </h2>
          </div>
          <span className="text-[10px] font-bold text-slate-500 tabular-nums">
            {onlineUsers.length || 1} live
          </span>
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-3">
              Connected to lobby {groupId}. Send a quick pickup update below.
            </p>
          ) : (
            messages.map((msg) => {
              const isSelf = msg.user_id === selfUserId
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs ${
                      isSelf
                        ? 'bg-[#0D9488] text-white rounded-br-sm'
                        : 'bg-[#EEF1F3] text-slate-800 rounded-bl-sm'
                    }`}
                  >
                    <p>{msg.text}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                    {msg.sender.split(' ')[0]} • {formatTimeIST(msg.timestamp) || 'Now'}
                  </span>
                </div>
              )
            })
          )}
        </div>

        {/* Quick Preset Chips */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_REPLIES.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => sendChatMessage(chip)}
              className="text-[11px] font-headline font-semibold bg-[#EEF1F3] hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-full transition"
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            sendChatMessage(chatInput)
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Message co-passenger..."
            className="flex-1 px-3 py-2 bg-[#EEF1F3] border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#0D9488] focus:bg-white"
          />
          <button
            type="submit"
            className="p-2.5 rounded-xl bg-[#4F46E5] hover:bg-[#3D30D4] text-white transition"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Open Trip Safety Summary (Highlighted once Boarded) */}
      <button
        type="button"
        onClick={onOpenSafety}
        className={`w-full font-headline font-bold text-sm py-3.5 rounded-xl shadow-md flex items-center justify-center gap-2 transition ${
          isBoarded
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-4 ring-emerald-200'
            : 'bg-[#4F46E5] hover:bg-[#3D30D4] text-white'
        }`}
      >
        {isBoarded ? <Sparkles className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
        <span>{isBoarded ? 'Open Safety Card (Boarded ✓)' : 'Open Trip Safety Summary'}</span>
      </button>
    </div>
  )
}
