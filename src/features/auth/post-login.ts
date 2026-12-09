/**
 * The one post-login pipeline (V2-PLAN Phase 0 step 6, V5/V6/V15). Every entry
 * point — cold start with a saved session, phone OTP, email/password, the
 * access-pending "Refresh" button — goes through `runPostLoginPipeline`:
 *
 *   session
 *     → B5 `post-login-link` (guardian / student / applicant linking; skipped when
 *       not deployed, contract §5.2)
 *     → activateMyInvites (B5a RPC, else the web's direct RLS updates)
 *     → list workspaces: every (role, tenant, property | child) the user holds
 *     → pick the stored workspace (SecureStore) or the web's deterministic default
 *     → resolve permissions for it
 *     → route to the role group.
 *
 * Mirrors web hostylia-residence-hub `post-login.functions.ts`
 * (resolvePostLoginDestination) and `user-role.ts` (fetchResolvedRole), minus
 * everything that needs the service role (that moved to B5) and minus tenant
 * provisioning (web-only, V6). Replaces mobile `auth-session.ts#resolveAndGo`
 * and `user-role.ts#fetchResolvedRole`.
 *
 * Client-side role/permission answers are UI routing and gating only; RLS checks
 * membership per row (V15), so switching workspace on the client is safe.
 */
import type { Href } from "expo-router";

import { studentCan, type StudentModule } from "@/features/permissions/student";
import { resolveStaffPermission } from "@/features/permissions/staff-catalog";
import { toPermissionBag, wardenCan } from "@/features/permissions/warden";
import {
  isNotDeployedError,
  postLoginLinkSelf,
  rpcActivateMyInvites,
} from "@/lib/db.pending";
import { accountantTab, adminTab, parentTab, studentTab, wardenTab } from "@/lib/routes";
import { supabase } from "@/lib/supabase";

import {
  getWorkspaceState,
  readStoredWorkspaceKey,
  setWorkspaceState,
  writeStoredWorkspaceKey,
} from "./workspace-store";

// ─── Types ──────────────────────────────────────────────────────────────────

/** The six Hostylia roles (same as web; never invent a seventh). */
export type WorkspaceRole =
  | "SUPER_ADMIN"
  | "HOSTEL_ADMIN"
  | "ACCOUNTANT"
  | "WARDEN"
  | "STUDENT"
  | "PARENT";

const ROLES: readonly WorkspaceRole[] = [
  "SUPER_ADMIN",
  "HOSTEL_ADMIN",
  "ACCOUNTANT",
  "WARDEN",
  "STUDENT",
  "PARENT",
];

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** One (role, tenant, property | child) combination the signed-in user holds. */
export interface Workspace {
  /** Stable identity, persisted in SecureStore. */
  key: string;
  role: WorkspaceRole;
  /** Null only for SUPER_ADMIN (platform role). */
  tenantId: string | null;
  tenantName: string | null;
  /** Null = tenant-wide (e.g. an admin without a property scope). */
  propertyId: string | null;
  propertyName: string | null;
  blockId: string | null;
  /** STUDENT: own student row. PARENT: the linked child. */
  studentId: string | null;
  studentName: string | null;
  /** PARENT only. */
  guardianId: string | null;
  /** PARENT only: student_guardians.id. */
  guardianLinkId: string | null;
  /** role_assignments.permissions (staff / student rows); {} otherwise. */
  roleBag: Record<string, boolean>;
  /** role_assignments.granted_at, for get_user_role's "latest grant wins". */
  grantedAt: string | null;
}

/** UI gating for the active workspace. RLS remains the enforcement. */
export interface WorkspacePermissions {
  role: WorkspaceRole | null;
  /** Raw bag: role_assignments.permissions, or student_guardians flags for a parent. */
  bag: Record<string, boolean>;
  /**
   * HOSTEL_ADMIN: every key. WARDEN: web warden-permissions port (`gate_any` too).
   * ACCOUNTANT: web useAccountantPermissions port (explicit bag value wins, else
   * finance keys default true), limited to `*_view` / `refunds` / `gate_any`
   * because the mobile portal is read-only (V1).
   * STUDENT: `<module>_<view|edit>` (e.g. `finance_view`). PARENT: student_guardians
   * flag names (e.g. `can_view_finance`). SUPER_ADMIN / none: nothing.
   */
  can: (key: string) => boolean;
}

