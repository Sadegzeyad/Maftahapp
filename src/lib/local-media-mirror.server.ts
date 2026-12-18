import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { normalizeMediaPath } from "@/lib/media-url";

type EnvMap = Record<string, string | undefined>;

/** Detects ephemeral/serverless platforms where writing to local disk is unsafe or non-persistent. */
export function isServerlessRuntime(env: EnvMap = process.env): boolean {
  return Boolean(
    env["VERCEL"] ||
      env["NETLIFY"] ||
      env["AWS_LAMBDA_FUNCTION_NAME"] ||
      env["CF_PAGES"] ||
      env["K_SERVICE"],
  );
}

/**
 * Returns the configured local mirror directory ONLY when explicitly opted-in via
 * `LOCAL_MEDIA_MIRROR_DIR` and safe to write (disabled automatically on serverless
 * unless `LOCAL_MEDIA_MIRROR_ALLOW_SERVERLESS=true` is explicitly set for a mounted volume).
 */
export function getLocalMediaMirrorDir(env: EnvMap = process.env): string | null {
  const dir = (env["LOCAL_MEDIA_MIRROR_DIR"] ?? "").trim();
  if (!dir) return null;
  if (isServerlessRuntime(env) && env["LOCAL_MEDIA_MIRROR_ALLOW_SERVERLESS"] !== "true") {
    return null;
  }
  return path.resolve(dir);
}

/** Confines a normalized storefront media path strictly inside `baseDir`. */
export function resolveLocalMirrorPath(baseDir: string, rawMediaPath: string): string | null {
  const normalized = normalizeMediaPath(rawMediaPath);
  if (!normalized) return null;
  const root = path.resolve(baseDir);
  const target = path.resolve(root, normalized);
  if (!target.startsWith(`${root}${path.sep}`)) return null;
  return target;
}

export async function mirrorBytesToLocal(
  rawMediaPath: string,
  bytes: Uint8Array,
  env: EnvMap = process.env,
): Promise<{ mirrored: boolean; targetPath?: string; reason?: string }> {
  const dir = getLocalMediaMirrorDir(env);
  if (!dir) {
    return {
      mirrored: false,
      reason: isServerlessRuntime(env) ? "serverless_disabled" : "not_configured",
    };
  }
  const targetPath = resolveLocalMirrorPath(dir, rawMediaPath);
  if (!targetPath) {
    return { mirrored: false, reason: "invalid_path" };
  }
  const tmpPath = `${targetPath}.tmp.${crypto.randomUUID()}`;
  try {
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(tmpPath, bytes);
    await rename(tmpPath, targetPath);
    return { mirrored: true, targetPath };
  } catch (error) {
    await unlink(tmpPath).catch(() => undefined);
    console.warn("[local-media-mirror] Failed to mirror file locally:", error);
    return { mirrored: false, reason: "write_failed" };
  }
}

export async function readLocalMirrorBytes(
  rawMediaPath: string,
  env: EnvMap = process.env,
): Promise<Uint8Array | null> {
  const dir = getLocalMediaMirrorDir(env);
  if (!dir) return null;
  const targetPath = resolveLocalMirrorPath(dir, rawMediaPath);
  if (!targetPath) return null;
  try {
    const buf = await readFile(targetPath);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return null;
  }
}

export async function removeLocalMirrorFile(
  rawMediaPath: string,
  env: EnvMap = process.env,
): Promise<boolean> {
  const dir = getLocalMediaMirrorDir(env);
  if (!dir) return false;
  const targetPath = resolveLocalMirrorPath(dir, rawMediaPath);
  if (!targetPath) return false;
  try {
    await unlink(targetPath);
    return true;
  } catch {
    return false;
  }
}
