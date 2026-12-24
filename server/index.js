// Starts the table: `npm start`, then open the address shown.
//
//   PORT      where to listen (3000)
//   DATA_DIR  where tables are saved (var/ in this folder)
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3000);
const app = createApp({
  dir:
    process.env.DATA_DIR ?? fileURLToPath(new URL("../var", import.meta.url)),
  visitorHeader: process.env.RAILWAY_ENVIRONMENT_ID ? "x-real-ip" : null,
});
app.server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is taken. Try: PORT=${port + 1} npm start`
      : error,
  );
  process.exit(1);
});
app.server.listen(port, () => {
  console.log(`Pax Pamir is at http://localhost:${port}/`);
  if (process.env.RAILWAY_ENVIRONMENT_ID) return;
  const near = Object.values(networkInterfaces())
    .flat()
    .filter((x) => x.family === "IPv4" && !x.internal);
  for (const { address } of near)
    console.log(`On the same Wi-Fi: http://${address}:${port}/`);
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
