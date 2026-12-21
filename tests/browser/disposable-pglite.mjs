// A separate process keeps the socket responsive during synchronous build steps.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

if (!process.send) throw new Error("Use the Playwright setup.");
const db = await PGlite.create();
const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: Number(process.argv[2]), maxConnections: 40 });
process.once("disconnect", () => process.exit(0));
await server.start();
process.send("ready");
