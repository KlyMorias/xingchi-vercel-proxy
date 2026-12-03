const auth = require("../lib/auth");
const { setHeaders, sendJson, errorResponse, error, readJson, assertSameOrigin } = require("../lib/http");

function createHandler(service = auth) {
  return async function handler(req, res) {
    setHeaders(res);
    try {
      if (req.method === "GET") {
        sendJson(res, 200, { models: await service.getModelAccess(req) });
      } else if (req.method === "PATCH") {
        assertSameOrigin(req);
        const body = await readJson(req);
        sendJson(res, 200, { models: await service.updateModelAccess(req, body) });
      } else {
        res.setHeader("allow", "GET, PATCH");
        throw error(405, "method_not_allowed", "Yöntem desteklenmiyor.");
      }
    } catch (cause) { errorResponse(res, cause); }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.config = { api: { bodyParser: false } };
