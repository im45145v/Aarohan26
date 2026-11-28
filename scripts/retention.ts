import mongoose from "mongoose";
import { loadScriptEnv, getDatabaseEnv } from "../src/lib/env";
import { User } from "../src/models/User";
import { deleteIdDocument } from "../src/server/uploads";

await loadScriptEnv();
const env = getDatabaseEnv();
const dryRun = process.argv.includes("--execute") ? false : true;
const days = Number(process.env.RETENTION_DAYS_AFTER_FEST ?? "30");
await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB });

const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const users = await User.find({
  $or: [{ idDocKey: { $exists: true } }, { emergencyContact: { $exists: true } }, { phone: { $exists: true } }],
  updatedAt: { $lte: cutoff },
}).select("+idDocKey phone emergencyContact").lean();

let idDocuments = 0;
let profiles = 0;
for (const user of users) {
  if (user.idDocKey) idDocuments++;
  if (user.phone || user.emergencyContact) profiles++;
  if (!dryRun && user.idDocKey) await deleteIdDocument(user.idDocKey);
  if (!dryRun) {
    await User.updateOne({ _id: user._id }, {
      $unset: { idDocKey: "", emergencyContact: "", phone: "" },
    });
  }
}
await mongoose.disconnect();
console.log(JSON.stringify({ dryRun, cutoff: cutoff.toISOString(), idDocuments, profiles }));
