import type { FastifyInstance } from "fastify";

/**
 * Parses JSON bodies as Fastify does, except that a request naming JSON but sending no bytes has no
 * body, as one naming no media type: an HTTP client may label every PUT and DELETE as JSON, body or
 * not, and the mobile app's generated client does. Fastify would refuse such a tick, untick or list
 * deletion as a bad request; a route that needs a body still refuses it, as its body fails
 * validation.
 */
export function registerJsonBodyParser(app: FastifyInstance): void {
  const parseJson = app.getDefaultJsonParser(
    app.initialConfig.onProtoPoisoning ?? "error",
    app.initialConfig.onConstructorPoisoning ?? "error",
  );
  app.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) => {
    // Read as a string, as `parseAs` asks; Fastify's types allow a Buffer for any parser.
    const text = typeof body === "string" ? body : body.toString("utf8");
    if (text.length === 0) {
      done(null, undefined);
      return;
    }
    // Fastify's parser answers through `done`, and returns nothing.
    void parseJson(request, text, done);
  });
}
