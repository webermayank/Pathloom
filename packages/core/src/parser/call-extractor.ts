import type { SyntaxNode } from 'web-tree-sitter';
import { getNodeLocation, makeStableId } from './ast-utils.js';
import type { CallKind, ExtractedCall, ExtractedSymbol, SourceLocation } from './types.js';

const CALLABLE_KINDS = new Set(['function', 'arrow_function', 'method', 'constructor']);

export function extractCalls(
  rootNode: SyntaxNode,
  filePath: string,
  symbols: readonly ExtractedSymbol[],
): readonly ExtractedCall[] {
  const calls: ExtractedCall[] = [];
  const callableSymbols = symbols.filter((sym) => CALLABLE_KINDS.has(sym.kind));

  function visit(node: SyntaxNode): void {
    if (node.type === 'call_expression') {
      const fnNode = node.childForFieldName('function');
      if (fnNode && fnNode.type !== 'import') {
        const location = getNodeLocation(node);
        const callerSymbolId = findEnclosingCallableId(location, callableSymbols);

        if (fnNode.type === 'member_expression') {
          const objectNode = fnNode.childForFieldName('object');
          const propertyNode = fnNode.childForFieldName('property');
          const receiverName = objectNode?.text ?? null;
          const calleeName = fnNode.text;

          calls.push({
            id: makeStableId('call', filePath, `method:${calleeName}`, location),
            filePath,
            kind: 'method_call',
            calleeName: propertyNode ? `${receiverName ?? ''}.${propertyNode.text}` : calleeName,
            receiverName,
            callerSymbolId,
            detectionMode: 'syntactic',
            resolvedTargetSymbolId: null,
            location,
          });
        } else {
          const kind: CallKind = 'function_call';
          calls.push({
            id: makeStableId('call', filePath, `fn:${fnNode.text}`, location),
            filePath,
            kind,
            calleeName: fnNode.text,
            receiverName: null,
            callerSymbolId,
            detectionMode: 'syntactic',
            resolvedTargetSymbolId: null,
            location,
          });
        }
      }
    } else if (node.type === 'new_expression') {
      const constructorNode = node.childForFieldName('constructor');
      if (constructorNode) {
        const location = getNodeLocation(node);
        const callerSymbolId = findEnclosingCallableId(location, callableSymbols);
        calls.push({
          id: makeStableId('call', filePath, `new:${constructorNode.text}`, location),
          filePath,
          kind: 'constructor_call',
          calleeName: constructorNode.text,
          receiverName: null,
          callerSymbolId,
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
          location,
        });
      }
    }

    for (const child of node.namedChildren) {
      visit(child);
    }
  }

  visit(rootNode);
  return calls;
}

function findEnclosingCallableId(
  location: SourceLocation,
  callableSymbols: readonly ExtractedSymbol[],
): string | null {
  let bestMatch: ExtractedSymbol | null = null;

  for (const sym of callableSymbols) {
    if (!containsLocation(sym.location, location)) {
      continue;
    }
    if (!bestMatch || isStrictlySmaller(sym.location, bestMatch.location)) {
      bestMatch = sym;
    }
  }

  return bestMatch?.id ?? null;
}

function containsLocation(outer: SourceLocation, inner: SourceLocation): boolean {
  const startsAfterOrAt =
    inner.start.line > outer.start.line ||
    (inner.start.line === outer.start.line && inner.start.column >= outer.start.column);
  const endsBeforeOrAt =
    inner.end.line < outer.end.line ||
    (inner.end.line === outer.end.line && inner.end.column <= outer.end.column);
  return startsAfterOrAt && endsBeforeOrAt;
}

function isStrictlySmaller(a: SourceLocation, b: SourceLocation): boolean {
  const aLines = a.end.line - a.start.line;
  const bLines = b.end.line - b.start.line;
  if (aLines !== bLines) {
    return aLines < bLines;
  }
  return a.end.column - a.start.column < b.end.column - b.start.column;
}
