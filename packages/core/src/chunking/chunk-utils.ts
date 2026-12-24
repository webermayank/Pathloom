import { createHash } from 'node:crypto';

export interface LineChunkSlice {
  readonly startLine: number;
  readonly endLine: number;
  readonly content: string;
}

export function computeChunkContentHash(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function createStableChunkId(
  relativePath: string,
  symbolId: string | null,
  chunkIndex: number,
  contentHash: string,
): string {
  const key = `${relativePath}|${symbolId ?? 'file'}|${chunkIndex}|${contentHash}`;
  const digest = createHash('sha256').update(key).digest('hex').slice(0, 16);
  return `chunk_${digest}`;
}

export function splitLinesWithOverlap(
  lines: readonly string[],
  baseStartLine: number,
  maxChunkChars: number,
  overlapChars: number,
): LineChunkSlice[] {
  if (lines.length === 0) {
    return [];
  }

  const slices: LineChunkSlice[] = [];
  let startIdx = 0;

  while (startIdx < lines.length) {
    let endIdx = startIdx;
    let charCount = 0;

    while (endIdx < lines.length) {
      const line = lines[endIdx] ?? '';
      const addedChars = endIdx === startIdx ? line.length : line.length + 1;
      if (endIdx > startIdx && charCount + addedChars > maxChunkChars) {
        break;
      }
      charCount += addedChars;
      endIdx += 1;
    }

    const content = lines.slice(startIdx, endIdx).join('\n');
    if (content.trim().length > 0) {
      slices.push({
        startLine: baseStartLine + startIdx,
        endLine: baseStartLine + endIdx - 1,
        content,
      });
    }

    if (endIdx >= lines.length) {
      break;
    }

    let nextStartIdx = endIdx;
    if (overlapChars > 0) {
      let overlapAccum = 0;
      let candidateIdx = endIdx - 1;
      while (candidateIdx > startIdx) {
        const lineLen = (lines[candidateIdx] ?? '').length + 1;
        if (overlapAccum + lineLen > overlapChars) {
          break;
        }
        overlapAccum += lineLen;
        nextStartIdx = candidateIdx;
        candidateIdx -= 1;
      }
    }

    startIdx = nextStartIdx > startIdx ? nextStartIdx : endIdx;
  }

  return slices;
}
