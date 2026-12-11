export default function CabPlateBadge({ vehicleInfo }) {
  if (!vehicleInfo?.plate_number) return null

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-stretch rounded-lg overflow-hidden border-2 border-slate-900 shadow-sm bg-[#FACC15] text-slate-950">
          <div className="bg-[#1D4ED8] text-white px-1.5 flex flex-col items-center justify-center text-[8px] font-bold leading-tight">
            <span>IND</span>
          </div>
          <span className="px-3 py-1 font-mono font-extrabold text-sm tracking-widest uppercase">
            {vehicleInfo.plate_number}
          </span>
        </div>

        {vehicleInfo.logged_by && (
          <span className="text-[11px] font-medium text-slate-500">
            Logged by {vehicleInfo.logged_by.split(' ')[0]}
          </span>
        )}
      </div>

      {vehicleInfo.cab_note && (
        <p className="text-xs font-medium text-slate-700">{vehicleInfo.cab_note}</p>
      )}
    </div>
  )
}
