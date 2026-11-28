"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { can } from "@/lib/authz";
import { connectDb } from "@/lib/db";
import { profileSchema } from "@/lib/profile";
import { safeReturnPath } from "@/lib/return-path";
import { College } from "@/models/College";
import { User } from "@/models/User";
import { currentUser } from "@/server/current-user";
import { attachUpload, createUpload, deleteIdDocument, getIdDocumentUrl } from "@/server/uploads";

export type ProfileState = { message?: string; ok?: boolean };
export async function saveProfile(_state: ProfileState, form: FormData): Promise<ProfileState> {
  const user = await currentUser();
  if (!user || !can(user, "profile:edit-own", { userId: user.id }))
    return { message: "Please sign in again." };
  const fields = [
    "name",
    "collegeId",
    "programme",
    "batch",
    "phone",
    "gender",
    "rollNumber",
    "tshirtSize",
    "emergencyName",
    "emergencyPhone",
    "emergencyRelation",
  ];
  const input = Object.fromEntries(fields.map((key) => [key, form.get(key) ?? ""]));
  const result = profileSchema.safeParse({
    ...input,
    terms: form.get("terms") === "on",
    marketing: form.get("marketing") === "on",
  });
  if (!result.success)
    return { message: result.error.issues[0]?.message || "Please check your details." };
  const {
    collegeId,
    emergencyName,
    emergencyPhone,
    emergencyRelation,
    terms,
    marketing,
    ...profile
  } = result.data;
  await connectDb();
  if (!(await College.exists({ _id: collegeId })))
    return { message: "Choose an available college." };
  const existing = await User.findById(user.id).select("consent").lean();
  if (!existing) return { message: "Please sign in again." };
  if (!existing.consent?.terms && !terms)
    return { message: "Please accept the terms and privacy notice." };
  const set: Record<string, unknown> = {
    name: profile.name,
    collegeId,
    consent: { terms: true, privacy: true, marketing, at: existing.consent?.at || new Date() },
  };
  const unset: Record<string, 1> = {};
  for (const [key, value] of Object.entries(profile)) {
    if (key === "name") continue;
    if (value === undefined) unset[key] = 1;
    else set[key] = value;
  }
  if (emergencyName && emergencyPhone && emergencyRelation)
    set.emergencyContact = {
      name: emergencyName,
      phone: emergencyPhone,
      relation: emergencyRelation,
    };
  else unset.emergencyContact = 1;
  await User.updateOne(
    { _id: user.id, deletedAt: { $exists: false } },
    { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
  );
  if (form.get("_onboarding") === "1") {
    const next = safeReturnPath(form.get("next"));
    redirect(next ? `/welcome/pick?next=${encodeURIComponent(next)}` : "/welcome/pick");
  }
  revalidatePath("/me");
  return { ok: true, message: "Profile saved." };
}

export async function requestUpload(input: unknown) {
  const user = await currentUser();
  if (!user || !can(user, "profile:edit-own", { userId: user.id }))
    throw new Error("Sign in to upload.");
  return createUpload(user, input);
}
export async function finishUpload(key: unknown) {
  const user = await currentUser();
  if (!user || !can(user, "profile:edit-own", { userId: user.id }))
    throw new Error("Sign in to upload.");
  await attachUpload(user, key);
  revalidatePath("/me");
}
export async function viewIdDocument() {
  const user = await currentUser();
  if (!user) throw new Error("Sign in to view your ID.");
  return getIdDocumentUrl(user, user.id);
}
export async function logout() {
  await signOut({ redirectTo: "/me" });
}
export async function deleteAccount() {
  const user = await currentUser();
  if (!user || !can(user, "profile:edit-own", { userId: user.id }))
    throw new Error("Please sign in again.");
  const record = await User.findById(user.id).select("+idDocKey").lean();
  if (record?.idDocKey) await deleteIdDocument(record.idDocKey);
  await User.updateOne(
    { _id: user.id },
    {
      $set: { deletedAt: new Date() },
      $unset: {
        phone: 1,
        emergencyContact: 1,
        rollNumber: 1,
        idDocKey: 1,
        collegeId: 1,
        programme: 1,
        batch: 1,
        gender: 1,
        tshirtSize: 1,
        roles: 1,
        consent: 1,
        selectedEventIds: 1,
      },
    },
  );
  await signOut({ redirect: false });
  return { ok: true };
}
