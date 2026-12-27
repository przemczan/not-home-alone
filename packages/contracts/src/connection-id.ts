import { z } from "zod";

export const connectionIdSchema = z.string().describe("The connection's id.");
