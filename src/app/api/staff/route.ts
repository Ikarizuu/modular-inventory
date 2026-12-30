import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/auth/audit";
import { getCurrentAccessContext } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const createStaffSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required.").max(100),
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128),
  locationIds: z.array(z.string().uuid()).default([]),
});

const updateStaffSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string().trim().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
  locationIds: z.array(z.string().uuid()).optional(),
});

async function requireOwnerApi() {
  const context = await getCurrentAccessContext();
  if (!context) {
    return { error: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };
  }
  if (!context.isOwner) {
    return { error: NextResponse.json({ error: "Owner access required." }, { status: 403 }) };
  }
  return { context };
}

export async function GET() {
  const auth = await requireOwnerApi();
  if ("error" in auth) return auth.error;

  const supabase = await createClient();
  const [profilesResult, assignmentsResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("user_id, email, full_name, role, is_active, created_at, updated_at")
      .order("role", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.from("profile_locations").select("user_id, location_id"),
  ]);

  if (profilesResult.error) {
    return NextResponse.json(
      { error: "Could not load accounts." },
      { status: 500 },
    );
  }

  const assignmentMap = new Map<string, string[]>();
  for (const row of assignmentsResult.data ?? []) {
    const existing = assignmentMap.get(row.user_id) ?? [];
    existing.push(row.location_id);
    assignmentMap.set(row.user_id, existing);
  }

  const accounts = (profilesResult.data ?? []).map((profile) => ({
    ...profile,
    location_ids: assignmentMap.get(profile.user_id) ?? [],
  }));

  return NextResponse.json({ accounts });
}

export async function POST(request: NextRequest) {
  const auth = await requireOwnerApi();
  if ("error" in auth) return auth.error;
  const { context } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Check staff details." },
      { status: 400 },
    );
  }

  const { fullName, email, password, locationIds } = parsed.data;

  let adminClient;
  try {
    adminClient = createAdminClient();
  } catch {
    return NextResponse.json(
      {
        error:
          "Server is missing SUPABASE_SERVICE_ROLE_KEY. Add it to .env.local to create staff accounts.",
      },
      { status: 500 },
    );
  }

  const { data: createdAuth, error: authError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

  if (authError || !createdAuth.user) {
    const alreadyExists = authError?.message?.toLowerCase().includes("already");
    return NextResponse.json(
      {
        error: alreadyExists
          ? "An account with this email already exists."
          : "Could not create staff login. Try again.",
      },
      { status: alreadyExists ? 409 : 500 },
    );
  }

  const newUserId = createdAuth.user.id;

  const { error: profileError } = await adminClient.from("profiles").insert({
    user_id: newUserId,
    email,
    full_name: fullName,
    role: "staff",
    is_active: true,
    created_by: context.userId,
  });

  if (profileError) {
    // Roll back auth user so no orphan login stays in Supabase Auth.
    await adminClient.auth.admin.deleteUser(newUserId);
    return NextResponse.json(
      { error: "Could not create staff profile." },
      { status: 500 },
    );
  }

  const uniqueLocationIds = Array.from(new Set(locationIds));
  if (uniqueLocationIds.length > 0) {
    const { error: assignError } = await adminClient
      .from("profile_locations")
      .insert(
        uniqueLocationIds.map((locationId) => ({
          user_id: newUserId,
          location_id: locationId,
          assigned_by: context.userId,
        })),
      );

    if (assignError) {
      return NextResponse.json(
        { error: "Staff account created, but location assignment failed." },
        { status: 500 },
      );
    }
  }

  await writeAuditLog({
    actorId: context.userId,
    action: "staff.created",
    entityType: "profile",
    entityId: newUserId,
    summaryPublic: `Created staff account for ${fullName}`,
    qtyDeltaLabel: `${uniqueLocationIds.length} location${uniqueLocationIds.length === 1 ? "" : "s"}`,
    source: "manual",
    isOwnerOnly: true,
    ownerDetails: {
      beforeState: null,
      afterState: {
        email,
        full_name: fullName,
        role: "staff",
        is_active: true,
        location_ids: uniqueLocationIds,
      },
    },
  });

  return NextResponse.json(
    {
      account: {
        user_id: newUserId,
        email,
        full_name: fullName,
        role: "staff",
        is_active: true,
        location_ids: uniqueLocationIds,
      },
    },
    { status: 201 },
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireOwnerApi();
  if ("error" in auth) return auth.error;
  const { context } = auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = updateStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Check update fields." },
      { status: 400 },
    );
  }

  const { userId, fullName, isActive, locationIds } = parsed.data;
  const supabase = await createClient();

  const { data: targetProfile, error: fetchError } = await supabase
    .from("profiles")
    .select("user_id, email, full_name, role, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (fetchError || !targetProfile) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }

  if (targetProfile.role === "owner") {
    return NextResponse.json(
      { error: "Owner accounts cannot be deactivated or modified here." },
      { status: 400 },
    );
  }

  const patch: { full_name?: string; is_active?: boolean } = {};
  if (fullName !== undefined) patch.full_name = fullName;
  if (isActive !== undefined) patch.is_active = isActive;

  if (Object.keys(patch).length > 0) {
    const { error: updateError } = await supabase
      .from("profiles")
      .update(patch)
      .eq("user_id", userId);

    if (updateError) {
      return NextResponse.json(
        { error: "Could not update staff account." },
        { status: 500 },
      );
    }
  }

  let beforeLocationIds: string[] | undefined;
  let afterLocationIds: string[] | undefined;

  if (locationIds !== undefined) {
    const { data: currentLocs } = await supabase
      .from("profile_locations")
      .select("location_id")
      .eq("user_id", userId);

    beforeLocationIds = (currentLocs ?? []).map(
      (row: { location_id: string }) => row.location_id,
    );
    afterLocationIds = Array.from(new Set(locationIds));

    await supabase.from("profile_locations").delete().eq("user_id", userId);

    if (afterLocationIds.length > 0) {
      const { error: reinsertError } = await supabase
        .from("profile_locations")
        .insert(
          afterLocationIds.map((locationId) => ({
            user_id: userId,
            location_id: locationId,
            assigned_by: context.userId,
          })),
        );

      if (reinsertError) {
        return NextResponse.json(
          { error: "Profile updated, but location assignments failed." },
          { status: 500 },
        );
      }
    }
  }

  const action =
    isActive === false
      ? "staff.deactivated"
      : isActive === true
        ? "staff.reactivated"
        : "staff.updated";

  const summary =
    isActive === false
      ? `Deactivated staff account for ${targetProfile.full_name}`
      : isActive === true
        ? `Reactivated staff account for ${targetProfile.full_name}`
        : `Updated staff account for ${fullName ?? targetProfile.full_name}`;

  await writeAuditLog({
    actorId: context.userId,
    action,
    entityType: "profile",
    entityId: userId,
    summaryPublic: summary,
    source: "manual",
    isOwnerOnly: true,
    ownerDetails: {
      beforeState: {
        full_name: targetProfile.full_name,
        is_active: targetProfile.is_active,
        ...(beforeLocationIds ? { location_ids: beforeLocationIds } : {}),
      },
      afterState: {
        full_name: fullName ?? targetProfile.full_name,
        is_active: isActive ?? targetProfile.is_active,
        ...(afterLocationIds ? { location_ids: afterLocationIds } : {}),
      },
    },
  });

  return NextResponse.json({ ok: true });
}
