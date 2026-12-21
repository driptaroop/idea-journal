# Reporting security concerns

Use **Security → Report a vulnerability** on the GitHub repository when private reporting is enabled. If the option is unavailable, ask the maintainer to open a private reporting channel. Keep the public request free of vulnerability details.

Include the version or commit, operating system, installation method, impact and a minimal reproduction using synthetic data. Omit real journals, credentials, cookies, database files and attachments.

## Operating an installation

Keep the service on loopback during owner setup. For remote use, follow the [HTTPS proxy guidance](README.md#run-with-docker). Keep the data directory and exports private. Revoke exposed tokens in **Agent access**. See [upgrade and recovery](README.md#upgrade-and-recover) for password resets and restoring a stopped installation.