export type PipelineResult = {
  href: Href;
  workspace: Workspace | null;
  /** B5 was not deployed: an unlinked user may need one web sign-in to finish linking. */
  linkSkipped: boolean;
};

// ─── Routing ────────────────────────────────────────────────────────────────

function toHref(path: string): Href {
  return path as Href;
}

/** Auth screens outside the role groups. */
export const authRoutes = {
  login: toHref("/login"),
  otp: toHref("/otp"),
  accessPending: toHref("/access-pending"),
  webHandoff: toHref("/web-handoff"),
} as const;

/**
 * Entry route of each role portal. Every entry is a unique URL (Phase 1):
 * each portal is a real segment whose first tab is the entry
 * (`/student/home`, `/warden/brief`, `/parent/home`, `/admin/dashboard`,
 * `/accountant/dashboard`).
 */
export function destinationForRole(role: WorkspaceRole | null): Href {
  switch (role) {
    case "SUPER_ADMIN":
      return authRoutes.webHandoff;
    case "HOSTEL_ADMIN":
      return adminTab.dashboard;
    case "ACCOUNTANT":
      return accountantTab.dashboard;
    case "WARDEN":
      return wardenTab.brief;
    case "STUDENT":
      return studentTab.home;
    case "PARENT":
      return parentTab.home;
    default:
      return authRoutes.accessPending;
  }
}

export function destinationForWorkspace(workspace: Workspace | null): Href {
  return destinationForRole(workspace?.role ?? null);
}

// ─── Permissions ────────────────────────────────────────────────────────────

const STUDENT_MODULES: readonly StudentModule[] = [
  "profile",
  "attendance",
  "complaints",
  "notices",
  "finance",
  "gate_passes",
  "mess",
];

/**
 * PORT of web `useAccountantPermissions` (residence-hub src/lib/staff-scope.ts):
 * resolved through the staff permission catalog (PRM1,
 * features/permissions/staff-catalog.ts) — an Accountant holds finance keys and
 * Reports only; an explicit true/false in role_assignments.permissions wins, an
 * absent key is the Accountant default, and any operational key (attendance,
 * gate, students add / edit, ...) is always false. Same key names as web and SQL
 * (`refunds`, never `refunds_view`).
 */
/**
 * Web resolver: what the WEB portal grants (incl. write keys), never what the
 * read-only mobile portal does (`can`). Exported as `accountantModuleGranted`
 * for the "Continue on web" rows only; operational modules are never granted to
 * an Accountant since PRM1, so those rows no longer appear.
 */
export function accountantModuleGranted(bag: Record<string, boolean>, key: string): boolean {
  return accountantEffective(bag, key);
}

function accountantEffective(bag: Record<string, boolean>, key: string): boolean {
  if (key === "gate_any") {
    return accountantEffective(bag, "gate_passes_view") || accountantEffective(bag, "visitors_view");
  }
  return resolveStaffPermission("ACCOUNTANT", bag, key);
}

/**
 * Mobile Accountant portal is read-only (V1): only `*_view` keys, the coarse
 * `refunds` key (web has no `refunds_view`) and the synthetic `gate_any` can be
 * true; write keys are always false here even when the web would grant them.
 */
function accountantCan(bag: Record<string, boolean>, key: string): boolean {
  const readKey = key === "gate_any" || key === "refunds" || key.endsWith("_view");
  return readKey && accountantEffective(bag, key);
}

