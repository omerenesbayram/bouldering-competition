// The OpenAPI description of the API, served at GET /api/v1/openapi.json.
//
// OpenAPI is the standard way to describe an HTTP API, so tools can read it: generate a typed
// client for a mobile app, or show interactive docs. The response shapes are not written twice:
// they come from the zod schemas in routes/public-schemas.ts, which zod 4 can turn into JSON
// Schema itself (every schema there with `.meta({ id })` becomes a named component).
//
// When you add an endpoint, add it to `paths` below. Staff endpoints are described too: knowing
// they exist gives nobody access, and a future staff app needs them.

import { z } from "zod";
import { publicSignupBody, signupFields } from "./registration/rules";
import * as publicSchemas from "./routes/public-schemas";
import * as staffSchemas from "./routes/staff-schemas";

type Parameter = {
  name: string;
  in: "path" | "query";
  required: boolean;
  description: string;
  schema: object;
};

const yearParameter: Parameter = {
  name: "year",
  in: "path",
  required: true,
  description: "The edition's year, e.g. 2027",
  schema: { type: "integer" },
};
const kindParameter: Parameter = {
  name: "kind",
  in: "path",
  required: true,
  description: "The round",
  schema: { type: "string", enum: ["open", "semi", "final"] },
};
const categoryParameter: Parameter = {
  name: "category",
  in: "query",
  required: false,
  description: "Only this category (e.g. women). Default: every category",
  schema: { type: "string" },
};

// One GET endpoint: what it returns, and which error codes it can answer with.
function getOperation(summary: string, parameters: Parameter[], schemaId: string, errors: string[]) {
  const responses: Record<string, object> = {
    "200": {
      description: "OK",
      content: { "application/json": { schema: { $ref: `#/components/schemas/${schemaId}` } } },
    },
  };
  if (errors.length > 0) {
    responses["404"] = {
      description: `Not found. Error codes: ${errors.join(", ")}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } },
    };
  }
  return { get: { summary, parameters, responses } };
}

// A request body, described from the zod schema the endpoint checks it with. "input" describes
// what the caller sends (before zod trims and lower-cases it).
function jsonBody(schema: z.ZodType) {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
  void $schema;
  return { required: true, content: { "application/json": { schema: rest } } };
}

function errorResponse(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } },
  };
}

// An endpoint that takes or changes something: its body, its answer, and its errors by status.
function writeOperation(options: {
  summary: string;
  parameters: Parameter[];
  body?: z.ZodType;
  status: number;
  schemaId: string | null; // null: the answer has no body
  errors: Record<number, string[]>;
  staff?: boolean;
}) {
  const responses: Record<string, object> = {};
  responses[String(options.status)] =
    options.schemaId === null
      ? { description: "Done" }
      : {
          description: "OK",
          content: {
            "application/json": { schema: { $ref: `#/components/schemas/${options.schemaId}` } },
          },
        };
  for (const [status, codes] of Object.entries(options.errors)) {
    responses[status] = errorResponse(`Error codes: ${codes.join(", ")}`);
  }
  const operation: Record<string, unknown> = {
    summary: options.summary,
    parameters: options.parameters,
    responses,
  };
  if (options.body !== undefined) {
    operation.requestBody = jsonBody(options.body);
  }
  if (options.staff === true) {
    operation.security = [{ staffSession: [] }];
  }
  return operation;
}

// Staff GET endpoints: like getOperation, plus the login requirement.
function staffGetOperation(summary: string, parameters: Parameter[], schemaId: string, errors: string[]) {
  const operation = getOperation(summary, parameters, schemaId, errors).get as Record<string, unknown>;
  const responses = operation.responses as Record<string, object>;
  responses["401"] = errorResponse("Error codes: UNAUTHENTICATED");
  return { get: { ...operation, security: [{ staffSession: [] }] } };
}

const bibParameter: Parameter = {
  name: "bib",
  in: "path",
  required: true,
  description: "Bib number",
  schema: { type: "integer" },
};

