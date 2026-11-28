import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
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

function discover(root: string) {
  const foundRoutes: string[] = [];
  const foundActions: string[] = [];
  for (const file of files(root)) {
    const path = relative(root, file).replaceAll("\\", "/");
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : file.endsWith(".jsx") ? ts.ScriptKind.JSX : ts.ScriptKind.TS);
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

describe("authorization inventory", () => {
  it("requires every API method and server action to be inventoried", () => {
    const actual = discover(app);
    expect(actual.routes).toEqual([...routes].sort());
    expect(actual.actions).toEqual([...actions].sort());
  });

  it("detects new route methods and inline server actions", () => {
    const root = mkdtempSync(join(tmpdir(), "aarohan-authz-inventory-"));
    try {
      mkdirSync(join(root, "api", "new"), { recursive: true });
      writeFileSync(join(root, "api", "new", "route.js"), "export { handler as GET } from './handler';");
      writeFileSync(join(root, "page.tsx"), "export default function Page() { async function save() { 'use server'; } }");
      const actual = discover(root);
      expect(actual.routes).toEqual(["GET new"]);
      expect(actual.actions).toEqual(["page.tsx#inline@1"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
