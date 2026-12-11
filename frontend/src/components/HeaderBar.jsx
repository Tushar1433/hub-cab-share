import { CarTaxiFront, ShieldCheck, Users, Route, ShieldAlert } from 'lucide-react'

const STEPS = [
  { id: 'setup', label: 'Setup', icon: CarTaxiFront },
  { id: 'matches', label: 'Matches', icon: Route },
  { id: 'lobby', label: 'Lobby', icon: Users },
  { id: 'safety', label: 'Safety', icon: ShieldAlert },
]

export default function HeaderBar({
  activeStep,
  onSelectStep,
  authUser,
  hasRequest,
  hasJoinedMatch,
  hasSafetyReady,
  backendHealth,
}) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-sm">
      <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0D9488] text-white flex items-center justify-center shadow-sm">
            <CarTaxiFront className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-headline font-extrabold text-lg tracking-tight text-[#00675E]">
                HubRide
              </span>
              {backendHealth && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600">
                  {backendHealth.storage_mode}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 leading-none">Hub-Based Smart Cab Share</p>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-headline font-bold shadow-sm ${
            authUser?.verified !== false
              ? 'bg-[#CCFBF1] text-[#005951]'
              : 'bg-amber-100 text-amber-800'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span className="max-w-[120px] truncate">
            {authUser ? authUser.name.split(' ')[0] : 'Demo Mode'}
          </span>
        </div>
      </div>

      {/* 4-Screen Step Navigation */}
      <nav className="max-w-md mx-auto px-4 pb-2.5 grid grid-cols-4 gap-1.5">
        {STEPS.map((step, index) => {
          const Icon = step.icon
          const isActive = activeStep === step.id
          const isDisabled =
            (step.id === 'matches' && !hasRequest) ||
            (step.id === 'lobby' && !hasJoinedMatch) ||
            (step.id === 'safety' && !hasSafetyReady)

          return (
            <button
              key={step.id}
              type="button"
              disabled={isDisabled}
              onClick={() => onSelectStep(step.id)}
              className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl text-[11px] font-headline font-bold transition-all ${
                isActive
                  ? 'bg-[#4F46E5] text-white shadow-sm'
                  : isDisabled
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'bg-[#EEF1F3] text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>
                {index + 1}. {step.label}
              </span>
            </button>
          )
        })}
      </nav>
    </header>
  )
}
