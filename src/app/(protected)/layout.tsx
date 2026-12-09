import { Suspense, type ReactNode } from "react";

// Each workspace applies its own authorization: account settings require a
// session, while academic routes also verify the user's current academic role.
export default function ProtectedLayout({ children }: { children: ReactNode }) {
  return <Suspense>{children}</Suspense>;
}
