const auth = require("../lib/auth");
const { setHeaders, sendJson, errorResponse, error, readJson, assertSameOrigin } = require("../lib/http");

function createHandler(service = auth) {
  return async function handler(req, res) {
    setHeaders(res);
    try {
      if (req.method === "GET") {
        sendJson(res, 200, { models: await service.getAdminModels(req) });
        return;
      }
      const methods = { POST: "createAdminModel", PATCH: "updateAdminModel", DELETE: "deleteAdminModel" };
      if (!Object.hasOwn(methods, req.method)) {
        res.setHeader("allow", "GET, POST, PATCH, DELETE");
        throw error(405, "method_not_allowed", "Yöntem desteklenmiyor.");
      }
      assertSameOrigin(req);
      const body = await readJson(req, 16384);
      sendJson(res, req.method === "POST" ? 201 : 200, { models: await service[methods[req.method]](req, body) });
    } catch (cause) { errorResponse(res, cause); }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.config = { api: { bodyParser: false } };
