"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { finishUpload } from "@/app/(app)/me/actions";
import { saveMissingDetails } from "@/app/(app)/events/registration-actions";
import { requestUpload, UploadRateLimitError } from "@/lib/upload-client";

const input = "border-input-border mt-1 min-h-11 w-full rounded-card border px-3";
const labels: Record<string, string> = {
  name: "Name",
  programme: "Programme",
  phone: "Phone",
  rollNumber: "Roll number",
  emergencyName: "Contact name",
  emergencyPhone: "Contact phone",
  emergencyRelation: "Relationship",
};
export function MissingFields({
  missing,
  eventId,
  colleges,
  needsTerms,
  onSaved,
}: {
  missing: string[];
  eventId: string | string[];
  colleges: { id: string; name: string }[];
  needsTerms: boolean;
  onSaved: () => void;
}) {
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  async function upload(file: File) {
    if (
      file.size > 5 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "application/pdf"].includes(file.type)
    ) {
      setMessage("Choose a JPEG, PNG or PDF no larger than 5 MB.");
      return;
    }
    setUploading(true);
    setMessage("");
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
      setUploaded(true);
    } catch (error) {
      setMessage(error instanceof UploadRateLimitError
        ? "Too many upload attempts. Please wait a minute and try again."
        : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }
  const textFields = missing.flatMap((field) =>
    field === "emergencyContact"
      ? ["emergencyName", "emergencyPhone", "emergencyRelation"]
      : labels[field]
        ? [field]
        : [],
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const fields = Object.fromEntries(
          [...data.entries()].filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        );
        start(async () => {
          const result = await saveMissingDetails(eventId, {
            fields,
            terms: data.get("terms") === "on",
          });
          if (result.ok) {
            setWarning(result.warnings?.[0] ?? "");
            onSaved();
          }
          else setMessage(result.message ?? "Check your details.");
        });
      }}
    >
      <p className="font-bold">Add the details this event needs</p>
      {warning && <p role="status" className="text-offline text-sm">{warning}</p>}
      {textFields.map((field) => (
        <label key={field} className="block text-sm font-semibold">
          {labels[field]}
          <input
            className={input}
            name={field}
            type={field.toLowerCase().includes("phone") ? "tel" : "text"}
            required
          />
          <span className="text-muted mt-1 block text-xs">
            Used to check eligibility and support you at your matches.
          </span>
        </label>
      ))}
      {missing.includes("college") && (
        <label className="block text-sm font-semibold">
          College
          <select name="collegeId" required defaultValue="" className={input}>
            <option value="">Choose college</option>
            {colleges.map((college) => (
              <option value={college.id} key={college.id}>
                {college.name}
              </option>
            ))}
          </select>
          <span className="text-muted mt-1 block text-xs">
            Used to place you with your college.
          </span>
        </label>
      )}
      {missing.includes("gender") && (
        <label className="block text-sm font-semibold">
          Gender
          <select name="gender" required defaultValue="" className={input}>
            <option value="">Choose gender</option>
            {["male", "female", "other", "prefer not to say"].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <span className="text-muted mt-1 block text-xs">
            Used only for events with gender categories.
          </span>
        </label>
      )}
      {missing.includes("tshirtSize") && (
        <label className="block text-sm font-semibold">
          T-shirt size
          <select name="tshirtSize" required defaultValue="" className={input}>
            <option value="">Choose size</option>
            {["XS", "S", "M", "L", "XL", "XXL"].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <span className="text-muted mt-1 block text-xs">
            Used if the event provides a T-shirt.
          </span>
        </label>
      )}
      {missing.includes("idDoc") && (
        <label className="block text-sm font-semibold">
          College ID
          <input
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            className="mt-2 block"
            disabled={uploading}
            onChange={(event) => {
              if (event.target.files?.[0]) void upload(event.target.files[0]);
            }}
          />
          <span className="text-muted mt-1 block text-xs">
            Used to verify your college identity. {uploaded && "Uploaded."}
          </span>
        </label>
      )}
      {needsTerms && (
        <label className="flex items-start gap-2 text-sm">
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
      <Button disabled={pending || uploading || (missing.includes("idDoc") && !uploaded)} size="sm">
        Save details
      </Button>
      {message && (
        <p role="alert" className="text-error text-sm">
          {message}
        </p>
      )}
    </form>
  );
}
