/**
 * Warden direct-write mutations for mobile.
 *
 * These mirror the web's TanStack Start server functions (src/lib/operations.functions.ts)
 * but run as direct Supabase client writes that Warden RLS policies already allow.
 * No service-role key — Warden JWT is the auth context on every call.
 *
 * QR scan: SHA-256 via expo-crypto (matches web's sha256Hex helper).
 */
import * as Crypto from "expo-crypto";
import { dispatchNotification } from "@/lib/dispatch-notification";
import { supabase } from "@/lib/supabase";

async function sha256Hex(input: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

// ── Attendance ────────────────────────────────────────────────────────────────

export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "ON_LEAVE";

export interface AttendanceEntry {
  student_id: string;
  status: AttendanceStatus;
  notes?: string;
}

interface BulkMarkParams {
  property_id: string;
  attendance_date: string;
  session?: "DAILY" | "MORNING" | "EVENING";
  entries: AttendanceEntry[];
  tenant_id: string;
}

export async function bulkMarkAttendance(params: BulkMarkParams) {
  const session = params.session ?? "DAILY";
  const rows = params.entries.map((e) => ({
    tenant_id: params.tenant_id,
    property_id: params.property_id,
    block_id: null,
    student_id: e.student_id,
    attendance_date: params.attendance_date,
    session,
    status: e.status,
    source: "BULK" as const,
    notes: e.notes ?? null,
  }));

  const { error } = await supabase
    .from("attendance")
    .upsert(rows, { onConflict: "student_id,attendance_date,session" });
  if (error) throw new Error(error.message);
  return { inserted: rows.length };
}

// ── Gate Pass Decision ────────────────────────────────────────────────────────

interface DecideGatePassParams {
  pass_id: string;
  decision: "APPROVED" | "REJECTED";
  reason?: string;
  userId: string;
}

export async function decideGatePass(params: DecideGatePassParams) {
  const { data: gp, error: gpErr } = await supabase
    .from("gate_passes")
    .select(
      "id, tenant_id, property_id, status, qr_token_hash, pass_number, student_id, expected_return_at, students(full_name, phone)",
    )
    .eq("id", params.pass_id)
    .maybeSingle();
  if (gpErr || !gp) throw new Error("Pass not found");
  if (!["PENDING_WARDEN", "PENDING_PARENT", "DRAFT"].includes(gp.status)) {
    throw new Error(`Cannot decide from status ${gp.status}`);
  }

  const now = new Date().toISOString();
  const patch: Record<string, string | null> =
    params.decision === "REJECTED"
      ? { status: "REJECTED", decision_reason: params.reason ?? null }
      : { status: "APPROVED", warden_approved_by: params.userId, warden_approved_at: now };

  const { error: upErr } = await supabase
    .from("gate_passes")
    .update(patch as never)
    .eq("id", params.pass_id);
  if (upErr) throw new Error(upErr.message);

  await supabase.from("gate_pass_approvals").insert({
    tenant_id: gp.tenant_id,
    property_id: gp.property_id,
    gate_pass_id: gp.id,
    approver_type: "WARDEN",
    approver_user_id: params.userId,
    decision: params.decision,
    reason: params.reason ?? null,
  });

  if (params.decision === "APPROVED") {
    const student = (gp as {
      students?: { full_name?: string | null; phone?: string | null } | null;
    }).students;
    const phone = student?.phone?.trim();
    if (phone) {
      const returnBy = gp.expected_return_at
        ? new Date(gp.expected_return_at).toLocaleString("en-IN", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "-";
      void dispatchNotification({
        channel: "SMS",
        templateKey: "gate_pass_approved",
        recipient: { phone },
        variables: {
          name: student?.full_name ?? "Student",
          pass_id: gp.pass_number ?? gp.id.slice(0, 8),
          return_by: returnBy,
        },
        eventType: "GATE_PASS_APPROVED",
        tenantId: gp.tenant_id,
        propertyId: gp.property_id,
        referenceId: gp.id,
      });
    }
  }

  return { ok: true };
}

// ── QR Gate Scan ──────────────────────────────────────────────────────────────

interface ScanGatePassParams {
  pass_id: string;
  token: string;
  direction: "IN" | "OUT";
  userId: string;
}

export async function scanGatePass(params: ScanGatePassParams) {
  const { data: gp, error: gpErr } = await supabase
    .from("gate_passes")
    .select("id, tenant_id, property_id, block_id, student_id, pass_number, status, qr_token_hash, qr_expires_at, warden_approved_by")
    .eq("id", params.pass_id)
    .maybeSingle();
  if (gpErr || !gp) throw new Error("Pass not found");
  if (!gp.qr_token_hash) throw new Error("Pass has no QR issued");

  if (gp.qr_expires_at && new Date(gp.qr_expires_at) < new Date() && params.direction === "OUT") {
    throw new Error("QR expired");
  }

  const providedHash = await sha256Hex(params.token);
  if (providedHash !== gp.qr_token_hash) throw new Error("Invalid QR token");

  if (params.direction === "OUT" && !["APPROVED", "ACTIVE"].includes(gp.status)) {
    throw new Error(`Cannot check out from status ${gp.status}`);
  }
  if (params.direction === "IN" && gp.status !== "ACTIVE") {
    throw new Error("Pass not currently active");
  }

  const bucket = Math.floor(Date.now() / 60000);
  const idem = `gp:${gp.id}:${params.direction}:${bucket}`;

  const { error: evErr } = await supabase.from("gate_events").insert({
    tenant_id: gp.tenant_id,
    property_id: gp.property_id,
    block_id: gp.block_id,
    student_id: gp.student_id,
    gate_pass_id: gp.id,
    direction: params.direction,
    method: "QR",
    recorded_by: params.userId,
    idempotency_key: idem,
  });
  if (evErr && !evErr.message.includes("duplicate")) throw new Error(evErr.message);

  const now = new Date().toISOString();
  const passPatch =
    params.direction === "OUT"
      ? { status: "ACTIVE", actual_out_at: now }
      : { status: "COMPLETED", actual_in_at: now };
  await supabase.from("gate_passes").update(passPatch as never).eq("id", gp.id);

  try {
    const { data: student } = await supabase
      .from("students")
      .select("full_name, phone")
      .eq("id", gp.student_id)
      .maybeSingle();
    const { data: property } = await supabase
      .from("properties")
      .select("name")
      .eq("id", gp.property_id)
      .maybeSingle();

    const { data: guardians } = await supabase
      .from("student_guardians")
      .select("can_view_gate_events, guardians(phone, profile_id)")
      .eq("student_id", gp.student_id)
      .is("unlinked_at", null);

    for (const g of guardians ?? []) {
      if (!g.can_view_gate_events) continue;
      const guardian = (g as { guardians?: { phone?: string | null; profile_id?: string | null } })
        .guardians;
      if (guardian?.profile_id) {
        void dispatchNotification({
          channel: "IN_APP",
          templateKey: "gate_event",
          recipient: { userId: guardian.profile_id },
          variables: { direction: params.direction, pass_number: gp.pass_number },
          eventType: "GATE_EVENT",
          tenantId: gp.tenant_id,
          propertyId: gp.property_id,
          referenceId: `${gp.id}-${params.direction}-${bucket}`,
        });
      }
    }

    if (params.direction === "IN") {
      const { data: latestEvent } = await supabase
        .from("gate_events")
        .select("is_late, event_at")
        .eq("gate_pass_id", gp.id)
        .eq("direction", "IN")
        .order("event_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestEvent?.is_late) {
        const time = latestEvent.event_at
          ? new Date(latestEvent.event_at).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "-";
        const lateVars = {
          name: student?.full_name ?? "Student",
          property: property?.name ?? "hostel",
          time,
          pass_number: gp.pass_number,
        };
        if (gp.warden_approved_by) {
          void dispatchNotification({
            channel: "IN_APP",
            templateKey: "late_entry",
            recipient: { userId: gp.warden_approved_by },
            variables: lateVars,
            eventType: "LATE_ENTRY",
            tenantId: gp.tenant_id,
            propertyId: gp.property_id,
            referenceId: `${gp.id}-late-${bucket}`,
          });
        }
        for (const g of guardians ?? []) {
          const phone = (g as { guardians?: { phone?: string | null } }).guardians?.phone?.trim();
          if (!phone) continue;
          void dispatchNotification({
            channel: "SMS",
            templateKey: "late_entry",
            recipient: { phone },
            variables: lateVars,
            eventType: "LATE_ENTRY",
            tenantId: gp.tenant_id,
            propertyId: gp.property_id,
            referenceId: `${gp.id}-late-sms-${phone.slice(-4)}-${bucket}`,
          });
        }
      }
    }
  } catch (e) {
    console.warn("[scanGatePass] notify failed", e);
  }

  return { ok: true };
}

// ── Visitor Registration ──────────────────────────────────────────────────────

interface CreateVisitorParams {
  host_student_id: string;
  name: string;
  phone: string;
  purpose: string;
  expected_at?: string;
}

export async function createVisitor(params: CreateVisitorParams) {
  const { data: s, error: sErr } = await supabase
    .from("students")
    .select("id, tenant_id, property_id")
    .eq("id", params.host_student_id)
    .maybeSingle();
  if (sErr || !s) throw new Error("Student not found");

  const { data: v, error } = await supabase
    .from("visitors")
    .insert({
      tenant_id: s.tenant_id,
      property_id: s.property_id,
      host_student_id: s.id,
      name: params.name.trim(),
      phone: params.phone.trim(),
      purpose: params.purpose.trim(),
      expected_at: params.expected_at ?? null,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return v;
}

// ── Visitor Check-in / Check-out ──────────────────────────────────────────────

interface CheckVisitorParams {
  visitor_id: string;
  direction: "IN" | "OUT";
  userId: string;
}

export async function checkVisitor(params: CheckVisitorParams) {
  const { data: v, error: vErr } = await supabase
    .from("visitors")
    .select("id, tenant_id, property_id")
    .eq("id", params.visitor_id)
    .maybeSingle();
  if (vErr || !v) throw new Error("Visitor not found");

  const now = new Date().toISOString();
  const bucket = Math.floor(Date.now() / 60000);
  const idem = `vis:${v.id}:${params.direction}:${bucket}`;

  const { error } = await supabase.from("gate_events").insert({
    tenant_id: v.tenant_id,
    property_id: v.property_id,
    visitor_id: v.id,
    direction: params.direction,
    method: "MANUAL",
    recorded_by: params.userId,
    idempotency_key: idem,
  });
  if (error && !error.message.includes("duplicate")) throw new Error(error.message);

  await supabase
    .from("visitors")
    .update(
      params.direction === "IN"
        ? { status: "CHECKED_IN", checked_in_at: now }
        : { status: "CHECKED_OUT", checked_out_at: now },
    )
    .eq("id", v.id);

  return { ok: true };
}