/** student_guardians portal flags that make up a parent's permission bag. */
const GUARDIAN_FLAG_SELECT =
  "can_view_child_profile, can_view_attendance, can_view_complaints, can_create_complaints, can_edit_own_complaints, can_view_documents, can_view_finance, can_pay_fees, can_view_gate_events, can_view_notices, can_view_room_allocation, can_approve_gate_pass";

function studentKeyCan(bag: Record<string, boolean>, key: string): boolean {
  const match = /^(.+)_(view|edit)$/.exec(key);
  if (!match) return false;
  const [, module, verb] = match;
  const found = STUDENT_MODULES.find((m) => m === module);
  if (!found || (verb !== "view" && verb !== "edit")) return false;
  return studentCan(bag, found, verb);
}

export const NO_PERMISSIONS: WorkspacePermissions = {
  role: null,
  bag: {},
  can: () => false,
};

/** Pure: builds `can()` for a role and its bag. */
export function buildPermissions(
  role: WorkspaceRole | null,
  bag: Record<string, boolean>,
): WorkspacePermissions {
  switch (role) {
    case "HOSTEL_ADMIN":
      return { role, bag, can: () => true };
    case "WARDEN":
      return { role, bag, can: (key) => wardenCan(bag, key) };
    case "ACCOUNTANT":
      return { role, bag, can: (key) => accountantCan(bag, key) };
    case "STUDENT":
      return { role, bag, can: (key) => studentKeyCan(bag, key) };
    case "PARENT":
      return { role, bag, can: (key) => bag[key] === true };
    default:
      return { ...NO_PERMISSIONS, role };
  }
}

/** Reads what the bag needs (parent link flags) and builds the permissions. */
export async function resolvePermissions(
  workspace: Workspace | null,
): Promise<WorkspacePermissions> {
  if (!workspace) return NO_PERMISSIONS;
  if (workspace.role !== "PARENT") return buildPermissions(workspace.role, workspace.roleBag);

  if (!workspace.guardianLinkId) return buildPermissions("PARENT", {});
  const { data, error } = await supabase
    .from("student_guardians")
    .select(GUARDIAN_FLAG_SELECT)
    .eq("id", workspace.guardianLinkId)
    .maybeSingle();
  // Unreadable link → deny everything (fail closed); RLS still decides reads.
  if (error || !data) return buildPermissions("PARENT", {});
  return buildPermissions("PARENT", toPermissionBag(data));
}

// ─── Linking and invite activation ──────────────────────────────────────────

function devWarn(message: string, detail?: unknown) {
  if (__DEV__) console.warn(`[post-login] ${message}`, detail ?? "");
}

/**
 * Port of web `activateMyInvites` (admin-staff.functions.ts): INVITED
 * memberships → ACTIVE and inactive, non-revoked role rows → active, for this
 * user only. Uses B5a `fn_activate_my_invites` when deployed; otherwise the
 * exact web direct updates under RLS (contract §5.2 B5a — the fallback becomes
 * a no-op once S4 drops the self-activate policies). Never blocks sign-in.
 */
export async function activateMyInvites(userId: string): Promise<void> {
  try {
    await rpcActivateMyInvites();
    return;
  } catch (e) {
    if (!isNotDeployedError(e)) {
      devWarn("fn_activate_my_invites failed", e);
      return;
    }
  }
  const nowIso = new Date().toISOString();
  const memberships = await supabase
    .from("tenant_memberships")
    .update({ status: "ACTIVE", joined_at: nowIso })
    .eq("user_id", userId)
    .eq("status", "INVITED");
  if (memberships.error) devWarn("activate memberships failed", memberships.error.message);
  const roles = await supabase
    .from("role_assignments")
    .update({ is_active: true })
    .eq("user_id", userId)
    .eq("is_active", false)
    .is("revoked_at", null);
  if (roles.error) devWarn("activate role_assignments failed", roles.error.message);
}

type LinkOutcome = {
  /** B5 is not deployed (the web finishes linking on its next sign-in). */
  skipped: boolean;
  /** B24 (D-TAKEOVER): an OPEN guardian-link review exists for this user. */
  guardianReviewPending: boolean;
};

