import { useEffect, useState } from 'react'
import {
  confirmPrivateRide,
  createRideRequest,
  demoLogin,
  fetchHealth,
  fetchHubs,
  fetchLocalities,
  fetchPrivateOptions,
  findMatches,
  joinMatchGroup,
} from './api'
import HeaderBar from './components/HeaderBar'
import SetupScreen from './components/SetupScreen'
import MatchResultsScreen from './components/MatchResultsScreen'
import MatchLobbyScreen from './components/MatchLobbyScreen'
import SafetySummaryScreen from './components/SafetySummaryScreen'

function toLocalDateTimeInput(offsetMinutes = 18) {
  const dt = new Date(Date.now() + offsetMinutes * 60 * 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
    dt.getHours()
  )}:${pad(dt.getMinutes())}`
}

export default function App() {
  const [activeStep, setActiveStep] = useState('setup')
  const [backendHealth, setBackendHealth] = useState(null)
  const [hubs, setHubs] = useState([])
  const [localities, setLocalities] = useState([])

  const [loginForm, setLoginForm] = useState({
    name: 'Kavya Sharma',
    gender: 'female',
    phone: '+91-9826100199',
    verified: true,
  })
  const [authToken, setAuthToken] = useState('')
  const [authUser, setAuthUser] = useState(null)
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [loginStatusMsg, setLoginStatusMsg] = useState('')

  const [rideForm, setRideForm] = useState({
    hubId: 'hub_rpr_airport',
    useCustomPickup: false,
    customPickup: null,
    localityId: 'loc_telibandha',
    dropLocation: {
      lat: 21.2414,
      lng: 81.6584,
      name: 'Telibandha / Marine Drive',
    },
    arrivalLocal: toLocalDateTimeInput(18),
    windowMinutes: 30,
    luggageUnits: 1,
    womenOnly: true,
    rideMode: 'shared',
  })

  const [isSubmittingRide, setIsSubmittingRide] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const [activeRequest, setActiveRequest] = useState(null)
  const [matchResponse, setMatchResponse] = useState(null)
  const [selectedMatchId, setSelectedMatchId] = useState(null)
  const [joinedMatch, setJoinedMatch] = useState(null)
  const [joinedGroup, setJoinedGroup] = useState(null)
  const [joiningMatchId, setJoiningMatchId] = useState(null)
  const [joinError, setJoinError] = useState('')

  const [privateOptions, setPrivateOptions] = useState(null)
  const [selectedPrivateOptionId, setSelectedPrivateOptionId] = useState('comfort_sedan')
  const [confirmedPrivateTrip, setConfirmedPrivateTrip] = useState(null)
  const [isLoadingPrivate, setIsLoadingPrivate] = useState(false)
  const [isConfirmingPrivate, setIsConfirmingPrivate] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      try {
        const [healthData, hubList, localityList] = await Promise.all([
          fetchHealth(),
          fetchHubs(),
          fetchLocalities(),
        ])
        if (cancelled) return
        setBackendHealth(healthData)
        setHubs(hubList)
        setLocalities(localityList)

        if (hubList.length > 0) {
          setRideForm((prev) => ({
            ...prev,
            hubId: hubList.some((h) => h.id === prev.hubId) ? prev.hubId : hubList[0].id,
          }))
        }
        if (localityList.length > 0) {
          const defaultLoc =
            localityList.find((l) => l.id === 'loc_telibandha') || localityList[0]
          setRideForm((prev) => ({
            ...prev,
            localityId: defaultLoc.id,
            dropLocation: {
              lat: defaultLoc.lat,
              lng: defaultLoc.lng,
              name: defaultLoc.name,
            },
          }))
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            `Cannot reach FastAPI backend at http://127.0.0.1:8000 (${err.message}).`
          )
        }
      }
    }

    bootstrap()
    return () => {
      cancelled = true
    }
  }, [])

  const handleDemoLogin = async () => {
    setErrorMsg('')
    setIsLoggingIn(true)
    try {
      const auth = await demoLogin({
        name: loginForm.name.trim() || 'Demo Traveller',
        gender: loginForm.gender,
        phone: loginForm.phone.trim() || '+91-9826100199',
        verified: loginForm.verified,
        role: 'passenger',
      })
      setAuthToken(auth.access_token)
      setAuthUser(auth.user)
      setLoginStatusMsg(`Signed in as ${auth.user.name} (${auth.user.gender})`)
      return auth
    } catch (err) {
      setErrorMsg(err.message)
      return null
    } finally {
      setIsLoggingIn(false)
    }
  }

  const pickRecommendedOptionId = (privData) => {
    const rec = privData?.options?.find((opt) => opt.recommended)
    return rec?.option_id || privData?.options?.[0]?.option_id || 'comfort_sedan'
  }

  const runRideSubmission = async (overrideMode = null) => {
    setErrorMsg('')
    setJoinError('')
    const effectiveMode = overrideMode || rideForm.rideMode

    if (rideForm.womenOnly && loginForm.gender !== 'female' && effectiveMode === 'shared') {
      setErrorMsg('Women-Only mode requires a Female profile.')
      return
    }
    if (rideForm.useCustomPickup && !rideForm.customPickup) {
      setErrorMsg('Please search and select a custom pickup location.')
      return
    }

    setIsSubmittingRide(true)
    try {
      let token = authToken
      if (
        !token ||
        !authUser ||
        authUser.name !== loginForm.name.trim() ||
        authUser.gender !== loginForm.gender ||
        authUser.verified !== loginForm.verified
      ) {
        const auth = await handleDemoLogin()
        if (!auth) {
          setIsSubmittingRide(false)
          return
        }
        token = auth.access_token
      }

      const arrivalIso = rideForm.arrivalLocal
        ? new Date(rideForm.arrivalLocal).toISOString()
        : new Date(Date.now() + 18 * 60 * 1000).toISOString()

      const created = await createRideRequest(
        {
          hub_id: rideForm.useCustomPickup ? null : rideForm.hubId,
          custom_pickup: rideForm.useCustomPickup ? rideForm.customPickup : null,
          drop_location: rideForm.dropLocation,
          arrival_time: arrivalIso,
          window_minutes: rideForm.windowMinutes,
          luggage_units: rideForm.luggageUnits,
          women_only: effectiveMode === 'shared' ? rideForm.womenOnly : false,
          ride_mode: effectiveMode,
        },
        token
      )

      const matchesData = await findMatches(created.id)
      setActiveRequest(created)
      setMatchResponse(matchesData)
      setSelectedMatchId(matchesData.matches[0]?.matched_request_id || null)
      setJoinedMatch(null)
      setJoinedGroup(null)
      setConfirmedPrivateTrip(null)

      if (effectiveMode === 'private') {
        const privData = matchesData.private_options || (await fetchPrivateOptions(created.id))
        setPrivateOptions(privData)
        setSelectedPrivateOptionId(pickRecommendedOptionId(privData))
      } else {
        setPrivateOptions(null)
      }

      setActiveStep('matches')
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setIsSubmittingRide(false)
    }
  }

  const handleGoPrivate = async () => {
    if (!activeRequest) return
    setJoinError('')
    setIsLoadingPrivate(true)
    try {
      const privData = await fetchPrivateOptions(activeRequest.id)
      setRideForm((prev) => ({ ...prev, rideMode: 'private' }))
      setActiveRequest((prev) => (prev ? { ...prev, ride_mode: 'private' } : prev))
      setMatchResponse((prev) =>
        prev
          ? {
              ...prev,
              ride_mode: 'private',
              matches_found: 0,
              matches: [],
              private_options: privData,
            }
          : prev
      )
      setPrivateOptions(privData)
      setSelectedPrivateOptionId(pickRecommendedOptionId(privData))
      setJoinedMatch(null)
      setJoinedGroup(null)
      setConfirmedPrivateTrip(null)
    } catch (err) {
      setJoinError(err.message)
    } finally {
      setIsLoadingPrivate(false)
    }
  }

  const handleSwitchToShared = () => {
    setRideForm((prev) => ({ ...prev, rideMode: 'shared' }))
    runRideSubmission('shared')
  }

  const handleConfirmPrivateRide = async () => {
    if (!activeRequest) return
    setJoinError('')
    setIsConfirmingPrivate(true)
    try {
      const confirmed = await confirmPrivateRide(activeRequest.id, selectedPrivateOptionId)
      setConfirmedPrivateTrip(confirmed)
      setJoinedMatch(null)
      setJoinedGroup(null)
      setActiveStep('safety')
    } catch (err) {
      setJoinError(err.message)
    } finally {
      setIsConfirmingPrivate(false)
    }
  }

  const handleJoinMatch = async (match) => {
    if (!activeRequest) return
    setJoinError('')
    setJoiningMatchId(match.matched_request_id)
    try {
      const groupId = match.group_id || `grp_${match.matched_request_id}`
      const groupResp = await joinMatchGroup(
        groupId,
        {
          request_id: activeRequest.id,
          user_id: activeRequest.passenger.user_id,
          name: activeRequest.passenger.name,
          gender: activeRequest.passenger.gender,
          phone: activeRequest.passenger.phone,
          verified: activeRequest.passenger.verified,
          luggage_units: activeRequest.luggage_units,
          women_only: activeRequest.women_only,
          drop_name: activeRequest.drop_location.name,
        },
        authToken
      )
      setJoinedMatch(match)
      setJoinedGroup(groupResp)
      setConfirmedPrivateTrip(null)
      setActiveStep('lobby')
    } catch (err) {
      setJoinError(err.message)
    } finally {
      setJoiningMatchId(null)
    }
  }

  const currentHub =
    hubs.find((h) => h.id === (activeRequest?.hub_id || rideForm.hubId)) ||
    (rideForm.customPickup
      ? {
          id: activeRequest?.hub_id || 'custom_pickup',
          name: activeRequest?.hub_name || rideForm.customPickup.name,
          code: 'PICKUP',
          hub_type: 'bus',
          lat: rideForm.customPickup.lat,
          lng: rideForm.customPickup.lng,
        }
      : hubs[0])

  return (
    <div className="min-h-screen bg-[#F5F7F9] text-[#1E293B] flex flex-col">
      <HeaderBar
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        authUser={authUser}
        hasRequest={Boolean(activeRequest)}
        hasJoinedMatch={Boolean(joinedMatch)}
        hasSafetyReady={Boolean(joinedMatch || confirmedPrivateTrip)}
        backendHealth={backendHealth}
      />

      <main className="flex-1 w-full max-w-md mx-auto px-4 py-4 pb-10">
        {activeStep === 'setup' && (
          <SetupScreen
            loginForm={loginForm}
            setLoginForm={setLoginForm}
            authUser={authUser}
            isLoggingIn={isLoggingIn}
            loginStatusMsg={loginStatusMsg}
            onDemoLogin={handleDemoLogin}
            hubs={hubs}
            localities={localities}
            rideForm={rideForm}
            setRideForm={setRideForm}
            isSubmittingRide={isSubmittingRide}
            errorMsg={errorMsg}
            onSubmitRide={() => runRideSubmission()}
          />
        )}

        {activeStep === 'matches' && activeRequest && (
          <MatchResultsScreen
            hub={currentHub}
            activeRequest={activeRequest}
            matchResponse={matchResponse}
            selectedMatchId={selectedMatchId}
            onSelectMatchId={setSelectedMatchId}
            onJoinMatch={handleJoinMatch}
            joiningMatchId={joiningMatchId}
            joinError={joinError}
            onSwitchPrivate={handleGoPrivate}
            isLoadingPrivate={isLoadingPrivate}
            privateOptions={privateOptions}
            selectedPrivateOptionId={selectedPrivateOptionId}
            onSelectPrivateOptionId={setSelectedPrivateOptionId}
            onConfirmPrivateRide={handleConfirmPrivateRide}
            isConfirmingPrivate={isConfirmingPrivate}
            onSwitchToShared={handleSwitchToShared}
            isSwitchingToShared={isSubmittingRide}
            onBackToSetup={() => setActiveStep('setup')}
          />
        )}

        {activeStep === 'lobby' && activeRequest && joinedMatch && (
          <MatchLobbyScreen
            hub={currentHub}
            activeRequest={activeRequest}
            joinedMatch={joinedMatch}
            joinedGroup={joinedGroup}
            authToken={authToken}
            onGroupUpdated={setJoinedGroup}
            onBackToMatches={() => setActiveStep('matches')}
            onOpenSafety={() => setActiveStep('safety')}
          />
        )}

        {activeStep === 'safety' && activeRequest && (joinedMatch || confirmedPrivateTrip) && (
          <SafetySummaryScreen
            hub={currentHub}
            activeRequest={activeRequest}
            joinedMatch={joinedMatch}
            joinedGroup={joinedGroup}
            confirmedPrivateTrip={confirmedPrivateTrip}
            authToken={authToken}
            onGroupUpdated={setJoinedGroup}
            onPrivateVehicleUpdated={(vehicleInfo) =>
              setConfirmedPrivateTrip((prev) =>
                prev ? { ...prev, vehicle_info: vehicleInfo } : prev
              )
            }
            onBackToLobby={() =>
              setActiveStep(confirmedPrivateTrip ? 'matches' : 'lobby')
            }
          />
        )}
      </main>
    </div>
  )
}
