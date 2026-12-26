import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Student Portal — AiYpan LMS',
  description: 'Student Learning Portal for lessons, LSRW practice, live classes, and assessments.',
  icons: {
    icon: '/logo.png',
  },
};

export default function StudentDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
