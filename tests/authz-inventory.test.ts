import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Listing an entry is not evidence that its authorization has been audited.
const routes = `
GET ably/token
GET auth/[...nextauth]
POST auth/[...nextauth]
POST auth/request-code
GET catalog
GET catalog/version
GET certificates
GET chat/[channelId]/messages
POST chat/[channelId]/messages
POST chat/[channelId]/read
GET chat/channels
POST chat/moderation
POST checkout
POST cron/expire-holds
POST cron/publish-announcements
POST cron/reconcile
POST cron/reminders
GET fixtures
GET health
GET ics/event/[slug]
GET ics/my-events
GET inbox
POST inbox/[id]/read
GET me/registrations
GET orders/[id]
POST orders/[id]/reconcile
POST orders/[id]/refund
POST orders/[id]/verify
POST poc/nudge
GET push/subscriptions
POST push/subscriptions
DELETE push/subscriptions
POST registrations/[id]/college-approval
GET scan/manifest
POST scan/sync
GET scores
POST staff/announcements
POST staff/announcements/test
GET staff/audit
POST staff/certificates
GET staff/college
GET staff/college/approvals
GET staff/college/schedule
POST staff/comp
GET staff/comp/teams
GET staff/config
POST staff/config
GET staff/events
PATCH staff/events/[id]/content
GET staff/export
POST staff/export
GET staff/finance
GET staff/fixtures
POST staff/fixtures
POST staff/fixtures/generate
POST staff/fixtures/schedule
POST staff/fixtures/sides
GET staff/moderation
GET staff/registrations
GET staff/registrations/[id]
POST staff/results
GET staff/roles
POST staff/roles
GET staff/teams
GET staff/teams/[id]
GET stars
POST stars
POST teams/[id]/college-approval
GET tickets
POST uploads
POST webhooks/razorpay
`.trim().split("\n");

const actions = `
(app)/events/registration-actions.ts#beginRegistration
(app)/events/registration-actions.ts#previewSelection
(app)/events/registration-actions.ts#saveMissingDetails
(app)/selection/actions.ts#syncSelection
(app)/me/actions.ts#saveProfile
(app)/me/actions.ts#finishUpload
(app)/me/actions.ts#viewIdDocument
(app)/me/actions.ts#logout
(app)/me/actions.ts#deleteAccount
(app)/me/team-actions.ts#manageTeam
`.trim().split("\n");

// These map surfaces to tested policy categories, not proof that each handler
// implements its policy correctly. Route-level regression tests remain necessary.
const policyTests = {
  public: ["tests/authz-matrix.test.ts", "keeps the public fixture read action public"],
  authentication: ["src/server/otp.test.ts", "accepts a correct code once, including on the fifth attempt"],
  self: ["src/lib/authz.test.ts", "allows a participant to edit and read only their own user"],
  certificate: ["tests/authz-matrix.test.ts", "keeps certificates owned by one participant"],
  channel: ["src/lib/authz.test.ts", "scopes chat reads and posts to persisted channel membership"],
  moderation: ["src/lib/authz.test.ts", "limits event and team chat to members, assigned managers and admins"],
  announcement: ["src/lib/authz.test.ts", "limits event-manager announcements to assigned events and user inbox to its owner"],
  staff: ["src/lib/authz.test.ts", "scopes registration lists to assigned events or the POC's college"],
  college: ["tests/authz-matrix.test.ts", "keeps college POC targets isolated"],
  admin: ["src/lib/authz.test.ts", "allows admins to read users and assign roles but not edit another profile"],
  event: ["tests/authz-matrix.test.ts", "allows only admins and assigned managers to edit fixtures and scores"],
  scan: ["src/lib/authz.test.ts", "allows scanner grants only for covered events and keeps volunteer privileges narrow"],
  upload: ["src/server/uploads.test.ts", "allows only the owner and admins to request a signed GET"],
  push: ["tests/push-subscription-authz.test.ts", "keeps an endpoint owned by A immutable when B subscribes or deletes"],
  webhook: ["src/server/payments/gateway.test.ts", "verifies the exact raw webhook bytes and rejects tampering"],
  cron: ["tests/authorization-boundaries.test.ts", "requires the cron secret"],
  disabled: ["tests/authorization-boundaries.test.ts", "keeps POST export disabled"],
} as const;
type Policy = keyof typeof policyTests;
const classifications: Record<Policy, string> = {
  public: `GET catalog
GET catalog/version
GET fixtures
GET health
GET ics/event/[slug]
GET scores`,
  authentication: `GET auth/[...nextauth]
POST auth/[...nextauth]
POST auth/request-code`,
  self: `POST checkout
GET ics/my-events
GET inbox
POST inbox/[id]/read
GET me/registrations
GET orders/[id]
POST orders/[id]/reconcile
POST orders/[id]/verify
GET stars
POST stars
GET tickets
(app)/events/registration-actions.ts#beginRegistration
(app)/events/registration-actions.ts#previewSelection
(app)/events/registration-actions.ts#saveMissingDetails
(app)/selection/actions.ts#syncSelection
(app)/me/actions.ts#saveProfile
(app)/me/actions.ts#finishUpload
(app)/me/actions.ts#logout
(app)/me/actions.ts#deleteAccount
(app)/me/team-actions.ts#manageTeam`,
  certificate: `GET certificates`,
  channel: `GET ably/token
GET chat/[channelId]/messages
POST chat/[channelId]/messages
POST chat/[channelId]/read
GET chat/channels`,
  moderation: `POST chat/moderation
GET staff/moderation`,
  announcement: `POST staff/announcements
POST staff/announcements/test`,
  staff: `GET staff/events
GET staff/registrations
GET staff/registrations/[id]
GET staff/teams
GET staff/teams/[id]`,
  college: `POST poc/nudge
POST registrations/[id]/college-approval
POST teams/[id]/college-approval
GET staff/college
GET staff/college/approvals
GET staff/college/schedule
GET staff/export`,
  admin: `POST orders/[id]/refund
GET staff/audit
POST staff/comp
GET staff/comp/teams
GET staff/config
POST staff/config
GET staff/finance
GET staff/roles
POST staff/roles`,
  event: `POST staff/certificates
PATCH staff/events/[id]/content
GET staff/fixtures
POST staff/fixtures
POST staff/fixtures/generate
POST staff/fixtures/schedule
POST staff/fixtures/sides
POST staff/results`,
  scan: `GET scan/manifest
POST scan/sync`,
  upload: `POST uploads
(app)/me/actions.ts#viewIdDocument`,
  push: `GET push/subscriptions
POST push/subscriptions
DELETE push/subscriptions`,
  webhook: `POST webhooks/razorpay`,
  cron: `POST cron/expire-holds
POST cron/publish-announcements
POST cron/reconcile
POST cron/reminders`,
  disabled: `POST staff/export`,
};