/** B5 `post-login-link`. Never throws: linking must never break sign-in (same as web). */
async function linkAccount(): Promise<LinkOutcome> {
  try {
    const res = await postLoginLinkSelf();
    return { skipped: false, guardianReviewPending: res.guardianReviewPending };
  } catch (e) {
    if (isNotDeployedError(e)) return { skipped: true, guardianReviewPending: false };
    devWarn("post-login-link failed", e);
    return { skipped: false, guardianReviewPending: false };
  }
}

// ─── Workspace listing ──────────────────────────────────────────────────────

function workspaceKey(parts: {
  role: WorkspaceRole;
  tenantId: string | null;
  propertyId: string | null;
  studentId: string | null;
}): string {
  return [parts.role, parts.tenantId ?? "-", parts.propertyId ?? "-", parts.studentId ?? "-"].join(
    ":",
  );
}

function emptyWorkspace(role: WorkspaceRole): Omit<Workspace, "key"> {
  return {
    role,
    tenantId: null,
    tenantName: null,
    propertyId: null,
    propertyName: null,
    blockId: null,
    studentId: null,
    studentName: null,
    guardianId: null,
    guardianLinkId: null,
    roleBag: {},
    grantedAt: null,
  };
}

function withKey(ws: Omit<Workspace, "key">): Workspace {
  return { ...ws, key: workspaceKey(ws) };
}

async function nameMap(
  table: "tenants" | "properties",
  ids: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  if (table === "tenants") {
    const { data } = await supabase.from("tenants").select("id, display_name").in("id", ids);
    for (const row of data ?? []) out.set(row.id, row.display_name);
  } else {
    const { data } = await supabase.from("properties").select("id, name").in("id", ids);
    for (const row of data ?? []) out.set(row.id, row.name);
  }
  return out;
}

