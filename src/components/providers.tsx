"use client"

import { QueryClientProvider } from "@tanstack/react-query"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import type { ReactNode } from "react"
import { apiKeyPlugin } from "@/features/auth/api-key-plugin"
import { adminPlugin } from "@/features/auth/admin-plugin"
import { deleteUserPlugin } from "@/features/auth/delete-user-plugin"
import { magicLinkPlugin } from "@/features/auth/magic-link-plugin"
import { multiSessionPlugin } from "@/features/auth/multi-session-plugin"
import { organizationPlugin } from "@/features/auth/organization-plugin"
import { passkeyPlugin } from "@/features/auth/passkey-plugin"
import { themePlugin } from "@/features/auth/theme-plugin"
import { usernamePlugin } from "@/features/auth/username-plugin"
import { authClient } from "@/lib/auth-client"
import { getQueryClient } from "@/lib/query-client"
import { AuthProvider } from "./auth/auth-provider"
import { Toaster } from "./ui/sonner"

const normalizeParam = (param: string | string[] | undefined) =>
  (Array.isArray(param) ? param[0] : param)?.replace(/^@/u, "") ?? null

export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter()
  const params = useParams()
  const queryClient = getQueryClient()
  const slug = normalizeParam(params["slug"])

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider
        authClient={authClient}
        redirectTo="/home"
        socialProviders={["google"]}
        emailAndPassword={{ requireEmailVerification: false }}
        navigate={({ to, replace }) => {
          if (replace) {
            router.replace(to)
          } else {
            router.push(to)
          }
        }}
        plugins={[
          usernamePlugin({
            usernamePrefix: "@",
            localization: { usernamePlaceholder: "username" }
          }),
          magicLinkPlugin(),
          passkeyPlugin(),
          apiKeyPlugin({ organization: true }),
          themePlugin({ useTheme }),
          multiSessionPlugin(),
          deleteUserPlugin(),
          adminPlugin({
            adminRoles: ["admin"],
            allowMultipleRoles: false,
            defaultRole: "student",
            // Explicitly matches the server pages' PAGE_SIZE (admin-queries)
            // instead of relying on the library default (Phase 4, F10).
            pageSize: 20,
            roles: ["teacher", "student", "admin"]
          }),
          organizationPlugin({
            slugPrefix: "@",
            slug
          })
        ]}
        Link={Link}
      >
        {children}

        <Toaster />
      </AuthProvider>
    </QueryClientProvider>
  )
}