"use client"

import {
  DEFAULT_TABLE_SEARCH_DEBOUNCE_MS,
  fieldsWithModelValues,
  getAdditionalFieldDefaultValues,
  getAdditionalFieldSubmitValues,
  getClampedTablePageIndex
} from "@better-auth-ui/core"
import {
  type AdminAuthClient,
  type AdminListUsersParams,
  type AdminUser,
  banAdminUserOptions,
  createAdminUserOptions,
  impersonateAdminUserOptions,
  isAdminTarget,
  removeAdminUserOptions,
  revokeAdminUserSessionOptions,
  revokeAdminUserSessionsOptions,
  setAdminUserPasswordOptions,
  unbanAdminUserOptions,
  adminPlugin
} from "@better-auth-ui/core/plugins/admin"
import {
  useAuth,
  useAuthPlugin,
  useCopyToClipboard,
  useSession
} from "@better-auth-ui/react"
import {
  useAdminPermission,
  useAdminUser,
  useAdminUserSessions,
  useAdminUsers
} from "@better-auth-ui/react/plugins/admin"
import { useDebouncedValue } from "@tanstack/react-pacer"
import { toast } from "sonner"
import { keepPreviousData, useMutation } from "@tanstack/react-query"
import type { SortingState } from "@tanstack/react-table"
import {
  BanIcon,
  CheckIcon,
  CopyIcon,
  KeyRoundIcon,
  LogInIcon,
  Monitor,
  SearchIcon,
  ShieldAlertIcon,
  Trash2Icon,
  UserPlusIcon,
  UserRound
} from "lucide-react"
import { type SubmitEvent, useEffect, useMemo, useRef, useState } from "react"
import { UserAvatar } from "@/components/auth/user/user-avatar"
import { getDeleteBlockersAction, updateUserProfileAction } from "@/app/(protected)/admin/actions"
import { singleRole, type AppRole } from "@/lib/roles"
import { banDurationError, getBanDurationSeconds } from "@/lib/lms/admin-ban"
import { formatAdminDate, formatAdminDateTime, roleLabel } from "@/lib/lms/format"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { AccountStatusBadge } from "@/components/lms/admin/status-badge"
import { adminChromeFocusClass } from "@/components/lms/admin/nav-chip"
import { PagerRange } from "@/components/lms/admin/pager-range"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet
} from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from "@/components/ui/input-group"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getAuthAdditionalFieldValidators, useAuthForm } from "@/components/auth/auth-form"
import { useServerTableState } from "@/components/auth/server-table-state"

import { createAdminColumnHelper, useAdminTable } from "./admin-table"

const SEARCH_FIELDS = ["email", "name"] as const
type SearchField = (typeof SEARCH_FIELDS)[number]
const SEARCH_OPERATORS = ["contains", "ends_with", "starts_with"] as const
type SearchOperator = (typeof SEARCH_OPERATORS)[number]
const STATUS_FILTERS = ["all", "active", "banned"] as const
type DangerousAction = "ban" | "delete" | "impersonate" | "revokeAll"

export type AdminUsersProps = {
  className?: string
  onSelectedUserIdChange?: (userId: string | undefined) => void
  selectedUserId?: string
}

// Admin dates use the shared Asia/Manila formatters (see lib/lms/format).

const asAdminRoles = (roles: string[]) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the server can define custom admin roles; the client type lists only the defaults
  roles as ("user" | "admin")[]

const parseAdminRoles = (
  role: string | undefined,
  fallback: string,
  allowMultipleRoles: boolean
) => {
  const roles = role
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean)
  const resolved = roles?.length ? roles : [fallback]
  return allowMultipleRoles ? resolved : resolved.slice(0, 1)
}

{}

const getAdminErrorMessage = (error: Error | null) => {
  const details: unknown = error && "error" in error ? error.error : undefined
  const message =
    details && typeof details === "object" && "message" in details
      ? details.message
      : undefined
  return typeof message === "string" ? message : error?.message
}

const adminColumnHelper = createAdminColumnHelper<AdminUser>()
const adminColumns = adminColumnHelper.columns([
  adminColumnHelper.accessor("name", { id: "name" }),
  adminColumnHelper.accessor("role", {
    id: "role",
    enableSorting: false
  }),
  adminColumnHelper.accessor("banned", {
    id: "status",
    enableSorting: false
  }),
  adminColumnHelper.accessor((user) => new Date(user.createdAt).getTime(), {
    id: "createdAt"
  })
])
const EMPTY_USERS: AdminUser[] = []
const INITIAL_ADMIN_SORTING: SortingState = [{ id: "createdAt", desc: true }]

/** Server-paginated user management with optional controlled inspector state. */
function parseOption<T extends string>(
  options: readonly T[],
  value: unknown,
  fallback: T
): T {
  return options.find((option) => option === value) ?? fallback
}

