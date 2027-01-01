// The page's security policy forbids eval; this stops zod from probing for it. Must be the first import in main.tsx.
import { config } from "zod";
config({ jitless: true });
