import { modulesFor } from "@sandbox-engines/cloudflare/dynamic-workers";
import { bundle as perl } from "@sandbox-engines/perl/bundle";
import { bundle as ruby } from "@sandbox-engines/ruby/bundle";
import exercise from "../../integration/named-engine.mjs?raw";

export default {
  async fetch(request: Request, env: { LOADER: WorkerLoader }) {
    const { pathname } = new URL(request.url);
    const both = pathname === "/both";
    if (!both && pathname !== "/perl")
      return new Response(null, { status: 404 });
    const code = {
      compatibilityDate: "2026-11-01",
      mainModule: "sandbox.js",
      globalOutbound: null,
      modules: {
        ...modulesFor(perl, ...(both ? [ruby] : [])),
        "exercise.js": exercise.replace(
          '"@sandbox-engines/core"',
          '"./sandbox-engines/core/index.js"',
        ),
        "sandbox.js": `
          import { exercise } from "./exercise.js";
          import { perl } from "./sandbox-engines/perl/index.js";
          ${both ? 'import { ruby } from "./sandbox-engines/ruby/index.js";' : ""}
          export default {async fetch(){
            return Response.json([await exercise(perl)${both ? ", await exercise(ruby)" : ""}]);
          }};
        `,
      },
    };
    const child = both
      ? env.LOADER.get("both", () => code)
      : env.LOADER.load(code);
    return child.getEntrypoint().fetch(request);
  },
};