export function buildOpenApiDocument() {
  // Referencing the modules makes sure their schemas are registered before we read them.
  void publicSchemas;
  void staffSchemas;

  // Every zod schema with a `.meta({ id })` becomes a component that others can point to.
  const generated = z.toJSONSchema(z.globalRegistry, {
    uri: (id) => `#/components/schemas/${id}`,
  });
  const schemas: Record<string, object> = {};
  for (const [id, schema] of Object.entries(generated.schemas)) {
    // Each component would repeat "$schema" and "$id"; OpenAPI does not need them.
    const { $schema, $id, ...rest } = schema as Record<string, unknown>;
    void $schema;
    void $id;
    schemas[id] = rest;
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Bouldering Competition API",
      version: "1",
      description:
        "Results, sign-up and staff tools of the yearly bouldering competition. Errors use the " +
        "ApiError shape with a stable code. Staff endpoints need the session cookie that " +
        "POST /auth/login sets.",
    },
    servers: [{ url: "/api/v1" }],
    paths: {
      "/editions": getOperation("All published editions, newest first", [], "EditionList", []),
      "/editions/{year}": getOperation(
        "One edition: categories and rounds",
        [yearParameter],
        "EditionDetail",
        ["EDITION_NOT_FOUND"],
      ),
      "/editions/{year}/leaderboard": getOperation(
        "Overall ranking per category",
        [yearParameter, categoryParameter],
        "OverallLeaderboard",
        ["EDITION_NOT_FOUND", "CATEGORY_NOT_FOUND"],
      ),
      "/editions/{year}/rounds/{kind}/leaderboard": getOperation(
        "One round's ranking per category",
        [yearParameter, kindParameter, categoryParameter],
        "RoundLeaderboard",
        ["EDITION_NOT_FOUND", "ROUND_NOT_FOUND", "CATEGORY_NOT_FOUND"],
      ),
      "/editions/{year}/rounds/{kind}/boulders": getOperation(
        "One round's boulders with tops, flashes and current value",
        [yearParameter, kindParameter, categoryParameter],
        "RoundBoulders",
        ["EDITION_NOT_FOUND", "ROUND_NOT_FOUND", "CATEGORY_NOT_FOUND"],
      ),
      "/editions/{year}/boulders/{label}": getOperation(
        "One boulder and every climber's result on it",
        [
          yearParameter,
          { name: "label", in: "path", required: true, description: "e.g. O-14", schema: { type: "string" } },
        ],
        "BoulderDetail",
        ["EDITION_NOT_FOUND", "BOULDER_NOT_FOUND"],
      ),
      "/editions/{year}/competitors": getOperation(
        "Registered (confirmed) climbers per category",
        [yearParameter, categoryParameter],
        "CompetitorList",
        ["EDITION_NOT_FOUND", "CATEGORY_NOT_FOUND"],
      ),
      "/editions/{year}/competitors/{bib}": getOperation(
        "One climber's results in every round",
        [
          yearParameter,
          { name: "bib", in: "path", required: true, description: "Bib number", schema: { type: "integer" } },
        ],
        "CompetitorDetail",
        ["EDITION_NOT_FOUND", "COMPETITOR_NOT_FOUND"],
      ),

      // --- Sign-up ---
      "/editions/{year}/registration": getOperation(
        "What the sign-up form needs, and whether it is open",
        [yearParameter],
        "RegistrationInfo",
        ["EDITION_NOT_FOUND"],
      ),
      "/editions/{year}/registrations": {
        post: writeOperation({
          summary:
            "Sign up. Emails a confirmation link; always answers check_email, so it never " +
            "reveals whether an email is registered",
          parameters: [yearParameter],
          body: publicSignupBody,
          status: 202,
          schemaId: "SignupAccepted",
          errors: {
            400: ["VALIDATION_ERROR", "AGE_TOO_YOUNG"],
            404: ["EDITION_NOT_FOUND"],
            409: ["REGISTRATION_CLOSED"],
            429: ["RATE_LIMITED"],
          },
        }),
      },
      "/editions/{year}/registrations/verify": {
        post: writeOperation({
          summary: "Confirm a sign-up with the token from the emailed link; returns the bib",
          parameters: [yearParameter],
          body: z.object({ token: z.string() }),
          status: 200,
          schemaId: "SignupVerified",
          errors: {
            400: ["TOKEN_INVALID", "TOKEN_USED", "TOKEN_EXPIRED", "VALIDATION_ERROR"],
            404: ["EDITION_NOT_FOUND"],
            409: ["ALREADY_REGISTERED", "REGISTRATION_CLOSED"],
          },
        }),
      },

      // --- Staff login ---
      "/auth/login": {
        post: writeOperation({
          summary: "Staff login. Sets the session cookie",
          parameters: [],
          body: z.object({ username: z.string(), password: z.string() }),
          status: 200,
          schemaId: "StaffSession",
          errors: { 400: ["VALIDATION_ERROR"], 401: ["LOGIN_FAILED"], 429: ["RATE_LIMITED"] },
        }),
      },
      "/auth/logout": {
        post: writeOperation({
          summary: "Staff logout. Ends the session",
          parameters: [],
          status: 204,
          schemaId: null,
          errors: {},
        }),
      },
      "/auth/me": {
        get: {
          ...staffGetOperation("The logged-in staff member", [], "StaffSession", []).get,
          parameters: [],
        },
      },

      // --- Staff: competitors ---
      "/editions/{year}/staff/competitors": {
        ...staffGetOperation(
          "Competitors with personal data. Pending sign-ups first",
          [
            yearParameter,
            { name: "search", in: "query", required: false, description: "Name, bib, email, phone, club or city", schema: { type: "string" } },
            { name: "status", in: "query", required: false, description: "Only this status", schema: { type: "string", enum: ["pending", "confirmed", "rejected", "withdrawn"] } },
          ],
          "StaffCompetitorList",
          ["EDITION_NOT_FOUND"],
        ),
        post: writeOperation({
          summary: "Register someone at the desk (no email step). Starts as pending",
          parameters: [yearParameter],
          body: signupFields,
          status: 201,
          schemaId: "StaffCompetitorSaved",
          errors: {
            400: ["VALIDATION_ERROR", "AGE_TOO_YOUNG"],
            401: ["UNAUTHENTICATED"],
            404: ["EDITION_NOT_FOUND"],
            409: ["ALREADY_REGISTERED", "EDITION_FINALIZED"],
          },
          staff: true,
        }),
      },
      "/editions/{year}/staff/competitors/{bib}": {
        patch: writeOperation({
          summary:
            "Edit a competitor, record parental consent, apply or dismiss a returning climber's " +
            "changes, or set the status (confirm, reject, withdraw). Send only what changes",
          parameters: [yearParameter, bibParameter],
          body: z.object({
            firstName: z.string(),
            lastName: z.string(),
            gender: z.enum(["female", "male"]),
            birthDate: z.string(),
            email: z.string(),
            phone: z.string(),
            club: z.string().nullable(),
            city: z.string(),
            experience: z.string(),
            gradeScale: z.enum(["font", "gym"]).nullable(),
            gradeValue: z.string().nullable(),
            parentalConsent: z.boolean(),
            personChanges: z.enum(["apply", "dismiss"]),
            status: z.enum(["pending", "confirmed", "rejected", "withdrawn"]),
          }).partial(),
          status: 200,
          schemaId: "StaffCompetitorSaved",
          errors: {
            400: ["VALIDATION_ERROR"],
            401: ["UNAUTHENTICATED"],
            404: ["EDITION_NOT_FOUND", "COMPETITOR_NOT_FOUND"],
            409: [
              "PARENTAL_CONSENT_REQUIRED",
              "AGE_TOO_YOUNG",
              "EMAIL_TAKEN",
              "COMPETITOR_HAS_RESULTS",
              "ROUND_FINALIZED",
              "EDITION_FINALIZED",
            ],
          },
          staff: true,
        }),
      },
      "/editions/{year}/staff/grade-overview": staffGetOperation(
        "How many pending and confirmed climbers chose each grade, per category",
        [yearParameter],
        "GradeOverview",
        ["EDITION_NOT_FOUND"],
      ),
    },
    components: {
      schemas,
      securitySchemes: {
        staffSession: { type: "apiKey", in: "cookie", name: "staff_session" },
      },
    },
  };
}
