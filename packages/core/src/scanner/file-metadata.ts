import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { BINARY_DETECTION_SAMPLE_BYTES } from './constants.js';
import type { ScannedFileMetadata, ScanWarning } from './types.js';

export type FileMetadataResult =
  | { readonly ok: true; readonly metadata: ScannedFileMetadata }
  | { readonly ok: false; readonly warning: ScanWarning };

export interface ExtractMetadataOptions {
  readonly maxFileSizeBytes: number;
}

export async function extractFileMetadata(
  absolutePath: string,
  relativePath: string,
  extension: string,
  options: ExtractMetadataOptions,
): Promise<FileMetadataResult> {
  try {
    const stats = await lstat(absolutePath);
    if (!stats.isFile()) {
      return {
        ok: false,
        warning: {
          code: 'UNREADABLE_FILE',
          path: relativePath,
          message: `Skipped non-regular file: ${relativePath}`,
        },
      };
    }

    if (stats.size > options.maxFileSizeBytes) {
      return {
        ok: false,
        warning: {
          code: 'FILE_TOO_LARGE',
          path: relativePath,
          message: `File exceeds maximum size (${stats.size} > ${options.maxFileSizeBytes} bytes): ${relativePath}`,
        },
      };
    }

    const inspection = await inspectFileStream(absolutePath);
    if (inspection.isBinary) {
      return {
        ok: false,
        warning: {
          code: 'BINARY_FILE',
          path: relativePath,
          message: `Excluded binary file: ${relativePath}`,
        },
      };
    }

    return {
      ok: true,
      metadata: {
        relativePath,
        absolutePath,
        extension,
        sizeBytes: stats.size,
        modifiedAt: stats.mtime.toISOString(),
        sha256: inspection.sha256,
        lineCount: inspection.lineCount,
        isEmpty: stats.size === 0,
      },
    };
  } catch (error: unknown) {
    return {
      ok: false,
      warning: mapFsErrorToWarning(error, relativePath),
    };
  }
}

interface StreamInspectionResult {
  readonly isBinary: boolean;
  readonly sha256: string;
  readonly lineCount: number;
}

async function inspectFileStream(absolutePath: string): Promise<StreamInspectionResult> {
  const hash = createHash('sha256');
  const stream = createReadStream(absolutePath, { highWaterMark: 64 * 1024 });

  let sampleBytesChecked = 0;
  let newlineCount = 0;
  let totalBytes = 0;
  let lastByte = -1;

  try {
    for await (const rawChunk of stream) {
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk as Uint8Array);

      if (sampleBytesChecked < BINARY_DETECTION_SAMPLE_BYTES) {
        const remainingSample = BINARY_DETECTION_SAMPLE_BYTES - sampleBytesChecked;
        const sampleSlice = chunk.subarray(0, remainingSample);
        if (sampleSlice.includes(0)) {
          stream.destroy();
          return {
            isBinary: true,
            sha256: '',
            lineCount: 0,
          };
        }
        sampleBytesChecked += sampleSlice.length;
      }

      hash.update(chunk);
      totalBytes += chunk.length;

      for (const byte of chunk) {
        if (byte === 10) {
          newlineCount += 1;
        }
      }

      if (chunk.length > 0) {
        const tail = chunk.at(-1);
        if (tail !== undefined) {
          lastByte = tail;
        }
      }
    }
  } finally {
    if (!stream.destroyed) {
      stream.destroy();
    }
  }

  const lineCount = totalBytes === 0 ? 0 : lastByte === 10 ? newlineCount : newlineCount + 1;

  return {
    isBinary: false,
    sha256: hash.digest('hex'),
    lineCount,
  };
}

function mapFsErrorToWarning(error: unknown, relativePath: string): ScanWarning {
  const code = getErrnoCode(error);
  const detail = error instanceof Error ? error.message : String(error);

  if (code === 'ENOENT') {
    return {
      code: 'FILE_DELETED',
      path: relativePath,
      message: `File was deleted during scanning: ${relativePath}`,
    };
  }

  if (code === 'EACCES' || code === 'EPERM') {
    return {
      code: 'PERMISSION_DENIED',
      path: relativePath,
      message: `Permission denied reading file: ${relativePath}`,
    };
  }

  return {
    code: 'UNREADABLE_FILE',
    path: relativePath,
    message: `Failed to read file ${relativePath}: ${detail}`,
  };
}

function getErrnoCode(error: unknown): string | undefined {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return undefined;
}
