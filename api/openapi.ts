// The OpenAPI description of the API, served at GET /api/v1/openapi.json.
//
// OpenAPI is the standard way to describe an HTTP API, so tools can read it: generate a typed
// client for a mobile app, or show interactive docs. The response shapes are not written twice:
// they come from the zod schemas in routes/public-schemas.ts, which zod 4 can turn into JSON
// Schema itself (every schema there with `.meta({ id })` becomes a named component).
//
// When you add an endpoint, add it to `paths` below.

import { z } from "zod";
import * as publicSchemas from "./routes/public-schemas";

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

export function buildOpenApiDocument() {
  // Referencing the module makes sure its schemas are registered before we read them.
  void publicSchemas;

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
        "Public results of the yearly bouldering competition. Errors use the ApiError shape " +
        "with a stable code.",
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
    },
    components: { schemas },
  };
}