export function AdminUsers({
  className,
  onSelectedUserIdChange,
  selectedUserId: controlledSelectedUserId
}: AdminUsersProps) {
  const auth = useAuth<AdminAuthClient>()
  const config = useAuthPlugin(adminPlugin)
  const { localization } = config
  const [localSelectedUserId, setLocalSelectedUserId] = useState<string>()
  const manageButtonRefs = useRef(new Map<string, HTMLButtonElement | null>())
  const usersHeadingRef = useRef<HTMLHeadingElement>(null)
  const visibleUsersRef = useRef<AdminUser[]>(EMPTY_USERS)
  const tableState = useServerTableState({
    initialSorting: INITIAL_ADMIN_SORTING,
    pageSize: config.pageSize
  })
  const { columnFilters, globalFilter, pagination, setPagination, sorting } =
    tableState
  const [searchField, setSearchField] = useState<SearchField>("email")
  const [searchOperator, setSearchOperator] =
    useState<SearchOperator>("contains")
  const [createOpen, setCreateOpen] = useState(false)
  const [debouncedSearch] = useDebouncedValue(globalFilter.trim(), {
    wait: DEFAULT_TABLE_SEARCH_DEBOUNCE_MS
  })
  const status = parseOption(
    STATUS_FILTERS,
    columnFilters.find((filter) => filter.id === "status")?.value ?? "all",
    "all"
  )
  const primarySort = sorting[0]
  const sortBy = primarySort?.id === "name" ? "name" : "createdAt"
  const sortDirection = primarySort?.desc ? "desc" : "asc"
  const isSelectionControlled = onSelectedUserIdChange !== undefined
  const selectedUserId = isSelectionControlled
    ? controlledSelectedUserId
    : localSelectedUserId

  const setSelectedUserId = (userId: string | undefined) => {
    if (!isSelectionControlled) setLocalSelectedUserId(userId)
    onSelectedUserIdChange?.(userId)
  }

  const params = useMemo<AdminListUsersParams>(
    () => ({
      limit: pagination.pageSize,
      offset: pagination.pageIndex * pagination.pageSize,
      searchField,
      searchOperator,
      searchValue: debouncedSearch || undefined,
      sortBy,
      sortDirection,
      ...(status === "all"
        ? {}
        : {
            filterField: "banned",
            filterOperator: "eq" as const,
            filterValue: status === "banned"
          })
    }),
    [
      debouncedSearch,
      pagination.pageIndex,
      pagination.pageSize,
      searchField,
      searchOperator,
      sortBy,
      sortDirection,
      status
    ]
  )
  const permission = useAdminPermission(auth.authClient, { user: ["list"] })
  const users = useAdminUsers(auth.authClient, {
    enabled: permission.data?.success === true,
    params,
    placeholderData: keepPreviousData
  })
  const canCreate = useAdminPermission(auth.authClient, { user: ["create"] })
  const canGet = useAdminPermission(auth.authClient, { user: ["get"] })

  const total = users.data?.total ?? 0

  useEffect(() => {
    visibleUsersRef.current = users.data?.users ?? EMPTY_USERS
  }, [users.data])

  useEffect(() => {
    if (!users.isSuccess) return
    const pageIndex = getClampedTablePageIndex(
      pagination.pageIndex,
      pagination.pageSize,
      total
    )
    if (pageIndex !== pagination.pageIndex) {
      setPagination((current) => ({ ...current, pageIndex }))
    }
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    setPagination,
    total,
    users.isSuccess
  ])
  const table = useAdminTable(
    {
      atoms: tableState.atoms,
      columns: adminColumns,
      data: users.data?.users ?? EMPTY_USERS,
      getRowId: (user) => user.id,
      manualFiltering: true,
      manualPagination: true,
      manualSorting: true,
      rowCount: total
    },
    () => null
  )
  const from = total ? pagination.pageIndex * pagination.pageSize + 1 : 0
  const to = Math.min(total, (pagination.pageIndex + 1) * pagination.pageSize)

  const clearUserSearch = () => {
    table.setGlobalFilter("")
    table.setPageIndex(0)
  }

  const clearUserFilters = () => {
    table.setGlobalFilter("")
    table.getColumn("status")?.setFilterValue(undefined)
    table.setPageIndex(0)
  }

  const usersFiltered = Boolean(globalFilter.trim()) || status !== "all"

  const handleInspectorOpenChange = (open: boolean) => {
    if (open) return
    const closingUserId = selectedUserId
    setSelectedUserId(undefined)
    if (!closingUserId) return
    // Return focus to the closed row's Manage button once the dialog has
    // finished closing. If that user is no longer visible (deleted, or the
    // page refetched without them), fall back to the Users heading rather
    // than dropping focus to <body>.
    window.setTimeout(() => {
      const stillVisible = visibleUsersRef.current.some(
        (user) => user.id === closingUserId
      )
      const button = manageButtonRefs.current.get(closingUserId)
      if (stillVisible && button && document.contains(button)) {
        button.focus()
        if (document.activeElement === button) return
      }
      usersHeadingRef.current?.focus()
    }, 150)
  }

  return (
    <section className={className}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h1
              ref={usersHeadingRef}
              tabIndex={-1}
              className="text-xl font-medium focus-visible:outline-none"
            >
              {localization.users}
            </h1>
            <p className="text-sm text-muted-foreground">
              {localization.usersDescription}
            </p>
          </div>
          {canCreate.isPending ? (
            <Skeleton className="h-8 w-28" />
          ) : canCreate.data?.success ? (
            <Button
              onClick={() => {
                setCreateOpen(true)
              }}
            >
              <UserPlusIcon />
              {localization.createUser}
            </Button>
          ) : null}
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[9rem_10rem_minmax(14rem,1fr)_10rem]">
          <Select
            value={searchField}
            onValueChange={(value) => {
              setSearchField(parseOption(SEARCH_FIELDS, value, "email"))
              table.setPageIndex(0)
            }}
          >
            <SelectTrigger
              aria-label={localization.search}
              className="w-full sm:w-36"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="email">{localization.email}</SelectItem>
              <SelectItem value="name">{localization.name}</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={searchOperator}
            onValueChange={(value) => {
              setSearchOperator(
                parseOption(SEARCH_OPERATORS, value, "contains")
              )
              table.setPageIndex(0)
            }}
          >
            <SelectTrigger aria-label={localization.searchOperator}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="contains">
                {localization.searchContains}
              </SelectItem>
              <SelectItem value="starts_with">
                {localization.startsWith}
              </SelectItem>
              <SelectItem value="ends_with">{localization.endsWith}</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex gap-2">
            <InputGroup className="flex-1">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
            <InputGroupInput
              aria-label={
                searchField === "email"
                  ? localization.searchByEmail
                  : localization.searchByName
              }
              onChange={(event) => {
                table.setGlobalFilter(event.target.value)
              }}
              placeholder={
                searchField === "email"
                  ? localization.searchByEmail
                  : localization.searchByName
              }
              value={globalFilter}
            />
            </InputGroup>
            {globalFilter ? (
              <Button
                aria-label="Clear search"
                onClick={clearUserSearch}
                type="button"
                variant="outline"
              >
                Clear
              </Button>
            ) : null}
          </div>
          <Select
            value={status}
            onValueChange={(value) => {
              table
                .getColumn("status")
                ?.setFilterValue(value === "all" ? undefined : value)
              table.setPageIndex(0)
            }}
          >
            <SelectTrigger
              aria-label={localization.status}
              className="w-full sm:w-36"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {localization.filterAllStatuses}
              </SelectItem>
              <SelectItem value="active">{localization.active}</SelectItem>
              <SelectItem value="banned">{localization.banned}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">
          Search results update automatically as you type.
        </p>

        {permission.isPending ? (
          <UserTableSkeleton />
        ) : !permission.data?.success ? (
          <AdminState
            icon={<ShieldAlertIcon />}
            title={localization.accessDenied}
            description={localization.accessDeniedDescription}
          />
        ) : users.isError ? (
          <AdminState
            icon={<ShieldAlertIcon />}
            title={localization.loadUsersError}
            description={localization.loadUsersErrorDescription}
            action={
              <Button variant="outline" onClick={() => void users.refetch()}>
                {localization.retry}
              </Button>
            }
          />
        ) : (
          <div aria-busy={users.isPending}>
            {/* The Table provides its own overflow-x container; no outer
                border/overflow here so row focus rings are not clipped. */}
            {users.isPending ? (
              <span role="status" className="sr-only">Loading users…</span>
            ) : null}
            <Table className="bg-muted">
              <TableHeader>
                <TableRow>
                  <TableHead
                    aria-sort={
                      table.getColumn("name")?.getIsSorted() === "asc"
                        ? "ascending"
                        : table.getColumn("name")?.getIsSorted() === "desc"
                          ? "descending"
                          : undefined
                    }
                  >
                    <SortButton
                      onClick={table
                        .getColumn("name")
                        ?.getToggleSortingHandler()}
                      sorted={table.getColumn("name")?.getIsSorted() ?? false}
                    >
                      {localization.name}
                    </SortButton>
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    {localization.role}
                  </TableHead>
                  <TableHead>{localization.status}</TableHead>
                  <TableHead
                    className="hidden lg:table-cell"
                    aria-sort={
                      table.getColumn("createdAt")?.getIsSorted() === "asc"
                        ? "ascending"
                        : table.getColumn("createdAt")?.getIsSorted() === "desc"
                          ? "descending"
                          : undefined
                    }
                  >
                    <SortButton
                      onClick={table
                        .getColumn("createdAt")
                        ?.getToggleSortingHandler()}
                      sorted={
                        table.getColumn("createdAt")?.getIsSorted() ?? false
                      }
                    >
                      {localization.created}
                    </SortButton>
                  </TableHead>
                  <TableHead className="sticky right-0 z-10 bg-muted">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.isPending ? (
                  <UserRowsSkeleton />
                ) : table.getRowModel().rows.length > 0 ? (
                  table.getRowModel().rows.map((row) => {
                    const user = row.original
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <UserAvatar className="hidden size-8 shrink-0 sm:block" user={user} />
                            <div className="min-w-0">
                              <span className="block truncate font-medium">{user.name}</span>
                              <div className="truncate text-xs text-muted-foreground">
                                {user.email}
                              </div>
                              <div className="mt-1 md:hidden">
                                <Badge variant="outline">
                                  {roleLabel(user.role ?? config.defaultRole)}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <Badge variant="outline">
                            {roleLabel(user.role ?? config.defaultRole)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <AccountStatusBadge banned={user.banned}>
                            {user.banned
                              ? localization.banned
                              : localization.active}
                          </AccountStatusBadge>
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground lg:table-cell">
                          {formatAdminDate(user.createdAt)}
                        </TableCell>
                        <TableCell className="sticky right-0 bg-muted">
                          {canGet.data?.success ? (
                            <Button
                              className="hover:border-ring"
                              ref={(element) => {
                                if (element) {
                                  manageButtonRefs.current.set(user.id, element)
                                } else {
                                  manageButtonRefs.current.delete(user.id)
                                }
                              }}
                              aria-label={`Manage ${user.name} (${user.email})`}
                              onClick={() => {
                                setSelectedUserId(user.id)
                              }}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Manage
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    )
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="h-40 text-center">
                      <strong className="block font-medium">
                        {localization.noUsers}
                      </strong>
                      <span className="text-muted-foreground">
                        {usersFiltered
                          ? "Try a different search or status filter."
                          : localization.noUsersDescription}
                      </span>
                      {usersFiltered ? (
                        <div className="mt-3">
                          <Button
                            onClick={clearUserFilters}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            Clear filters
                          </Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <PagerRange from={from} to={to} total={total} />
          <div className="flex gap-2">
            <Button
              className={adminChromeFocusClass}
              disabled={!table.getCanPreviousPage() || users.isFetching}
              onClick={() => {
                table.previousPage()
              }}
              variant="outline"
            >
              Previous
            </Button>
            <Button
              className={adminChromeFocusClass}
              disabled={!table.getCanNextPage() || users.isFetching}
              onClick={() => {
                table.nextPage()
              }}
              variant="outline"
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} />
      <UserInspector
        canGetUser={canGet.data?.success === true}
        open={Boolean(selectedUserId) && canGet.data?.success === true}
        onOpenChange={handleInspectorOpenChange}
        userId={selectedUserId}
      />
    </section>
  )
}

function SortButton({
  children,
  onClick,
  sorted
}: {
  children: React.ReactNode
  onClick?: (event: unknown) => void
  sorted: false | "asc" | "desc"
}) {
  return (
    <button
      className="inline-flex items-center gap-1 rounded-none border border-transparent hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onClick={onClick}
      type="button"
    >
      {children}
      {sorted ? (
        <>
          <span aria-hidden="true">{sorted === "asc" ? "↑" : "↓"}</span>
          <span className="sr-only">
            {sorted === "asc" ? "(sorted ascending)" : "(sorted descending)"}
          </span>
        </>
      ) : null}
    </button>
  )
}

function AdminState({
  action,
  description,
  icon,
  title
}: {
  action?: React.ReactNode
  description: string
  icon: React.ReactNode
  title: string
}) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-none border border-dashed p-8 text-center">
      <span className="text-muted-foreground [&>svg]:size-8">{icon}</span>
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">{title}</h2>
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  )
}

const skeletonRowIds = [
  "admin-row-1",
  "admin-row-2",
  "admin-row-3",
  "admin-row-4",
  "admin-row-5"
]

function UserRowsSkeleton() {
  return skeletonRowIds.map((id) => (
    <TableRow key={id}>
      <TableCell>
        <div className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex flex-col gap-1">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <Skeleton className="h-5 w-16" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-5 w-16" />
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <Skeleton className="h-4 w-24" />
      </TableCell>
      <TableCell className="sticky right-0 bg-muted">
        <Skeleton className="h-7 w-16" />
      </TableCell>
    </TableRow>
  ))
}

function UserTableSkeleton() {
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">Loading users…</span>
      <Table className="bg-muted">
        <TableBody>
          <UserRowsSkeleton />
        </TableBody>
      </Table>
    </div>
  )
}

function CreateUserDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const auth = useAuth<AdminAuthClient>()
  const config = useAuthPlugin(adminPlugin)
  const { data: session } = useSession(auth.authClient)
  const createUser = useMutation(
    createAdminUserOptions(auth.authClient, session?.user.id)
  )
  const additionalFields = auth.additionalFields ?? []
  const form = useAuthForm({
    defaultValues: {
      additionalFields: getAdditionalFieldDefaultValues(additionalFields),
      email: "",
      emailVerified: false,
      name: "",
      password: "",
      roles: [config.defaultRole]
    },
    onSubmit: async ({ value }) => {
      try {
        await createUser.mutateAsync(
          {
            data: {
              ...getAdditionalFieldSubmitValues(
                additionalFields,
                value.additionalFields
              ),
              emailVerified: value.emailVerified
            },
            email: value.email,
            name: value.name,
            password: value.password
            // No role is sent: the server creates Student accounts only
            // (ADR 0001 §3); authority is granted afterward audited.
          },
          { onSuccess: close }
        )
      } catch {
        // The mutation reports the error through its configured handler.
      }
    }
  })

  const close = () => {
    form.reset()
    createUser.reset()
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value) {
          onOpenChange(true)
        } else {
          close()
        }
      }}
    >
      <DialogContent>
        <form.AppForm>
          <form.AuthFormRoot className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{config.localization.createUser}</DialogTitle>
              <DialogDescription>
                {config.localization.usersDescription}
              </DialogDescription>
            </DialogHeader>
            <FieldGroup>
              <form.Field name="name">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="admin-create-name">
                      {config.localization.name}
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="admin-create-name"
                        name={field.name}
                        onChange={(event) => {
                          field.handleChange(event.target.value)
                        }}
                        required
                        value={field.state.value}
                      />
                    </InputGroup>
                  </Field>
                )}
              </form.Field>
              <form.Field name="email">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="admin-create-email">
                      {config.localization.email}
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        autoComplete="off"
                        id="admin-create-email"
                        name={field.name}
                        onChange={(event) => {
                          field.handleChange(event.target.value)
                        }}
                        required
                        type="email"
                        value={field.state.value}
                      />
                    </InputGroup>
                  </Field>
                )}
              </form.Field>
              <form.Field name="password">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="admin-create-password">
                      {config.localization.password}
                    </FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        autoComplete="new-password"
                        id="admin-create-password"
                        name={field.name}
                        onChange={(event) => {
                          field.handleChange(event.target.value)
                        }}
                        required
                        type="password"
                        value={field.state.value}
                      />
                    </InputGroup>
                  </Field>
                )}
              </form.Field>
              <p className="text-sm text-muted-foreground">
                New accounts start as Student. Teacher and Administrator
                access is granted afterward from the account profile or
                through Reviews, and every grant is recorded in History.
              </p>
              <form.Field name="emailVerified">
                {(field) => (
                  <Field orientation="horizontal">
                    <Switch
                      checked={field.state.value}
                      id="admin-create-email-verified"
                      onCheckedChange={field.handleChange}
                    />
                    <FieldContent>
                      <FieldLabel htmlFor="admin-create-email-verified">
                        {config.localization.emailVerified}
                      </FieldLabel>
                    </FieldContent>
                  </Field>
                )}
              </form.Field>
              {additionalFields.map((configuredField) => (
                <form.AppField
                  key={configuredField.name}
                  name={`additionalFields.${configuredField.name}`}
                  validators={getAuthAdditionalFieldValidators(
                    configuredField,
                    auth.localization.auth.fieldRequired
                  )}
                >
                  {(field) => (
                    <field.AuthFormAdditionalField
                      field={configuredField}
                      isPending={createUser.isPending}
                    />
                  )}
                </form.AppField>
              ))}
            </FieldGroup>
            <FieldError>{getAdminErrorMessage(createUser.error)}</FieldError>
            <DialogFooter>
              <Button onClick={close} type="button" variant="outline">
                {config.localization.cancel}
              </Button>
              <form.AuthFormSubmitButton disabled={createUser.isPending}>
                {config.localization.createUser}
              </form.AuthFormSubmitButton>
            </DialogFooter>
          </form.AuthFormRoot>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  )
}

