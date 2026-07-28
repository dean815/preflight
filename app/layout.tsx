import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Preflight — what your agent actually loads',
  description:
    'Resolve the agent configuration for a repository: what loads, what might, what never will, and what is failing silently.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // System font stacks rather than next/font/google: it keeps the build free of
  // a network dependency, and the mono-display look matches the lab.
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
