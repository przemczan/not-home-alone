import { z } from "zod";

/**
 * What counts of an app's details, in a registration (RFC 7591) and in a metadata document alike;
 * the domain checks what they say. Other fields are ignored.
 */
export const clientMetadataSchema = z.object({
  client_name: z.string().optional(),
  redirect_uris: z.array(z.string()),
  token_endpoint_auth_method: z.string().optional(),
});
