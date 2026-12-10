"use client"

import type { SettingsView } from "@better-auth-ui/core"
import { useAuth, useAuthenticate } from "@better-auth-ui/react"
import { ArrowLeft, Shield, User2 } from "lucide-react"
import Link from "next/link"
import { useMemo, type CSSProperties } from "react"

import { Button } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger
} from "@/components/ui/sidebar"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { cn } from "cn"
import { AccountSettings } from "./account/account-settings"
import { SecuritySettings } from "./security/security-settings"

export type SettingsProps = {
  className?: string
  path?: string
  /** @remarks `SettingsView` */
  view?: SettingsView
  hideNav?: boolean
  /** Destination for the header back button (omitted keeps the header title-only). */
  backHref?: string
  /** Accessible name for the back button, naming its destination. */
  backLabel?: string
}

/**
 * Renders the settings UI and activates the appropriate settings view based on `view` or `path`.
 *
 * Settings navigation lives in a collapsible shadcn `Sidebar` (drawer on
 * mobile) instead of top tabs; each item links to its settings route.
 *
 * @param className - Additional CSS class names applied to the root container
 * @param path - Route path used to resolve which settings view to activate when `view` is not provided
 * @param view - Explicit settings view to activate (for example, `"account"` or `"security"`)
 * @param hideNav - When `true`, hides the settings sidebar navigation
 * @returns A JSX element rendering the settings layout and the selected settings panel
 */
export function Settings({ className, view, path, hideNav, backHref, backLabel }: SettingsProps) {
  const { authClient, basePaths, localization, viewPaths, plugins } =
    useAuth()
  useAuthenticate(authClient)

  if (!view && !path) {
    throw new Error("[Better Auth UI] Either `view` or `path` must be provided")
  }

  const currentView = useMemo(() => {
    if (view) return view
    if (!path) return undefined

    const match = [
      viewPaths.settings,
      ...plugins.map((plugin) => plugin.viewPaths?.settings)
    ]
      .flatMap((source) => Object.entries(source ?? {}))
      .find(([, segment]) => segment === path)

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the keys come from SettingsViewPaths objects; Object.entries widens them to string
    return match?.[0] as SettingsView | undefined
  }, [view, path, viewPaths.settings, plugins])

  if (!currentView) {
    const validPaths = [
      viewPaths.settings,
      ...plugins.map((plugin) => plugin.viewPaths?.settings)
    ]
      .flatMap((source) => Object.values({ ...source }))
      .join(", ")
    throw new Error(
      `[Better Auth UI] Unknown settings path "${path}". Valid paths are: ${validPaths}`
    )
  }

  const pluginTabs = plugins.flatMap(
    (plugin) =>
      plugin.settingsTabs?.map((settingsTab) => ({
        value: settingsTab.view,
        label: settingsTab.label,
        icon: null,
        href: `${basePaths.settings}/${plugin.viewPaths?.settings?.[settingsTab.view]}`
      })) ?? []
  )

  const navItems = [
    {
      value: "account",
      label: localization.settings.account,
      icon: <User2 />,
      href: `${basePaths.settings}/${viewPaths.settings.account}`
    },
    {
      value: "security",
      label: localization.settings.security,
      icon: <Shield />,
      href: `${basePaths.settings}/${viewPaths.settings.security}`
    },
    ...pluginTabs
  ]

  const currentLabel =
    currentView === "account"
      ? localization.settings.account
      : currentView === "security"
        ? localization.settings.security
        : (pluginTabs.find((tab) => tab.value === currentView)?.label ??
          localization.settings.settings)

  const panels = (
    <>
      <TabsContent value="account" tabIndex={-1}>
        <AccountSettings />
      </TabsContent>

      <TabsContent value="security" tabIndex={-1}>
        <SecuritySettings />
      </TabsContent>

      {plugins.flatMap((plugin) =>
        plugin.settingsTabs?.map((settingsTab) => (
          <TabsContent
            key={`${plugin.id}-${settingsTab.view}`}
            value={settingsTab.view}
            tabIndex={-1}
          >
            <settingsTab.component />
          </TabsContent>
        )) ?? []
      )}
    </>
  )

  return (
    <Tabs value={currentView} className={cn("w-full", className)}>
      {hideNav ? (
        <div className="mx-auto w-full max-w-3xl p-4 md:p-6">{panels}</div>
      ) : (
        <SidebarProvider
          style={
            {
              "--sidebar-width": "15rem",
              "--sidebar-width-mobile": "18rem"
            } as CSSProperties
          }
        >
          <Sidebar collapsible="icon">
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupLabel>
                  {localization.settings.settings}
                </SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {navItems.map((item) => (
                      <SidebarMenuItem key={item.value}>
                        <SidebarMenuButton
                          render={<Link href={item.href} />}
                          isActive={currentView === item.value}
                          tooltip={
                            typeof item.label === "string" ? item.label : undefined
                          }
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>
            <SidebarRail />
          </Sidebar>

          <SidebarInset>
            <header className="flex items-center gap-2 border-b px-4 py-3">
              <SidebarTrigger className="pointer-coarse:size-11" />
              {backHref ? (
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  className="pointer-coarse:h-11"
                  render={<Link href={backHref} aria-label={backLabel ?? "Back"} />}
                >
                  <ArrowLeft data-icon="inline-start" />
                  Back
                </Button>
              ) : null}
              <h1 className="text-base font-medium">{currentLabel}</h1>
            </header>
            <div className="mx-auto w-full max-w-3xl p-4 md:p-6">{panels}</div>
          </SidebarInset>
        </SidebarProvider>
      )}
    </Tabs>
  )
}
