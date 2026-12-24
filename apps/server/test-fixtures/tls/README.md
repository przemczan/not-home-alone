# TLS test fixtures

A self-signed certificate for `push.example.test`, valid until 2126, which the
tests of the push sender and of the outgoing fetch serve a local server with
(`src/platform/notifications/web-push/pinned-request.test.ts`,
`src/platform/outgoing-requests/pinned-outgoing-fetch.test.ts`). The key is for
tests only and secures nothing.

Made with:

```sh
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 36500 \
  -subj "/CN=push.example.test" -addext "subjectAltName=DNS:push.example.test" \
  -keyout push-service.key -out push-service.crt
```