const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const app = resolve("src/app");

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return files(path);
    return entry.isFile() && /\.[jt]sx?$/.test(entry.name) ? [path] : [];
  });
}

function exportedValues(source: ts.SourceFile): string[] {
  const names: string[] = [];
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
        throw new Error(`Unsupported export in ${source.fileName}; inventory it explicitly.`);
      }
      names.push(...statement.exportClause.elements.filter((item) => !item.isTypeOnly).map((item) => item.name.text));
    }
    if (!ts.canHaveModifiers(statement) ||
        !ts.getModifiers(statement)?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name) names.push(statement.name.text);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) throw new Error(`Unsupported export in ${source.fileName}.`);
        names.push(declaration.name.text);
      }
    }
  }
  return names;
}

function hasServerDirective(statements: ts.NodeArray<ts.Statement>) {
  return statements.some((statement) =>
    ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression) &&
    statement.expression.text === "use server",
  );
}

function discoverSources(sources: { path: string; text: string }[]) {
  const foundRoutes: string[] = [];
  const foundActions: string[] = [];
  for (const { path, text } of sources) {
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true,
      path.endsWith(".tsx") ? ts.ScriptKind.TSX : path.endsWith(".jsx") ? ts.ScriptKind.JSX : ts.ScriptKind.TS);
    if (path.startsWith("api/") && /\/route\.[jt]sx?$/.test(path)) {
      for (const name of exportedValues(source)) {
        if (methods.has(name)) foundRoutes.push(`${name} ${path.slice(4).replace(/(^|\/)route\.[jt]sx?$/, "")}`);
      }
    }
    if (hasServerDirective(source.statements)) {
      for (const name of exportedValues(source)) foundActions.push(`${path}#${name}`);
    } else {
      const visit = (node: ts.Node) => {
        if (ts.isBlock(node) && hasServerDirective(node.statements)) {
          foundActions.push(`${path}#inline@${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }
  return { routes: foundRoutes.sort(), actions: foundActions.sort() };
}

function discover(root: string) {
  return discoverSources(files(root).map((file) => ({
    path: relative(root, file).replaceAll("\\", "/"),
    text: readFileSync(file, "utf8"),
  })));
}

function hasActivePolicyTest(file: string, title: string) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  let found = false;
  const visit = (node: ts.Node, skipped = false) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "describe" &&
        ["skip", "todo"].includes(node.expression.name.text)) skipped = true;
    if (!skipped && ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
        node.expression.text === "it" && node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === title) found = true;
    ts.forEachChild(node, (child) => visit(child, skipped));
  };
  visit(source);
  return found;
}

describe("authorization inventory", () => {
  it("requires every API method and server action to be inventoried", () => {
    const actual = discover(app);
    expect(actual.routes).toEqual([...routes].sort());
    expect(actual.actions).toEqual([...actions].sort());
  });

  it("requires exactly one tested policy classification for every inventoried surface", () => {
    const entries = Object.entries(classifications).flatMap(([policy, list]) =>
      list.trim().split("\n").map((entry) => ({ policy: policy as Policy, entry })),
    );
    expect(entries.map(({ entry }) => entry).sort()).toEqual([...routes, ...actions].sort());
    for (const policy of new Set(entries.map((entry) => entry.policy))) {
      const [file, title] = policyTests[policy];
      expect(hasActivePolicyTest(file, title), `${policy}: missing active policy test ${file}#${title}`).toBe(true);
    }
  });

  it("rejects a missing classification or policy test", () => {
    const mapped = Object.values(classifications).flatMap((list) => list.trim().split("\n"));
    expect(mapped.slice(1).sort()).not.toEqual([...routes, ...actions].sort());
    expect(hasActivePolicyTest("tests/authz-matrix.test.ts", "missing policy test")).toBe(false);
  });

  it("detects new route methods and inline server actions", () => {
    const actual = discoverSources([
      { path: "api/new/route.js", text: "export { handler as GET } from './handler';" },
      { path: "page.tsx", text: "export default function Page() { async function save() { 'use server'; } }" },
    ]);
    expect(actual.routes).toEqual(["GET new"]);
    expect(actual.actions).toEqual(["page.tsx#inline@1"]);
  });
});
