// app/auth/layout.tsx

import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Left: editorial pane with wordmark + tagline */}
      <aside className="hidden md:flex md:w-1/2 bg-ink text-cream p-12 lg:p-16 flex-col justify-between relative overflow-hidden">
        <Link href="/" className="relative z-10 inline-flex items-center gap-2 w-fit">
          <div className="w-8 h-8 rounded-lg bg-amber flex items-center justify-center">
            <span className="text-ink font-black text-lg">S</span>
          </div>
          <span className="font-display text-2xl italic tracking-tight">Sensei.AI</span>
        </Link>

        <div className="relative z-10 space-y-6">
          <h1 className="font-display text-display-md italic leading-[1.05] text-balance">
            From <span className="text-amber">confusion</span> to <span className="text-amber">placement.</span>
          </h1>
          <p className="text-cream/60 text-lg max-w-md leading-relaxed">
            The AI career companion that doesn&apos;t just advise — it acts. Upload your resume, and
            watch your entire career plan write itself.
          </p>
        </div>

        <div className="relative z-10 text-xs text-cream/40 font-mono uppercase tracking-widest">
          From confusion to placement · v0.1 SIH Build
        </div>

        {/* Ambient amber glow */}
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-amber/20 blur-[120px] rounded-full" />
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-amber/10 blur-[120px] rounded-full" />
      </aside>

      {/* Right: form pane */}
      <main className="flex-1 flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
