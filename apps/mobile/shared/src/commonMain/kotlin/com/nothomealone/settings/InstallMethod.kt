package com.nothomealone.settings

/**
 * How the server was installed, which Backups and Updates read to give the commands that fit it: the install
 * script's `nothomealone` wrapper, or Compose for the container image.
 */
enum class InstallMethod { Script, Container }
