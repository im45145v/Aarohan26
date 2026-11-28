import mongoose from "mongoose";
import { z } from "zod";
import { loadScriptEnv } from "../src/lib/env";
import { connectDb } from "../src/lib/db";
import { User } from "../src/models/User";
import { College } from "../src/models/College";
import { AuditLog } from "../src/models/AuditLog";

async function main() {
  await loadScriptEnv();
  const [emailArg, roleArg, flag, slug] = process.argv.slice(2);
  const email = z.email().parse(emailArg?.trim().toLowerCase());
  const role = z
    .enum(["participant", "volunteer", "event_manager", "college_poc", "admin"])
    .parse(roleArg);
  if (
    (flag && flag !== "--college") ||
    (flag && !slug) ||
    (!flag && slug) ||
    process.argv.length > 6
  )
    throw new Error("Usage: grant-role EMAIL ROLE [--college SLUG]");
  if ((role === "college_poc") !== Boolean(slug))
    throw new Error("college_poc requires --college; other roles do not accept it.");
  await connectDb();
  const college = slug ? await College.findOne({ slug }) : null;
  if (slug && !college) throw new Error("College not found.");
  const grant = { role, ...(college ? { collegeId: college._id } : {}), grantedAt: new Date() };
  const session = await mongoose.startSession();
  try {
    const granted = await session.withTransaction(async () => {
      const user = await User.findOne({ email, deletedAt: { $exists: false } }).session(session);
      if (!user) throw new Error("User not found.");
      const exists = user.roles.some(
        (item: { role: string; collegeId?: { toString(): string } }) =>
          item.role === role && String(item.collegeId || "") === String(college?._id || ""),
      );
      if (exists) return false;
      user.roles.push(grant);
      await user.save({ session });
      await AuditLog.create(
        [{ action: "role:assign", entityType: "User", entityId: user._id, after: grant }],
        { session },
      );
      return true;
    });
    console.log(granted ? "Role granted." : "Grant already exists.");
  } finally {
    await session.endSession();
  }
}
main()
  .catch((error) => {
    console.error("Grant failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
