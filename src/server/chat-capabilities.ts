import { can, type AuthzUser, type ChatResource } from "@/lib/authz";

type Channel = {
  id: string;
  resource: ChatResource;
};

const objectId = /^[a-f\d]{24}$/i;

/**
 * Callers must resolve resources and membership from the database for the current
 * user. Do not construct these inputs from a request body or a session's roles.
 */
export function subscribeCapabilities(user: AuthzUser, channels: Channel[]) {
  if (!objectId.test(user.id)) throw new Error("Invalid user ID");
  const entries: [string, ["subscribe"]][] = [[`user:${user.id}`, ["subscribe"]]];
  for (const channel of channels) {
    if (!objectId.test(channel.id)) throw new Error("Invalid channel ID");
    if (can(user, "chat:read", { chat: channel.resource })) {
      entries.push([`chat:${channel.id}`, ["subscribe"]]);
    }
  }
  return Object.fromEntries(entries);
}
