import { readFileSync, writeFileSync } from "node:fs";

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
delete config.routes;
writeFileSync("wrangler.deploy.json", `${JSON.stringify(config, null, 2)}\n`);
console.log("prepared wrangler.deploy.json without routes");
