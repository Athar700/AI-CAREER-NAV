// app/layout.tsx

import type { Metadata } from 'next';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from '@/contexts/AuthContext';
import './globals.css';
import '@xyflow/react/dist/style.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: 'Sensei.AI — From Confusion to Placement',
  description:
    'AI-powered career companion. Upload your resume, discover your fit, close your skill gaps, and land your role.',
  openGraph: {
    title: 'Sensei.AI — Your Career Companion',
    description: 'The AI that doesn’t just advise — it acts.',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-cream text-ink antialiased">
        <AuthProvider>{children}</AuthProvider>
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#0A0A0A',
              color: '#FAF7F2',
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 500,
            },
            success: { iconTheme: { primary: '#FF6B1A', secondary: '#0A0A0A' } },
            error: { iconTheme: { primary: '#C53030', secondary: '#FAF7F2' } },
          }}
        />
      </body>
    </html>
  );
}
