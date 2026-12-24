// Vercel Web Analytics (page views). The site is plain JS, so this uses the package's framework-free inject().
// Needs Analytics switched on for the project in the Vercel dashboard. Local development is not tracked.
import { inject } from "../../../node_modules/@vercel/analytics/dist/index.mjs";
if (!["localhost", "127.0.0.1", ""].includes(location.hostname)) inject({ mode: "production" });
