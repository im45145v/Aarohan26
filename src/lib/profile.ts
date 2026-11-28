import { z } from "zod";

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && !value.trim() ? undefined : value),
    z.string().trim().max(max).optional(),
  );
const phone = z.preprocess(
  (value) => (typeof value === "string" && !value.trim() ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^(?:\+91[\s-]?)?[6-9]\d{9}$/, "Enter a valid Indian mobile number.")
    .transform((value) => `+91${value.replace(/^\+91[\s-]?/, "")}`)
    .optional(),
);
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), z.enum(values).optional());

export const profileSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name.").max(100),
    collegeId: z.string().regex(/^[a-f\d]{24}$/i, "Choose a college."),
    programme: optionalText(100),
    batch: optionalText(30),
    phone,
    gender: optionalEnum(["male", "female", "other", "prefer not to say"]),
    rollNumber: optionalText(80),
    tshirtSize: optionalEnum(["XS", "S", "M", "L", "XL", "XXL"]),
    emergencyName: optionalText(100),
    emergencyPhone: phone,
    emergencyRelation: optionalText(80),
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
