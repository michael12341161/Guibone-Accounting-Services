/**
 * Dev-server proxy for the PHP backend.
 *
 * Create React App loads this file automatically when it starts (`npm start`).
 * It mounts `/backend/*` on the dev server and forwards it to Apache, so the
 * React app and the API answer on the *same origin* - whatever origin the page
 * itself was opened from.
 *
 * That is the whole point. Without it the frontend calls an absolute
 * `http://localhost/Monitoring/...`, which is resolved by the *visitor's*
 * browser against the *visitor's* machine. On the developer's own PC that
 * happens to be the right computer, so local development never notices. Open
 * the same app through a forwarded port, a dev tunnel or a LAN address and
 * `localhost` becomes a machine with no XAMPP on it: every API call fails and
 * the app looks like it lost its database.
 *
 * Routing the API through the page's own origin also means one forwarded port
 * is enough, and the requests are same-origin - no CORS preflight, and the
 * session cookie is a first-party cookie on the tunnel host.
 *
 * This file affects `npm start` only. `npm run build` output is served by
 * Apache, which already sits in front of `backend/` - see docs/SETUP.md.
 */

const { createProxyMiddleware } = require("http-proxy-middleware");

/**
 * Where Apache is listening, as seen from the machine running the dev server -
 * never from the visitor's. Override if Apache is not on port 80.
 */
const BACKEND_TARGET = process.env.MONITORING_BACKEND_TARGET || "http://127.0.0.1";

/**
 * Path of `backend/` inside the Apache web root. Matches the default project
 * location, `c:\xampp\htdocs\Monitoring\monitoring`. Override if it moved.
 */
const BACKEND_PATH = (process.env.MONITORING_BACKEND_PATH || "/Monitoring/monitoring/backend")
  .replace(/\/+$/, "");

/**
 * Backups, certificate rendering and bulk exports can run for minutes. Talking
 * to Apache directly there is no proxy in the middle to give up first, so the
 * limits here are generous enough not to introduce a failure the direct setup
 * does not have.
 */
const PROXY_TIMEOUT_MS = 10 * 60 * 1000;

module.exports = function setupProxy(app) {
  app.use(
    createProxyMiddleware("/backend", {
      target: BACKEND_TARGET,
      changeOrigin: true,
      // Apache serves the API over plain HTTP even when the page reached the
      // dev server over HTTPS. Leaving the forwarding headers off keeps
      // monitoring_is_https() reading false, so session and JWT cookies are set
      // without the Secure flag - which is what a browser needs here, since the
      // hop it can see terminates at the dev server.
      xfwd: false,
      ws: false,
      proxyTimeout: PROXY_TIMEOUT_MS,
      timeout: PROXY_TIMEOUT_MS,
      logLevel: "warn",
      pathRewrite: { "^/backend": BACKEND_PATH },
      onProxyReq(proxyReq) {
        // The browser treats these calls as same-origin and sends no Origin
        // header of its own; the proxy would otherwise invent one. Dropping it
        // keeps the request non-CORS all the way to PHP, so the backend's
        // origin whitelist is neither consulted nor accidentally widened to
        // include the tunnel host.
        proxyReq.removeHeader("origin");
      },
      onError(err, req, res) {
        // Default behaviour is an empty socket hang-up, which surfaces in the
        // UI as an unexplained network error. Answer in the shape the API
        // client already knows how to report.
        if (!res || res.headersSent) {
          return;
        }

        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            success: false,
            message:
              "Cannot reach the PHP backend. Start Apache in the XAMPP control panel " +
              `(tried ${BACKEND_TARGET}${BACKEND_PATH}): ${err.message}`,
          })
        );
      },
    })
  );
};