function byTimeAsc(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export interface WorkspaceListing {
  workspaces: Workspace[];
  /** The web's deterministic default (see `pickDefaultWorkspace`). */
  defaultWorkspace: Workspace | null;
}

/**
 * Every workspace the user holds, all reads under RLS:
 * - SUPER_ADMIN via `is_super_admin` (platform_role_assignments is not client-readable);
 * - one per active, non-revoked `role_assignments` row in a tenant where the
 *   membership is ACTIVE (HOSTEL_ADMIN, ACCOUNTANT, WARDEN, STUDENT);
 * - one PARENT workspace per linked child (`fn_parent_linked_children`, which
 *   applies the guardian + link portal flags and `unlinked_at is null`);
 * - the web fallbacks: an own `students` row when nothing else resolved.
 *
 * Web rule kept: a STUDENT role with no student row linked to this user, while
 * the user has a guardian link, is a parent — that STUDENT role is dropped.
 */
export async function listWorkspaces(userId: string): Promise<WorkspaceListing> {
  const [superRes, membershipsRes, rolesRes, studentsRes, guardiansRes, childrenRes] =
    await Promise.all([
      supabase.rpc("is_super_admin", { _user_id: userId }),
      supabase
        .from("tenant_memberships")
        .select("tenant_id, joined_at, created_at")
        .eq("user_id", userId)
        .eq("status", "ACTIVE"),
      supabase
        .from("role_assignments")
        .select("id, role, tenant_id, property_id, block_id, permissions, granted_at")
        .eq("user_id", userId)
        .eq("is_active", true)
        .is("revoked_at", null),
      supabase
        .from("students")
        .select("id, tenant_id, property_id, full_name")
        .eq("profile_id", userId)
        .is("deleted_at", null),
      supabase
        .from("guardians")
        .select("id")
        .eq("profile_id", userId)
        .is("deleted_at", null)
        .limit(1),
      supabase.rpc("fn_parent_linked_children"),
    ]);

  // Every read decides the destination, so a failed one must surface as the
  // Retry / Sign out state, never as a wrong role (e.g. a parent sent to Access
  // Pending, or a super admin to their tenant role).
  for (const res of [superRes, membershipsRes, rolesRes, studentsRes, guardiansRes, childrenRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  const isSuperAdmin = superRes.data === true;
  const memberships = [...(membershipsRes.data ?? [])].sort(
    (a, b) => byTimeAsc(a.created_at, b.created_at) || a.tenant_id.localeCompare(b.tenant_id),
  );
  const activeTenants = new Set(memberships.map((m) => m.tenant_id));
  const ownStudents = studentsRes.data ?? [];
  const hasGuardianLink = (guardiansRes.data ?? []).length > 0;
  const guardianOnly = hasGuardianLink && ownStudents.length === 0;
  const children = childrenRes.data ?? [];

  const roleRows = (rolesRes.data ?? []).filter(
    (r) => activeTenants.has(r.tenant_id) && isWorkspaceRole(r.role) && r.role !== "PARENT",
  );

  const tenantIds = new Set<string>([
    ...roleRows.map((r) => r.tenant_id),
    ...ownStudents.map((s) => s.tenant_id),
  ]);
  const propertyIds = new Set<string>([
    ...roleRows.flatMap((r) => (r.property_id ? [r.property_id] : [])),
    ...ownStudents.flatMap((s) => (s.property_id ? [s.property_id] : [])),
  ]);
  const [tenantNames, propertyNames] = await Promise.all([
    nameMap("tenants", [...tenantIds]),
    nameMap("properties", [...propertyIds]),
  ]);

  const out = new Map<string, Workspace>();
  const add = (ws: Workspace) => {
    if (!out.has(ws.key)) out.set(ws.key, ws);
  };

  if (isSuperAdmin) add(withKey(emptyWorkspace("SUPER_ADMIN")));

  for (const row of roleRows) {
    if (!isWorkspaceRole(row.role)) continue;
    if (row.role === "STUDENT" && guardianOnly) continue;
    const ownStudent =
      row.role === "STUDENT"
        ? (ownStudents.find(
            (s) => s.tenant_id === row.tenant_id && s.property_id === row.property_id,
          ) ?? ownStudents.find((s) => s.tenant_id === row.tenant_id))
        : undefined;
    const propertyId = ownStudent?.property_id ?? row.property_id;
    add(
      withKey({
        ...emptyWorkspace(row.role),
        tenantId: row.tenant_id,
        tenantName: tenantNames.get(row.tenant_id) ?? null,
        propertyId,
        propertyName: propertyId ? (propertyNames.get(propertyId) ?? null) : null,
        blockId: row.block_id,
        studentId: ownStudent?.id ?? null,
        studentName: ownStudent?.full_name ?? null,
        roleBag: toPermissionBag(row.permissions),
        grantedAt: row.granted_at,
      }),
    );
  }

  for (const child of children) {
    add(
      withKey({
        ...emptyWorkspace("PARENT"),
        tenantId: child.tenant_id,
        propertyId: child.property_id,
        propertyName: child.property_name,
        studentId: child.student_id,
        studentName: child.student_name,
        guardianId: child.guardian_id,
        guardianLinkId: child.link_id,
      }),
    );
  }

  // Web fallback (user-role.ts): an own student row with nothing else resolved.
  if (out.size === 0) {
    for (const s of ownStudents) {
      add(
        withKey({
          ...emptyWorkspace("STUDENT"),
          tenantId: s.tenant_id,
          tenantName: tenantNames.get(s.tenant_id) ?? null,
          propertyId: s.property_id,
          propertyName: s.property_id ? (propertyNames.get(s.property_id) ?? null) : null,
          studentId: s.id,
          studentName: s.full_name,
        }),
      );
    }
  }

  const workspaces = [...out.values()];
  return {
    workspaces,
    defaultWorkspace: pickDefaultWorkspace({
      workspaces,
      memberships,
      roleRows,
      guardianOnly,
    }),
  };
}

/**
 * The web's default, made deterministic:
 * 1. SUPER_ADMIN (web always lands a super admin on the platform console).
 * 2. The first ACTIVE membership (oldest) → that tenant's most recently granted
 *    active role (`get_user_role`); a STUDENT role there for a guardian-only
 *    user becomes the parent workspace.
 * 3. A parent workspace (first child: primary link first, as the RPC orders).
 * 4. Any remaining workspace (the own-student fallback).
 */
function pickDefaultWorkspace(input: {
  workspaces: Workspace[];
  memberships: { tenant_id: string }[];
  roleRows: { role: string; tenant_id: string; property_id: string | null; granted_at: string }[];
  guardianOnly: boolean;
}): Workspace | null {
  const { workspaces, memberships, roleRows, guardianOnly } = input;
  const superAdmin = workspaces.find((w) => w.role === "SUPER_ADMIN");
  if (superAdmin) return superAdmin;

  const firstParent = workspaces.find((w) => w.role === "PARENT") ?? null;

  for (const m of memberships) {
    const latest = roleRows
      .filter((r) => r.tenant_id === m.tenant_id)
      .sort((a, b) => byTimeAsc(b.granted_at, a.granted_at))[0];
    if (!latest) continue;
    if (latest.role === "STUDENT" && guardianOnly && firstParent) return firstParent;
    const match = workspaces.find(
      (w) =>
        w.role === latest.role &&
        w.tenantId === latest.tenant_id &&
        w.grantedAt === latest.granted_at,
    );
    if (match) return match;
    const sameRole = workspaces.find((w) => w.role === latest.role && w.tenantId === m.tenant_id);
    if (sameRole) return sameRole;
  }

  return firstParent ?? workspaces[0] ?? null;
}

/** True when the Profile workspace switcher should show (V15: >1 role or tenant). */
export function hasMultipleRolesOrTenants(workspaces: Workspace[]): boolean {
  const combos = new Set(workspaces.map((w) => `${w.role}:${w.tenantId ?? "-"}`));
  return combos.size > 1;
}

// ─── Pipeline ───────────────────────────────────────────────────────────────

let inflight: { userId: string; promise: Promise<PipelineResult> } | null = null;
/** Bumped per run; only the latest run may publish to the store. */
let latestRunId = 0;

/**
 * True when a run's result may still be published: it is the newest run, the
 * store was not cleared meanwhile (sign-out sets `signed_out`), and the session
 * still belongs to the user the run started for.
 */
async function isStillCurrent(runId: number, userId: string): Promise<boolean> {
  if (runId !== latestRunId) return false;
  const current = getWorkspaceState();
  if (current.status !== "resolving" || current.userId !== userId) return false;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id === userId;
}

/**
 * What a run that may not publish returns: the newer run's result when a forced
 * re-run for the same user superseded it, otherwise "go to login".
 */
function droppedResult(runId: number, userId: string): Promise<PipelineResult> {
  if (runId !== latestRunId && inflight && inflight.userId === userId) return inflight.promise;
  return Promise.resolve({ href: authRoutes.login, workspace: null, linkSkipped: false });
}

/**
 * Runs the whole pipeline for the current session and publishes the result to
 * the workspace store. Concurrent calls for the same user share one run unless
 * `force` (the access-pending Refresh button).
 */
export function runPostLoginPipeline(opts?: { force?: boolean }): Promise<PipelineResult> {
  const run = async (): Promise<PipelineResult> => {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id ?? null;
    if (!userId) {
      setWorkspaceState({ status: "signed_out" });
      return { href: authRoutes.login, workspace: null, linkSkipped: false };
    }
    if (inflight && inflight.userId === userId && !opts?.force) return inflight.promise;

    latestRunId += 1;
    const runId = latestRunId;
    const promise = (async (): Promise<PipelineResult> => {
      setWorkspaceState({ status: "resolving", userId });
      try {
        const link = await linkAccount();
        await activateMyInvites(userId);
        const listing = await listWorkspaces(userId);
        const storedKey = await readStoredWorkspaceKey(userId);
        const active =
          listing.workspaces.find((w) => w.key === storedKey) ?? listing.defaultWorkspace;
        const permissions = await resolvePermissions(active);
        // Signed out (or another user signed in) while this ran: RLS reads after
        // the token is gone come back empty without an error, so never publish.
        if (!(await isStillCurrent(runId, userId))) return droppedResult(runId, userId);
        setWorkspaceState({
          status: "ready",
          userId,
          workspaces: listing.workspaces,
          active,
          permissions,
          linkSkipped: link.skipped,
          guardianReviewPending: link.guardianReviewPending,
        });
        return {
          href: destinationForWorkspace(active),
          workspace: active,
          linkSkipped: link.skipped,
        };
      } catch (e) {
        if (!(await isStillCurrent(runId, userId))) return droppedResult(runId, userId);
        const message = e instanceof Error ? e.message : String(e);
        setWorkspaceState({ status: "error", userId, message });
        throw e;
      }
    })();
    inflight = { userId, promise };
    promise.finally(() => {
      if (inflight?.promise === promise) inflight = null;
    }).catch(() => undefined);
    return promise;
  };
  return run();
}

/**
 * Starts the pipeline if the store has nothing for the current session yet
 * (`idle`: cold start). Used by `useWorkspace()` so a screen reached without the
 * index gate (e.g. a deep link) still resolves its workspace. Errors land in the
 * store. A no-op after sign-out (`signed_out`): every sign-in path (login, OTP,
 * index, access-pending) runs the pipeline explicitly, and starting it here
 * would race the sign-out while the session still exists.
 */
export function ensureWorkspace(): void {
  const state = getWorkspaceState();
  if (state.status !== "idle") return;
  runPostLoginPipeline().catch(() => undefined);
}

/** A workspace switch that is resolved but not yet published. */
export interface PreparedWorkspace {
  workspace: Workspace;
  permissions: WorkspacePermissions;
  /** Publishes it; returns false when the session/state moved on meanwhile. */
  commit: () => boolean;
}

/**
 * Step 1 of a workspace switch: persists `key` as the selection and re-runs
 * permission resolution for it, WITHOUT publishing. The caller publishes with
 * `commit()` in the same tick as it resets navigation, so the old shell never
 * renders against the new workspace (see `useWorkspace().switchWorkspace`).
 */
export async function prepareWorkspace(key: string): Promise<PreparedWorkspace | null> {
  const state = getWorkspaceState();
  if (state.status !== "ready") return null;
  const next = state.workspaces.find((w) => w.key === key);
  if (!next) return null;
  await writeStoredWorkspaceKey(state.userId, next.key);
  const permissions = await resolvePermissions(next);
  return {
    workspace: next,
    permissions,
    commit: () => {
      const current = getWorkspaceState();
      // Signed out or re-resolved for another user while permissions loaded.
      if (current.status !== "ready" || current.userId !== state.userId) return false;
      setWorkspaceState({ ...current, active: next, permissions });
      return true;
    },
  };
}

/**
 * Makes `key` the active workspace: persists it, resolves its permissions and
 * publishes it. Prefer `useWorkspace().switchWorkspace`, which also clears the
 * query cache and remounts the shell.
 */
export async function activateWorkspace(key: string): Promise<Workspace | null> {
  const prepared = await prepareWorkspace(key);
  if (!prepared || !prepared.commit()) return null;
  return prepared.workspace;
}

/**
 * Root navigator route of each role portal (`app/<segment>/_layout.tsx`), for
 * the navigation reset on a workspace switch. Null = not a role shell.
 */
export function shellRouteName(role: WorkspaceRole | null): string | null {
  switch (role) {
    case "STUDENT":
      return "student";
    case "WARDEN":
      return "warden";
    case "PARENT":
      return "parent";
    case "HOSTEL_ADMIN":
      return "admin";
    case "ACCOUNTANT":
      return "accountant";
    default:
      return null;
  }
}
