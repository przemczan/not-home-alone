#!/bin/sh
# Installs a release tarball as deploy/README.md does by hand, at image build time, with
# the unit unchanged and the container's own settings in a drop-in beside it.
#
#   install.sh VERSION TARBALL DROP_IN_DIRECTORY
set -eu

version=$1
tarball=$2
drop_ins=$3

mkdir -p "/opt/nothomealone/$version"
tar -xzf "$tarball" -C "/opt/nothomealone/$version" --strip-components=1
ln -sfn "$version" /opt/nothomealone/current
install -D -m 0644 /opt/nothomealone/current/deploy/sysusers/nothomealone.conf /etc/sysusers.d/nothomealone.conf
systemd-sysusers
install -d -m 0750 -g nothomealone /etc/nothomealone
# The host reaches the server through the published port, at this origin.
printf 'PUBLIC_ORIGIN=%s\n' 'http://127.0.0.1:18080' > /etc/nothomealone/config.env
chown root:nothomealone /etc/nothomealone/config.env
chmod 0640 /etc/nothomealone/config.env
install -m 0644 /opt/nothomealone/current/deploy/systemd/nothomealone.service /etc/systemd/system/
install -d -m 0755 /etc/systemd/system/nothomealone.service.d
install -m 0644 "$drop_ins"/*.conf /etc/systemd/system/nothomealone.service.d/
# No systemd runs at build time; enable only links the unit into multi-user.target.
systemctl enable nothomealone.service
