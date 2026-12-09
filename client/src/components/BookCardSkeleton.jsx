function BookCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="mb-3 h-6 w-24 rounded-full bg-slate-200" />
      <div className="h-5 w-3/4 rounded bg-slate-200" />
      <div className="mt-2 h-4 w-1/2 rounded bg-slate-200" />
      <div className="mt-3 h-4 w-28 rounded bg-slate-200" />
      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <div className="h-3 w-1/3 rounded bg-slate-200" />
        <div className="h-7 w-24 rounded-full bg-slate-200" />
      </div>
    </div>
  )
}

export default BookCardSkeleton