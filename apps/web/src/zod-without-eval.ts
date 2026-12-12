import { z } from "zod";

// The CSP has no 'unsafe-eval'. Zod probes `new Function` as each object schema is made, which the
// browser refuses and reports as a CSP violation; jitless, it never tries. main.tsx imports this
// first, so it runs before any schema module.
z.config({ jitless: true });
