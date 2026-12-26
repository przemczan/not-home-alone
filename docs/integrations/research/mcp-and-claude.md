# Research: what an assistant needs from an MCP server

Facts from the official Claude and MCP docs, read on 2026-12-26. They inform
[assistants.md](../assistants.md) and are not the spec. **Nothing in them makes
the outcome impossible.**

## Claude on the web, phone and desktop

- It connects **from Anthropic's cloud**, on every one of these, so the server
  must be on the public internet, on the standard HTTPS port 443. A server
  behind a VPN can't be reached ([get started][start]).
- The name needs an IPv4 `A` record, and every address it leads to must be
  public. A redirect to another host drops the token ([troubleshooting][trouble]).
- A strict firewall must let in Anthropic's [outgoing addresses][ips].
- Transport: Streamable HTTP. The older HTTP+SSE is being deprecated
  ([building][build]).
- Sign-in: it follows the 2025-03-26, 2025-06-18 and 2025-11-25 MCP
  authorization versions ([building][build]).
- Every plan can add a custom connector; Free has one. On Team and Enterprise an
  owner adds it, and each member signs in ([get started][start]).
- Adding a connector on the phone is in beta ([use connectors][use]).
- Limits: 240 seconds a call and about 150,000 characters a result
  ([building][build]).

## Signing in

From [authentication][auth] unless another page is named:

- **Way back:** `https://claude.ai/api/mcp/auth_callback`. Claude Code uses
  `http://localhost:{port}/callback`, also `127.0.0.1`, on any port.
- **Registering:** a client metadata document, used when the server's metadata
  has `client_id_metadata_document_supported: true` and `none` among the token
  route's methods; otherwise dynamic registration.
- PKCE with S256 on every request. A 401 must have `WWW-Authenticate` with
  `resource_metadata`.
- The token route takes form-encoded bodies. A dead refresh token must answer
  `invalid_grant`. Refresh tokens are to be replaced at each use.
- Claude waits 10 seconds for metadata, registration and the token, and 30 for a
  refresh.
- The consent page must show the host of the way back.
- **Lifetimes:** none are published. MCP says access tokens should be short-lived
  ([MCP security][mcp-security]). The hour and the 90 days are our choice.

## Apps on a computer

- Claude Code connects from the computer itself, over HTTP, with the same sign-in
  or a bearer header. Sign-in **fails over plain `http://`** except on the same
  machine ([Claude Code][code]).
- A connector added on claude.ai reaches the server from Anthropic's cloud in
  Claude Code too, not over the home network ([Claude Code][code]).
- Not confirmed: how other makers' apps, or the `mcp-remote` bridge for the
  desktop app, handle a private certificate. NotHomeAlone's own
  [guides](../../guides/README.md) give a public one.

## The MCP specification

The latest version is 2026-07-28.

- It is now stateless: no `initialize` and no session id, and `server/discover`
  is required. A client whose connection breaks sends the call again as a new
  request ([changelog][mcp-changes]). Older clients still begin with
  `initialize`.
- All sign-in routes must be HTTPS, and ways back HTTPS or `localhost`. Public
  clients' refresh tokens must be replaced ([MCP security][mcp-security]).
- Dynamic registration is deprecated in favour of client metadata documents, and
  a server must check that a token is meant for it ([authorization][mcp-auth]).
- Labels such as read-only and destructive are hints, not to be trusted from an
  unknown server. Servers must check input, control access and limit rates
  ([tools][mcp-tools]).

## The TypeScript SDK

Version 2 is split into packages, among them `@modelcontextprotocol/server` and
`fastify`, and runs without sessions. It checks tokens but has no sign-in server
that isn't deprecated ([serving][sdk], [authorization][sdk-auth]). Version 1
stops at protocol 2025-11-25.

[start]: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
[use]: https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities
[trouble]: https://claude.com/docs/connectors/building/troubleshooting
[build]: https://claude.com/docs/connectors/building/index
[auth]: https://claude.com/docs/connectors/building/authentication
[ips]: https://platform.claude.com/docs/en/api/ip-addresses
[code]: https://code.claude.com/docs/en/mcp
[mcp-changes]: https://modelcontextprotocol.io/specification/2026-07-28/changelog
[mcp-auth]: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization
[mcp-security]: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations
[mcp-tools]: https://modelcontextprotocol.io/specification/2026-07-28/server/tools
[sdk]: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/fastify.md
[sdk-auth]: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/authorization.md
