import { connectDb } from "@/lib/db";
import { College } from "@/models/College";

export async function getColleges(): Promise<{ id: string; name: string }[]> {
  await connectDb();
  const colleges = await College.find({}, { name: 1 }).sort({ name: 1 }).lean();
  return colleges.map((college: { _id: { toString(): string }; name: string }) => ({
    id: college._id.toString(),
    name: college.name,
  }));
}
