const app = require("../server");

module.exports = (req, res) => {
  // Normalize Vercel rewrite URL so Express routes /api/:op consistently
  if (req.url && req.url.startsWith("/api/index")) {
    const parsed = new URL(req.url, "http://localhost");
    const op = parsed.searchParams.get("__op");
    if (op) {
      parsed.searchParams.delete("__op");
      const qs = parsed.searchParams.toString();
      req.url = "/api/" + op + (qs ? "?" + qs : "");
    }
  }
  return app(req, res);
};
