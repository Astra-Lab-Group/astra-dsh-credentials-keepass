---
description: "KeePassXC vault backend for astra-dsh-credentials."
kind: "package-reference"
---

# astra-dsh-credentials-keepassxc

English | [中文](README.zh.md)

## Summary

The KeePassXC vault backend for `astra-dsh-credentials`: the local vault answers credential lookups as the store behind the synchronous credential layer.

## Table of Contents

- Model Experience
- Known Limitations and Deferred Work

## Dev Note

Developed in its own repository: build and test with the repository's standard workflow (`pnpm run build`, `pnpm run test`); the package README covers the loop.

## Model Experience

None, as the vault backend answers credential lookups before any request is built.

#### KV Cache effect

It supplies secrets to other layers and never enters model context; a lookup failure surfaces as a configuration error, not as prompt text.

## Known Limitations and Deferred Work

- **Backend only** — the vault entry and the provider chain live in `astra-dsh-credentials` and the vault-entry package; this package implements one backend behind that interface.
- **Synchronous by construction** — the plugin loads statically so the synchronous credential seam is not bent around a dynamic import.
