"use client";

import PortalErrorBoundary from "@/components/common/PortalErrorBoundary";

export default function RootErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PortalErrorBoundary error={error} reset={reset} />;
}