function UserInspector({
  canGetUser,
  open,
  onOpenChange,
  userId
}: {
  canGetUser: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  userId?: string
}) {
  const auth = useAuth<AdminAuthClient>()
  const config = useAuthPlugin(adminPlugin)
  const contributedTabs = auth.plugins.flatMap((plugin) =>
    // oxlint-disable-next-line oxc/no-map-spread -- Copies keep plugin-owned objects unmutated.
    (plugin.adminUserTabs ?? []).map((tab) => ({
      ...tab,
      value: `${plugin.id}:${tab.id}`
    }))
  )
  const detail = useAdminUser(auth.authClient, userId, {
    enabled: canGetUser
  })
  const user = detail.data
  const sessionsPermission = useAdminPermission(
    auth.authClient,
    {
      session: ["list"]
    },
    { enabled: Boolean(userId) }
  )
  const sessions = useAdminUserSessions(auth.authClient, userId, {
    enabled: sessionsPermission.data?.success === true
  })
  const { data: actor } = useSession(auth.authClient)
  const canSetRole = useAdminPermission(
    auth.authClient,
    {
      user: ["set-role"]
    },
    { enabled: Boolean(userId) }
  )
  const canUpdate = useAdminPermission(
    auth.authClient,
    { user: ["update"] },
    { enabled: Boolean(userId) }
  )
  const canSetEmail = useAdminPermission(
    auth.authClient,
    { user: ["set-email"] },
    { enabled: Boolean(userId) }
  )
  const canSetPassword = useAdminPermission(
    auth.authClient,
    {
      user: ["set-password"]
    },
    { enabled: Boolean(userId) }
  )
  const canBan = useAdminPermission(
    auth.authClient,
    { user: ["ban"] },
    { enabled: Boolean(userId) }
  )
  const canImpersonate = useAdminPermission(
    auth.authClient,
    {
      user: ["impersonate"]
    },
    { enabled: Boolean(userId) }
  )
  const targetIsAdmin = user
    ? isAdminTarget(user, config.adminRoles, config.adminUserIds)
    : false
  const canImpersonateAdmins = useAdminPermission(
    auth.authClient,
    { user: ["impersonate-admins"] },
    { enabled: Boolean(userId && targetIsAdmin) }
  )
  const canDelete = useAdminPermission(
    auth.authClient,
    { user: ["delete"] },
    { enabled: Boolean(userId) }
  )
  const canRevoke = useAdminPermission(
    auth.authClient,
    {
      session: ["revoke"]
    },
    { enabled: Boolean(userId) }
  )
  const {
    copied: userIdCopied,
    copy: copyUserId,
    reset: resetUserIdCopy
  } = useCopyToClipboard()

  useEffect(() => {
    if (open && userId) resetUserIdCopy()
  }, [open, userId, resetUserIdCopy])

  const [banReason, setBanReason] = useState("")
  const [saveState, setSaveState] = useState<{ userId: string | null; message: string | null }>({
    userId: null, message: null
  })
  const saveError = user && saveState.userId === user.id ? saveState.message : null
  const reportSaveError = (message: string | null) =>
    setSaveState({ userId: user?.id ?? null, message })
  const [saving, setSaving] = useState(false)
  const [banDuration, setBanDuration] = useState("")
  const banDurationSeconds = getBanDurationSeconds(banDuration)
  const banDurationMessage = banDurationError(banDuration)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [dangerousAction, setDangerousAction] = useState<DangerousAction>()
  const [deletePreflight, setDeletePreflight] = useState<
    { key: string; blockers: string[] } | { key: string; error: string } | null
  >(null)
  const [preflightNonce, setPreflightNonce] = useState(0)
  const preflightKey = `${user?.id ?? ""}:${preflightNonce}`
  const currentPreflight =
    deletePreflight && deletePreflight.key === preflightKey ? deletePreflight : null
  const deleteBlockers =
    currentPreflight && "blockers" in currentPreflight ? currentPreflight.blockers : null
  const deletePreflightError =
    currentPreflight && "error" in currentPreflight ? currentPreflight.error : null
  const isSelf = user?.id === actor?.user.id
  const impersonateHint = isSelf
    ? "You cannot impersonate yourself."
    : targetIsAdmin && !canImpersonateAdmins.isPending && !canImpersonateAdmins.data?.success
      ? "Administrators cannot be impersonated without the impersonate-admins permission."
      : !canImpersonate.isPending && !canImpersonate.data?.success
        ? "You do not have permission to impersonate users."
        : null

  const ban = useMutation(banAdminUserOptions(auth.authClient, actor?.user.id))
  const unban = useMutation(
    unbanAdminUserOptions(auth.authClient, actor?.user.id)
  )
  const remove = useMutation(
    removeAdminUserOptions(auth.authClient, actor?.user.id)
  )
  const impersonate = useMutation(
    impersonateAdminUserOptions(auth.authClient, actor?.user.id)
  )
  const revokeSession = useMutation(
    revokeAdminUserSessionOptions(auth.authClient, actor?.user.id, userId)
  )
  const revokeSessions = useMutation(
    revokeAdminUserSessionsOptions(auth.authClient, actor?.user.id, userId)
  )
  const configuredUserFields = useMemo(
    () => fieldsWithModelValues(auth.additionalFields ?? [], { ...user }),
    [auth.additionalFields, user]
  )
  const profileForm = useAuthForm({
    defaultValues: {
      additionalFields: getAdditionalFieldDefaultValues(configuredUserFields),
      email: "",
      emailVerified: false,
      name: "",
      roles: [config.defaultRole]
    },
    onSubmit: async ({ value }) => {
      if (!user) return
      reportSaveError(null)

      // One audited domain transaction for profile + role (ADR 0001 §3):
      // either everything commits with its audit records or nothing does.
      const desiredRole = asAdminRoles(value.roles)[0] as AppRole | undefined
      const currentRole = singleRole(
        user.role,
        (user as { teacherReview?: string | null }).teacherReview ?? null
      )
      const roleChanged =
        canSetRole.data?.success && !isSelf && desiredRole && desiredRole !== currentRole

      setSaving(true)
      try {
        const result = await updateUserProfileAction({
          targetId: user.id,
          expectedRole: currentRole,
          ...(roleChanged ? { desiredRole } : {}),
          ...(canUpdate.data?.success
            ? {
                name: value.name.trim(),
                ...(canSetEmail.data?.success
                  ? {
                      email: value.email.trim(),
                      emailVerified: value.emailVerified
                    }
                  : {}),
                additionalFields: getAdditionalFieldSubmitValues(
                  configuredUserFields,
                  value.additionalFields
                ) as Record<string, unknown>
              }
            : {})
        })
        if (!result.ok) {
          reportSaveError(result.error)
          return
        }
        toast.success(`Changes saved for ${user.email}.`, { id: `user-save-${user.id}` })
        onOpenChange(false)
      } catch {
        reportSaveError("Could not save changes. Try again.")
      } finally {
        setSaving(false)
      }
    }
  })

  useEffect(() => {
    // keepDefaultValues is required: useAppForm calls update(opts) on
    // every render, and update() resets untouched values back to
    // defaultValues whenever they differ. Without this flag the reset
    // below would swap defaultValues to the loaded user, letting the
    // next re-render clobber the fields back to the empty defaults
    // (blank name/email and the default role) before this effect re-ran.
    profileForm.reset(
      {
        additionalFields: getAdditionalFieldDefaultValues(configuredUserFields),
        email: user?.email ?? "",
        emailVerified: user?.emailVerified ?? false,
        name: user?.name ?? "",
        roles: parseAdminRoles(
          user?.role,
          config.defaultRole,
          config.allowMultipleRoles
        )
      },
      { keepDefaultValues: true }
    )
  }, [
    config.allowMultipleRoles,
    config.defaultRole,
    configuredUserFields,
    profileForm.reset,
    user?.email,
    user?.emailVerified,
    user?.name,
    user?.role
  ])

  const confirm = () => {
    if (!user) return
    if (dangerousAction === "ban") {
      if (banDurationSeconds === null) return
      ban.mutate(
        {
          banExpiresIn: banDurationSeconds,
          banReason: banReason.trim() || undefined,
          userId: user.id
        },
        {
          onSuccess: () => {
            toast.success(`Banned ${user.email}.`, { id: `ban-${user.id}` })
            setBanDuration("")
            setBanReason("")
            setDangerousAction(undefined)
          }
        }
      )
    }
    if (dangerousAction === "delete")
      remove.mutate(
        { userId: user.id },
        {
          onSuccess: () => {
            toast.success(`Deleted ${user.email}.`, { id: `delete-${user.id}` })
            setDangerousAction(undefined)
            onOpenChange(false)
          }
        }
      )
    if (dangerousAction === "revokeAll")
      revokeSessions.mutate(
        { userId: user.id },
        {
          onSuccess: () => {
            toast.success(`All sessions revoked for ${user.email}.`, { id: `revoke-all-${user.id}` })
            setDangerousAction(undefined)
          }
        }
      )
    if (dangerousAction === "impersonate")
      impersonate.mutate(
        { userId: user.id },
        {
          onSuccess: () => {
            setDangerousAction(undefined)
            if (config.impersonationRedirectTo)
              auth.navigate({ to: config.impersonationRedirectTo })
          }
        }
      )
  }
  const closeDangerousAction = () => {
    ban.reset()
    remove.reset()
    revokeSessions.reset()
    impersonate.reset()
    setBanDuration("")
    setBanReason("")
    setDangerousAction(undefined)
  }
  const dangerousMutation =
    dangerousAction === "ban"
      ? ban
      : dangerousAction === "delete"
        ? remove
        : dangerousAction === "revokeAll"
          ? revokeSessions
          : impersonate
  const dangerousError = getAdminErrorMessage(dangerousMutation.error)
  const dangerLabel =
    dangerousAction === "ban"
      ? config.localization.banUser
      : dangerousAction === "delete"
        ? config.localization.deleteUser
        : dangerousAction === "revokeAll"
          ? config.localization.revokeAllSessions
          : config.localization.impersonateUser

  // Deletion preflight: fetch blockers when the delete confirmation opens.
  // Results are keyed by user+nonce, so a stale or previous user's result
  // reads as "checking" and can never enable the destructive confirm.
  useEffect(() => {
    if (dangerousAction !== "delete" || !user?.id) return
    let cancelled = false
    const key = preflightKey
    getDeleteBlockersAction(user.id)
      .then(result => {
        if (cancelled) return
        setDeletePreflight(result.ok
          ? { key, blockers: result.blockers }
          : { key, error: result.error })
      })
      .catch(() => {
        if (!cancelled) {
          setDeletePreflight({ key, error: "Could not check deletion blockers. Try again." })
        }
      })
    return () => { cancelled = true }
  }, [dangerousAction, user?.id, preflightKey])

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="h-[min(52rem,calc(100vh-2rem))] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-4xl">
          <DialogHeader className="border-b px-6 py-5 pr-14">
            {user ? (
              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar className="size-12" user={user} />
                  <div className="min-w-0">
                    <DialogTitle className="truncate">{user.name}</DialogTitle>
                    <DialogDescription className="truncate">
                      {user.email}
                    </DialogDescription>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <AccountStatusBadge banned={user.banned}>
                    {user.banned
                      ? config.localization.banned
                      : config.localization.active}
                  </AccountStatusBadge>
                </div>
              </div>
            ) : (
              <>
                <DialogTitle>{config.localization.userDetails}</DialogTitle>
                <DialogDescription>
                  {config.localization.usersDescription}
                </DialogDescription>
              </>
            )}
          </DialogHeader>
          {detail.isPending ? (
            <div className="flex flex-col gap-3 p-6" aria-busy="true">
              <span role="status" className="sr-only">Loading user…</span>
              <Skeleton className="size-14 rounded-full" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-64" />
            </div>
          ) : user ? (
            <Tabs
              className="min-h-0 gap-0 overflow-hidden"
              defaultValue="overview"
            >
              <TabsList className="mx-6 h-11 shrink-0" variant="line">
                <TabsTrigger value="overview">
                  <UserRound
                    aria-hidden="true"
                    className="text-muted-foreground"
                  />
                  {config.localization.overview}
                </TabsTrigger>
                <TabsTrigger
                  disabled={
                    sessionsPermission.isPending ||
                    !sessionsPermission.data?.success
                  }
                  value="sessions"
                >
                  <Monitor
                    aria-hidden="true"
                    className="text-muted-foreground"
                  />
                  {config.localization.sessions}
                </TabsTrigger>
                {contributedTabs.map((tab) => (
                  <TabsTrigger key={tab.value} value={tab.value}>
                    {tab.label}
                  </TabsTrigger>
                ))}
              </TabsList>
              <TabsContent className="min-h-0 overflow-hidden" value="overview">
                <profileForm.AppForm>
                  <profileForm.AuthFormRoot className="grid h-full grid-rows-[minmax(0,1fr)_auto]">
                    <div className="overflow-y-auto">
                      <section className="flex flex-col gap-5 p-6">
                        <h3 className="font-medium">
                          {config.localization.profileAndAccess}
                        </h3>
                        <FieldGroup className="grid gap-5 md:grid-cols-2">
                          <profileForm.Field name="name">
                            {(field) => (
                              <Field>
                                <FieldLabel htmlFor="admin-user-name">
                                  {config.localization.name}
                                </FieldLabel>
                                <InputGroup>
                                  <InputGroupInput
                                    disabled={!canUpdate.data?.success}
                                    id="admin-user-name"
                                    name={field.name}
                                    value={field.state.value}
                                    onChange={(event) => {
                                      field.handleChange(event.target.value)
                                    }}
                                  />
                                </InputGroup>
                              </Field>
                            )}
                          </profileForm.Field>
                          <profileForm.Field name="email">
                            {(field) => (
                              <Field>
                                <FieldLabel htmlFor="admin-user-email">
                                  {config.localization.email}
                                </FieldLabel>
                                <InputGroup>
                                  <InputGroupInput
                                    disabled={
                                      !canUpdate.data?.success ||
                                      !canSetEmail.data?.success
                                    }
                                    id="admin-user-email"
                                    name={field.name}
                                    onChange={(event) => {
                                      field.handleChange(event.target.value)
                                    }}
                                    required
                                    type="email"
                                    value={field.state.value}
                                  />
                                </InputGroup>
                              </Field>
                            )}
                          </profileForm.Field>
                          <profileForm.Field name="emailVerified">
                            {(field) => (
                              <Field orientation="horizontal">
                                <Switch
                                  checked={field.state.value}
                                  disabled={
                                    !canUpdate.data?.success ||
                                    !canSetEmail.data?.success
                                  }
                                  id="admin-user-email-verified"
                                  onCheckedChange={field.handleChange}
                                />
                                <FieldContent>
                                  <FieldLabel htmlFor="admin-user-email-verified">
                                    {config.localization.emailVerified}
                                  </FieldLabel>
                                </FieldContent>
                              </Field>
                            )}
                          </profileForm.Field>
                          <FieldSet>
                            <FieldLegend variant="label">
                              {config.localization.role}
                            </FieldLegend>
                            <profileForm.Field name="roles">
                              {(field) =>
                                config.allowMultipleRoles ? (
                                  <FieldGroup
                                    className="flex-row flex-wrap gap-4"
                                    data-slot="checkbox-group"
                                  >
                                    {config.roles.map((item) => (
                                      <Field
                                        key={item}
                                        orientation="horizontal"
                                      >
                                        <Checkbox
                                          checked={field.state.value.includes(
                                            item
                                          )}
                                          disabled={
                                            isSelf || !canSetRole.data?.success
                                          }
                                          id={`admin-user-role-${item}`}
                                          onCheckedChange={(checked) => {
                                            const next = checked
                                              ? [...field.state.value, item]
                                              : field.state.value.filter(
                                                  (role) => role !== item
                                                )
                                            if (next.length > 0)
                                              field.handleChange(next)
                                          }}
                                        />
                                        <FieldLabel
                                          htmlFor={`admin-user-role-${item}`}
                                        >
                                          {roleLabel(item)}
                                        </FieldLabel>
                                      </Field>
                                    ))}
                                  </FieldGroup>
                                ) : (
                                  <RadioGroup
                                    className="flex-row flex-wrap gap-4"
                                    disabled={
                                      isSelf || !canSetRole.data?.success
                                    }
                                    onValueChange={(role) => {
                                      field.handleChange([role])
                                    }}
                                    value={field.state.value[0] ?? ""}
                                  >
                                    {config.roles.map((item) => (
                                      <Field
                                        key={item}
                                        orientation="horizontal"
                                      >
                                        <RadioGroupItem
                                          id={`admin-user-role-${item}`}
                                          value={item}
                                        />
                                        <FieldLabel
                                          htmlFor={`admin-user-role-${item}`}
                                        >
                                          {roleLabel(item)}
                                        </FieldLabel>
                                      </Field>
                                    ))}
                                  </RadioGroup>
                                )
                              }
                            </profileForm.Field>
                            {isSelf ? (
                              <p className="text-xs text-muted-foreground">
                                You cannot change your own role.
                              </p>
                            ) : !canSetRole.isPending && !canSetRole.data?.success ? (
                              <p className="text-xs text-muted-foreground">
                                You do not have permission to change roles.
                              </p>
                            ) : null}
                          </FieldSet>
                          {configuredUserFields.map((configuredField) => (
                            <profileForm.AppField
                              key={configuredField.name}
                              name={`additionalFields.${configuredField.name}`}
                              validators={getAuthAdditionalFieldValidators(
                                configuredField,
                                auth.localization.auth.fieldRequired
                              )}
                            >
                              {(field) => (
                                <field.AuthFormAdditionalField
                                  field={configuredField}
                                  isPending={
                                    saving ||
                                    !canUpdate.data?.success
                                  }
                                />
                              )}
                            </profileForm.AppField>
                          ))}
                        </FieldGroup>
                        {saveError ? <FieldError>{saveError}</FieldError> : null}
                      </section>
                      <Separator />
                      <section className="flex flex-col gap-4 p-6">
                        <h3 className="font-medium">
                          {config.localization.accountInformation}
                        </h3>
                        <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
                          <div className="flex flex-col gap-1">
                            <dt className="text-muted-foreground">
                              {config.localization.userId}
                            </dt>
                            <dd className="flex min-w-0 items-center gap-1">
                              <code className="truncate text-xs">
                                {user.id}
                              </code>
                              <Button
                                aria-label={
                                  userIdCopied
                                    ? auth.localization.settings
                                        .copiedToClipboard
                                    : config.localization.copyUserId
                                }
                                onClick={() => void copyUserId(user.id)}
                                size="icon-xs"
                                type="button"
                                variant="ghost"
                              >
                                {userIdCopied ? <CheckIcon /> : <CopyIcon />}
                              </Button>
                            </dd>
                          </div>
                          <div className="flex flex-col gap-1">
                            <dt className="text-muted-foreground">
                              {config.localization.created}
                            </dt>
                            <dd>{formatAdminDate(user.createdAt)}</dd>
                          </div>
                          {/* Status is shown once, in the inspector header. */}
                          {user.banned && user.banReason ? (
                            <div className="flex flex-col gap-1">
                              <dt className="text-muted-foreground">
                                {config.localization.banReason}
                              </dt>
                              <dd>{user.banReason}</dd>
                            </div>
                          ) : null}
                          {user.banned && user.banExpires ? (
                            <div className="flex flex-col gap-1">
                              <dt className="text-muted-foreground">
                                {config.localization.banExpires}
                              </dt>
                              <dd>{formatAdminDateTime(user.banExpires)}</dd>
                            </div>
                          ) : null}
                        </dl>
                      </section>
                      <Separator />
                      <section className="flex flex-col gap-4 p-6">
                        <h3 className="font-medium">
                          {config.localization.security}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            disabled={
                              canSetPassword.isPending ||
                              !canSetPassword.data?.success
                            }
                            onClick={() => {
                              setPasswordOpen(true)
                            }}
                            type="button"
                            variant="outline"
                          >
                            <KeyRoundIcon />
                            {config.localization.setPassword}
                          </Button>
                          <Button
                            disabled={
                              canImpersonate.isPending ||
                              !canImpersonate.data?.success ||
                              (targetIsAdmin &&
                                (canImpersonateAdmins.isPending ||
                                  !canImpersonateAdmins.data?.success)) ||
                              isSelf
                            }
                            onClick={() => {
                              setDangerousAction("impersonate")
                            }}
                            type="button"
                            variant="outline"
                          >
                            <LogInIcon />
                            {config.localization.impersonateUser}
                          </Button>
                        </div>
                        {impersonateHint ? (
                          <p className="text-xs text-muted-foreground">
                            {impersonateHint}
                          </p>
                        ) : null}
                      </section>
                      <Separator />
                      <section className="flex flex-col gap-4 p-6">
                        <h3 className="font-medium">
                          {config.localization.dangerZone}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            disabled={
                              canBan.isPending ||
                              !canBan.data?.success ||
                              isSelf
                            }
                            onClick={() => {
                              if (user.banned) {
                                unban.mutate(
                                  { userId: user.id },
                                  {
                                    onSuccess: () => toast.success(
                                      `Unbanned ${user.email}.`,
                                      { id: `unban-${user.id}` }
                                    )
                                  }
                                )
                              } else {
                                setDangerousAction("ban")
                              }
                            }}
                            type="button"
                            variant="outline"
                          >
                            <BanIcon />
                            {user.banned
                              ? config.localization.unbanUser
                              : config.localization.banUser}
                          </Button>
                          <Button
                            disabled={
                              canDelete.isPending ||
                              !canDelete.data?.success ||
                              isSelf
                            }
                            onClick={() => {
                              setPreflightNonce(n => n + 1)
                              setDangerousAction("delete")
                            }}
                            type="button"
                            variant="destructive"
                          >
                            <Trash2Icon />
                            {config.localization.deleteUser}
                          </Button>
                        </div>
                        {unban.error ? (
                          <FieldError>
                            {getAdminErrorMessage(unban.error)}
                          </FieldError>
                        ) : null}
                      </section>
                    </div>
                    <div className="flex flex-col-reverse gap-2 border-t bg-muted/50 px-6 py-4 sm:flex-row sm:justify-end">
                      {!canUpdate.data?.success && !canUpdate.isPending &&
                      (!canSetRole.data?.success || isSelf) ? (
                        <p className="me-auto text-xs text-muted-foreground">
                          You do not have permission to save changes here.
                        </p>
                      ) : null}
                      <Button
                        onClick={() => {
                          onOpenChange(false)
                        }}
                        type="button"
                        variant="outline"
                      >
                        {config.localization.cancel}
                      </Button>
                      <profileForm.Subscribe
                        selector={(state) =>
                          [state.values.name, state.values.email] as const
                        }
                      >
                        {([name, email]) => (
                          <profileForm.AuthFormSubmitButton
                            disabled={
                              !name.trim() ||
                              !email.trim() ||
                              saving ||
                              canUpdate.isPending ||
                              canSetRole.isPending ||
                              (!canUpdate.data?.success &&
                                (!canSetRole.data?.success || isSelf))
                            }
                          >
                            {config.localization.saveChanges}
                          </profileForm.AuthFormSubmitButton>
                        )}
                      </profileForm.Subscribe>
                    </div>
                  </profileForm.AuthFormRoot>
                </profileForm.AppForm>
              </TabsContent>
              <TabsContent
                className="min-h-0 overflow-y-auto p-6"
                value="sessions"
              >
                <div className="flex flex-col gap-3">
                  {sessionsPermission.isPending || sessions.isPending ? (
                    skeletonRowIds
                      .slice(0, 3)
                      .map((id) => (
                        <Skeleton
                          className="h-20 w-full"
                          key={`session-${id}`}
                        />
                      ))
                  ) : !sessionsPermission.data?.success ? (
                    <p className="text-sm text-muted-foreground">
                      {config.localization.accessDeniedDescription}
                    </p>
                  ) : sessions.data?.sessions.length ? (
                    <>
                      <Button
                        className="self-end"
                        disabled={
                          canRevoke.isPending ||
                          !canRevoke.data?.success ||
                          isSelf
                        }
                        onClick={() => {
                          setDangerousAction("revokeAll")
                        }}
                        variant="outline"
                      >
                        {config.localization.revokeAllSessions}
                      </Button>
                      {sessions.data.sessions.map((item) => (
                        <div
                          className="flex items-start justify-between gap-3 rounded-none border p-3"
                          key={item.id}
                        >
                          <div className="min-w-0 text-sm">
                            <div className="truncate font-medium">
                              {item.userAgent || config.localization.sessions}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatAdminDateTime(item.createdAt)} ·{" "}
                              {formatAdminDateTime(item.expiresAt)}
                            </div>
                            {config.showIpAddress && item.ipAddress ? (
                              <div className="mt-1 font-mono text-xs text-muted-foreground">
                                {item.ipAddress}
                              </div>
                            ) : null}
                          </div>
                          <Button
                            aria-label={config.localization.revoke}
                            disabled={
                              revokeSession.isPending ||
                              canRevoke.isPending ||
                              !canRevoke.data?.success ||
                              isSelf
                            }
                            onClick={() => {
                              revokeSession.mutate(
                                { sessionToken: item.token },
                                {
                                  onSuccess: () => toast.success("Session revoked.", {
                                    id: `revoke-session-${item.id}`
                                  })
                                }
                              )
                            }}
                            size="icon-sm"
                            variant="ghost"
                          >
                            <Trash2Icon />
                          </Button>
                        </div>
                      ))}
                    </>
                  ) : (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      {config.localization.noSessions}
                    </p>
                  )}
                </div>
              </TabsContent>
              {contributedTabs.map((tab) => {
                const ContributedTab = tab.component
                return (
                  <TabsContent
                    className="min-h-0 overflow-y-auto p-6"
                    key={tab.value}
                    value={tab.value}
                  >
                    <ContributedTab userId={user.id} />
                  </TabsContent>
                )
              })}
            </Tabs>
          ) : (
            <AdminState
              icon={<ShieldAlertIcon />}
              title={config.localization.loadUsersError}
              description={config.localization.loadUsersErrorDescription}
            />
          )}
        </DialogContent>
      </Dialog>
      <PasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        userId={user?.id}
      />
      <AlertDialog
        open={Boolean(dangerousAction)}
        onOpenChange={(value) => {
          if (!value) {
            closeDangerousAction()
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{dangerLabel}</AlertDialogTitle>
            <AlertDialogDescription>{user?.email}</AlertDialogDescription>
          </AlertDialogHeader>
          {dangerousAction === "delete" ? (
            deleteBlockers === null && !deletePreflightError ? (
              <p role="status" className="text-sm text-muted-foreground">
                Checking whether this account can be deleted…
              </p>
            ) : deletePreflightError ? (
              <div className="flex flex-col gap-2">
                <p role="alert" className="text-sm text-destructive">
                  {deletePreflightError}
                </p>
                <Button
                  className="self-start"
                  onClick={() => setPreflightNonce(n => n + 1)}
                  type="button"
                  variant="outline"
                >
                  Try again
                </Button>
              </div>
            ) : deleteBlockers && deleteBlockers.length > 0 ? (
              <div className="flex flex-col gap-2 text-sm">
                <p className="font-medium">This account cannot be deleted yet:</p>
                <ul className="list-disc ps-5">
                  {deleteBlockers.map(blocker => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
                <p className="text-muted-foreground">
                  Ban the account instead to cut access while preserving history.
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No academic history blocks deletion. This permanently deletes
                the account and cannot be undone.
              </p>
            )
          ) : null}
          {dangerousAction === "ban" ? (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="admin-ban-reason">
                  {config.localization.banReason}
                </FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    id="admin-ban-reason"
                    onChange={(event) => {
                      setBanReason(event.target.value)
                    }}
                    value={banReason}
                  />
                </InputGroup>
              </Field>
              <Field>
                <FieldLabel htmlFor="admin-ban-duration">
                  {config.localization.banDuration}
                </FieldLabel>
                <InputGroup>
                  <InputGroupInput
                    id="admin-ban-duration"
                    min="1"
                    onChange={(event) => {
                      setBanDuration(event.target.value)
                    }}
                    step="1"
                    type="number"
                    value={banDuration}
                    aria-invalid={banDurationMessage ? true : undefined}
                    aria-describedby={
                      banDurationMessage
                        ? "admin-ban-duration-hint admin-ban-duration-error"
                        : "admin-ban-duration-hint"
                    }
                  />
                </InputGroup>
                {banDurationMessage ? (
                  <p id="admin-ban-duration-error" role="alert" className="text-xs text-destructive">
                    {banDurationMessage}
                  </p>
                ) : null}
                <p id="admin-ban-duration-hint" className="text-xs text-muted-foreground">
                  {config.localization.banDurationDescription}
                </p>
              </Field>
            </FieldGroup>
          ) : null}
          {dangerousError ? <FieldError>{dangerousError}</FieldError> : null}
          <AlertDialogFooter>
            <AlertDialogCancel>{config.localization.cancel}</AlertDialogCancel>
            {dangerousAction === "delete" &&
            ((deleteBlockers && deleteBlockers.length > 0) || Boolean(dangerousError)) ? (
              <Button
                onClick={() => {
                  remove.reset()
                  setDangerousAction("ban")
                }}
                type="button"
              >
                Ban instead
              </Button>
            ) : (
              <AlertDialogAction
                disabled={
                  isSelf ||
                  dangerousMutation.isPending ||
                  (dangerousAction === "ban" && banDurationSeconds === null) ||
                  (dangerousAction === "delete" &&
                    (deleteBlockers === null || deleteBlockers.length > 0 || Boolean(deletePreflightError)))
                }
                onClick={(event) => {
                  event.preventDefault()
                  confirm()
                }}
                variant={dangerousAction === "delete" ? "destructive" : "default"}
              >
                {dangerLabel}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function PasswordDialog({
  open,
  onOpenChange,
  userId
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId?: string
}) {
  const auth = useAuth<AdminAuthClient>()
  const config = useAuthPlugin(adminPlugin)
  const [password, setPassword] = useState("")
  const [errorMessage, setErrorMessage] = useState<string>()
  const mutation = useMutation(
    setAdminUserPasswordOptions(auth.authClient, () => {
      setTimeout(() => {
        mutation.reset()
      }, 0)
    })
  )
  const close = () => {
    setPassword("")
    setErrorMessage(undefined)
    mutation.reset()
    onOpenChange(false)
  }
  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    setErrorMessage(undefined)
    if (userId)
      mutation.mutate(
        { userId, newPassword: password },
        {
          onError: (error) => {
            setErrorMessage(getAdminErrorMessage(error))
          },
          onSuccess: close
        }
      )
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value) {
          onOpenChange(true)
        } else {
          close()
        }
      }}
    >
      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{config.localization.setPassword}</DialogTitle>
            <DialogDescription>
              {config.localization.userDetails}
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={Boolean(errorMessage)}>
            <FieldLabel htmlFor="admin-new-password">
              {config.localization.password}
            </FieldLabel>
            <InputGroup>
              <InputGroupInput
                aria-invalid={Boolean(errorMessage)}
                autoComplete="new-password"
                id="admin-new-password"
                onChange={(event) => {
                  setPassword(event.target.value)
                }}
                required
                type="password"
                value={password}
              />
            </InputGroup>
            <FieldError>{errorMessage}</FieldError>
          </Field>
          <DialogFooter>
            <Button onClick={close} type="button" variant="outline">
              {config.localization.cancel}
            </Button>
            <Button disabled={!password || mutation.isPending} type="submit">
              {config.localization.setPassword}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
