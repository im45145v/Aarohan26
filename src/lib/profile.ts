import { z } from "zod";

const optionalText = (min: number, max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && !value.trim() ? undefined : value),
    z.string().trim().min(min).max(max).optional(),
  );
const phone = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value.trim().replace(/[\s-]/g, "").replace(/^\+91/, "") || undefined
      : value,
  z
    .string()
    .regex(/^[6-9]\d{9}$/, "Enter a valid Indian mobile number.")
    .transform((value) => `+91${value}`)
    .optional(),
);
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), z.enum(values).optional());

export const profileSchema = z
  .object({
    name: z.string().trim().min(2, "Enter your name.").max(80),
    collegeId: z.string().regex(/^[a-f\d]{24}$/i, "Choose a college."),
    programme: optionalText(1, 100),
    batch: optionalText(1, 30),
    phone,
    gender: optionalEnum(["male", "female", "other", "prefer not to say"]),
    rollNumber: optionalText(1, 30),
    tshirtSize: optionalEnum(["XS", "S", "M", "L", "XL", "XXL"]),
    emergencyName: optionalText(1, 100),
    emergencyPhone: phone,
    emergencyRelation: optionalText(1, 80),
    terms: z.boolean(),
    marketing: z.boolean(),
  })
  .superRefine((value, ctx) => {
    const fields = [value.emergencyName, value.emergencyPhone, value.emergencyRelation];
    if (fields.some(Boolean) && !fields.every(Boolean)) {
      ctx.addIssue({
        code: "custom",
        path: ["emergencyName"],
        message: "Complete all emergency contact fields or leave them blank.",
      });
    }
  });
