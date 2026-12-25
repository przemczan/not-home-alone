#!/bin/bash
# Makes the certificates of the UI tests' server for localhost: server.crt, signed by authority.crt, which a Simulator
# is told to trust, and untrusted.crt, which no one signed. They are made anew for each run and trusted nowhere else.
#
#   apps/mobile/iosApp/make-certificates.sh <folder>
set -euo pipefail

folder=$1
# Every option is in this file, as macOS's own openssl (LibreSSL) lacks some of OpenSSL's flags.
settings="$folder/openssl.cnf"
cat > "$settings" << 'SETTINGS'
[req]
distinguished_name = name
prompt = no
[name]
CN = NotHomeAlone UI tests
[authority]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
[server]
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost
SETTINGS

for name in authority server untrusted; do
  openssl genrsa -out "$folder/$name.key" 2048 2> /dev/null
done
openssl req -x509 -new -sha256 -days 7 -config "$settings" -extensions authority \
  -key "$folder/authority.key" -out "$folder/authority.crt"
openssl req -x509 -new -sha256 -days 7 -config "$settings" -extensions server \
  -key "$folder/untrusted.key" -out "$folder/untrusted.crt"
openssl req -new -sha256 -config "$settings" -key "$folder/server.key" -out "$folder/server.csr"
openssl x509 -req -sha256 -days 7 -in "$folder/server.csr" -extfile "$settings" -extensions server \
  -CA "$folder/authority.crt" -CAkey "$folder/authority.key" -set_serial 1 -out "$folder/server.crt" 2> /dev/null
