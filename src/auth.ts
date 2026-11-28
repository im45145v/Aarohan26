import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getAuthEnv } from "@/lib/env";
import { connectDb } from "@/lib/db";
import { User } from "@/models/User";
import { AuditLog } from "@/models/AuditLog";
import { verifyOtp } from "@/server/otp";
import mongoose from "mongoose";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/sign-in" },
  providers: [
    Credentials({
      credentials: { email: {}, code: {} },
      async authorize(credentials, request) {
        // The deployment proxy must overwrite this header; see docs/progress.md.
        const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
        const email = await verifyOtp(credentials.email, credentials.code, ip);
        if (!email) return null;
        await connectDb();
        await User.init();
        const existing = await User.findOne({ email });
        if (existing) return existing.deletedAt ? null : { id: String(existing._id) };
        const bootstrap = (getAuthEnv().ADMIN_BOOTSTRAP_EMAILS || "")
          .split(",")
          .map((item) => item.trim().toLowerCase())
          .includes(email);
        try {
          if (!bootstrap) {
            const user = await User.create({ email });
            return { id: String(user._id) };
          }
          // The privilege and audit record commit together. Atlas supports transactions.
          const session = await mongoose.startSession();
          try {
            return await session.withTransaction(async () => {
              const [user] = await User.create(
                [{ email, roles: [{ role: "admin", grantedAt: new Date() }] }],
                { session },
              );
              await AuditLog.create(
                [
                  {
                    action: "role:assign",
                    entityType: "User",
                    entityId: user._id,
                    after: { role: "admin", source: "bootstrap" },
                  },
                ],
                { session },
              );
              return { id: String(user._id) };
            });
          } finally {
            await session.endSession();
          }
        } catch (error) {
          if (
            typeof error !== "object" ||
            error === null ||
            !("code" in error) ||
            error.code !== 11000
          )
            throw error;
          const user = await User.findOne({ email, deletedAt: { $exists: false } });
          return user ? { id: String(user._id) } : null;
        }
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) return { sub: user.id };
      return token;
    },
    session({ session, token }) {
      return { expires: session.expires, user: { id: token.sub! } };
    },
  },
});
