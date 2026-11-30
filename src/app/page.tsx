export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <p className="mb-3 text-sm font-semibold uppercase tracking-[0.16em] text-emerald-800">
        Contract Impact Explorer
      </p>
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
        Understand what changed before closing.
      </h1>
      <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">
        A traceable review of contract amendments, deadlines, and deal terms will appear here.
      </p>
      <p className="mt-8 w-fit rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-950">
        Synthetic sample documents. Not real transactions. Not legal advice.
      </p>
    </main>
  );
}
