"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { clearPrivateOfflineData } from "@/lib/offline-db";
import { requestUpload, UploadRateLimitError } from "@/lib/upload-client";
import { saveProfile, finishUpload, viewIdDocument, deleteAccount } from "./actions";

export type ProfileValues = {
  name: string;
  email: string;
  collegeId: string;
  programme: string;
  batch: string;
  phone: string;
  gender: string;
  rollNumber: string;
  tshirtSize: string;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelation: string;
  acceptedTerms: boolean;
  marketing: boolean;
  hasId: boolean;
};
const input =
  "mt-2 min-h-11 w-full rounded-card border border-input-border bg-surface px-3 text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent";
function Field({
  name,
  label,
  reason,
  value,
  type = "text",
  autoComplete,
}: {
  name: string;
  label: string;
  reason: string;
  value: string;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <div>
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={value}
        required={name === "name"}
        className={input}
      />
      <p className="text-muted mt-1 text-xs">{reason}</p>
    </div>
  );
}
function Select({
  name,
  label,
  reason,
  value,
  options,
  required,
}: {
  name: string;
  label: string;
  reason: string;
  value: string;
  options: { value: string; label: string }[];
  required?: boolean;
}) {
  return (
    <div>
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      <select id={name} name={name} defaultValue={value} required={required} className={input}>
        <option value="">Choose {label.toLowerCase()}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <p className="text-muted mt-1 text-xs">{reason}</p>
    </div>
  );
}
export function ProfileForm({
  userId,
  values,
  colleges,
}: {
  userId: string;
  values: ProfileValues;
  colleges: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [state, submit, pending] = useActionState(saveProfile, {});
  const [uploadMessage, setUploadMessage] = useState("");
  const [deleteMessage, setDeleteMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [hasId, setHasId] = useState(values.hasId);
  async function upload(file: File) {
    if (
      file.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "application/pdf"].includes(file.type)
    ) {
      setUploadMessage("Choose a JPEG, PNG or PDF no larger than 5 MB.");
      return;
    }
    setUploading(true);
    setUploadMessage("");
    try {
      const digest = new Uint8Array(
        await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
      );
      const checksum = btoa(String.fromCharCode(...digest));
      const { key, url } = await requestUpload({ type: file.type, size: file.size, checksum });
      const response = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed.");
      await finishUpload(key);
      setHasId(true);
      setUploadMessage("College ID uploaded.");
    } catch (error) {
      setUploadMessage(error instanceof UploadRateLimitError
        ? "Too many upload attempts. Please wait a minute and try again."
        : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }
  return (
    <>
      <form action={submit} className="rounded-hero bg-surface mt-6 space-y-5 border p-5">
        <Field
          name="name"
          label="Name"
          reason="Used to identify you at your matches."
          value={values.name}
          autoComplete="name"
        />
        <div>
          <p className="font-semibold">Email</p>
          <p className="mt-1">{values.email}</p>
          <p className="text-muted mt-1 text-xs">Used to sign you in.</p>
        </div>
        <Select
          name="collegeId"
          label="College"
          reason="Used to place you with your college."
          value={values.collegeId}
          required
          options={colleges.map((c) => ({ value: c.id, label: c.name }))}
        />
        <Field
          name="programme"
          label="Programme (optional)"
          reason="Used when an event checks eligibility."
          value={values.programme}
        />
        <Field
          name="batch"
          label="Batch / year (optional)"
          reason="Used when an event checks eligibility."
          value={values.batch}
        />
        <Field
          name="phone"
          label="Phone (optional)"
          reason="Used to contact you about your matches."
          value={values.phone}
          type="tel"
          autoComplete="tel"
        />
        <Select
          name="gender"
          label="Gender (optional)"
          reason="Used only for events with gender categories."
          value={values.gender}
          options={["male", "female", "other", "prefer not to say"].map((v) => ({
            value: v,
            label: v[0].toUpperCase() + v.slice(1),
          }))}
        />
        <Field
          name="rollNumber"
          label="Roll number (optional)"
          reason="Used to verify your college identity when needed."
          value={values.rollNumber}
        />
        <Select
          name="tshirtSize"
          label="T-shirt size (optional)"
          reason="Used if an event provides a T-shirt."
          value={values.tshirtSize}
          options={["XS", "S", "M", "L", "XL", "XXL"].map((v) => ({ value: v, label: v }))}
        />
        <fieldset className="space-y-4">
          <legend className="font-bold">Emergency contact (optional)</legend>
          <Field
            name="emergencyName"
            label="Contact name"
            reason="Used to reach someone if you need help."
            value={values.emergencyName}
          />
          <Field
            name="emergencyPhone"
            label="Contact phone"
            reason="Used to reach your emergency contact."
            value={values.emergencyPhone}
            type="tel"
          />
          <Field
            name="emergencyRelation"
            label="Relationship"
            reason="Helps us understand who to contact."
            value={values.emergencyRelation}
          />
        </fieldset>
        {!values.acceptedTerms && (
          <label className="flex items-start gap-3">
            <input type="checkbox" name="terms" required className="mt-1 size-5" />
            <span>
              I agree to the{" "}
              <Link className="text-accent underline" href="/terms">
                terms
              </Link>{" "}
              and{" "}
              <Link className="text-accent underline" href="/privacy">
                privacy notice
              </Link>
              .
            </span>
          </label>
        )}
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="marketing"
            defaultChecked={values.marketing}
            className="mt-1 size-5"
          />
          <span>Send me optional fest updates by email.</span>
        </label>
        <Button size="sm" disabled={pending}>
          Save profile
        </Button>
        {state.message && (
          <p role="status" className={state.ok ? "text-success" : "text-error"}>
            {state.message}
          </p>
        )}
      </form>
      <section className="rounded-hero bg-surface mt-6 border p-5">
        <h3 className="font-bold">College ID (optional)</h3>
        <p className="text-muted mt-1 text-xs">
          Used to verify your college when an event requires it. JPEG, PNG or PDF; up to 5 MB.
        </p>
        <input
          aria-label="Upload college ID"
          className="mt-3 block min-h-11 w-full text-sm"
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          disabled={uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        {hasId && (
          <button
            className="text-accent min-h-11 underline"
            type="button"
            onClick={async () => {
              const tab = window.open("", "_blank");
              if (!tab) {
                setUploadMessage("Allow pop-ups to view your ID.");
                return;
              }
              tab.opener = null;
              try {
                const url = await viewIdDocument();
                if (url) tab.location.replace(url);
                else {
                  tab.close();
                  setUploadMessage("No ID is available.");
                }
              } catch {
                tab.close();
                setUploadMessage("Couldn't open your ID. Please try again.");
              }
            }}
          >
            View uploaded ID
          </button>
        )}
        {uploadMessage && (
          <p role="status" className="text-muted text-sm">
            {uploadMessage}
          </p>
        )}
      </section>
      <section className="rounded-hero bg-surface mt-6 border p-5">
        <h3 className="font-bold">Delete my account</h3>
        <p className="text-muted mt-1 text-sm">
          This removes your profile details. Your name and email may be retained for financial
          records.
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={async () => {
            if (window.confirm("Delete your account and profile details?")) {
              try {
                await clearPrivateOfflineData(userId);
                await deleteAccount();
                router.replace("/me");
                router.refresh();
              } catch {
                setDeleteMessage("Couldn't delete your account. Please try again.");
              }
            }
          }}
        >
          Delete my account
        </Button>
        {deleteMessage && (
          <p role="alert" className="text-error mt-2">
            {deleteMessage}
          </p>
        )}
      </section>
    </>
  );
}
