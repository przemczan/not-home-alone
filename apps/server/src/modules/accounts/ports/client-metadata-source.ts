import type { ClientMetadata } from "../domain/assistant-sign-in.ts";

/** Reads the metadata document an app's `client_id` is the address of. */
export interface ClientMetadataSource {
  /**
   * What the document says, or undefined when it can't be read, isn't a metadata document or names
   * another `client_id` than its own address. Never rejects.
   */
  read(documentUrl: URL): Promise<ClientMetadata | undefined>;
}
