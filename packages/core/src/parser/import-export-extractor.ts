import type { SyntaxNode } from 'web-tree-sitter';
import { getNodeLocation, makeStableId, stripQuotes } from './ast-utils.js';
import { resolveModuleSpecifier, type TsConfigPaths } from './module-resolver.js';
import type {
  ExportKind,
  ExportSpecifier,
  ExtractedExport,
  ExtractedImport,
  ImportKind,
  ImportSpecifier,
} from './types.js';

export interface ImportExportExtractionResult {
  readonly imports: readonly ExtractedImport[];
  readonly exports: readonly ExtractedExport[];
  readonly exportedLocalNames: ReadonlySet<string>;
}

export function extractImportsAndExports(
  rootNode: SyntaxNode,
  filePath: string,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: TsConfigPaths | null,
): ImportExportExtractionResult {
  const imports: ExtractedImport[] = [];
  const exports: ExtractedExport[] = [];
  const exportedLocalNames = new Set<string>();

  function visit(node: SyntaxNode): void {
    if (node.type === 'import_statement') {
      const extracted = parseImportStatement(node, filePath, knownFilePaths, tsConfigPaths);
      if (extracted) {
        imports.push(extracted);
      }
      return;
    }

    if (node.type === 'call_expression') {
      const fnNode = node.childForFieldName('function');
      if (fnNode?.type === 'import') {
        const dynamicImport = parseDynamicImport(node, filePath, knownFilePaths, tsConfigPaths);
        if (dynamicImport) {
          imports.push(dynamicImport);
        }
      }
    }

    if (node.type === 'export_statement') {
      const extracted = parseExportStatement(
        node,
        filePath,
        knownFilePaths,
        tsConfigPaths,
        exportedLocalNames,
      );
      if (extracted) {
        exports.push(extracted);
      }
    }

    for (const child of node.namedChildren) {
      visit(child);
    }
  }

  visit(rootNode);

  return {
    imports,
    exports,
    exportedLocalNames,
  };
}

function parseImportStatement(
  node: SyntaxNode,
  filePath: string,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: TsConfigPaths | null,
): ExtractedImport | null {
  const sourceNode = node.childForFieldName('source');
  if (!sourceNode) {
    return null;
  }

  const source = stripQuotes(sourceNode.text);
  const location = getNodeLocation(node);
  const statementIsTypeOnly = hasTypeKeyword(node);
  const specifiers: ImportSpecifier[] = [];
  let kind: ImportKind = 'side_effect';

  const importClause = node.namedChildren.find((c) => c.type === 'import_clause');
  if (importClause) {
    for (const child of importClause.namedChildren) {
      if (child.type === 'identifier') {
        specifiers.push({
          importedName: 'default',
          localName: child.text,
          isTypeOnly: statementIsTypeOnly,
        });
        kind = statementIsTypeOnly ? 'type_only' : 'default';
      } else if (child.type === 'namespace_import') {
        const localNode = child.namedChildren.find((c) => c.type === 'identifier');
        if (localNode) {
          specifiers.push({
            importedName: '*',
            localName: localNode.text,
            isTypeOnly: statementIsTypeOnly,
          });
          kind = statementIsTypeOnly ? 'type_only' : 'namespace';
        }
      } else if (child.type === 'named_imports') {
        for (const spec of child.namedChildren) {
          if (spec.type !== 'import_specifier') {
            continue;
          }
          const nameNode = spec.childForFieldName('name');
          const aliasNode = spec.childForFieldName('alias');
          if (!nameNode) {
            continue;
          }
          const specTypeOnly = statementIsTypeOnly || hasTypeKeyword(spec);
          specifiers.push({
            importedName: nameNode.text,
            localName: aliasNode?.text ?? nameNode.text,
            isTypeOnly: specTypeOnly,
          });
        }
        kind = statementIsTypeOnly ? 'type_only' : 'named';
      }
    }
  }

  const resolution = resolveModuleSpecifier(filePath, source, knownFilePaths, tsConfigPaths);

  return {
    id: makeStableId('imp', filePath, `${kind}:${source}`, location),
    filePath,
    kind,
    source,
    specifiers,
    isTypeOnly:
      statementIsTypeOnly || (specifiers.length > 0 && specifiers.every((s) => s.isTypeOnly)),
    location,
    resolution,
  };
}

function parseDynamicImport(
  callNode: SyntaxNode,
  filePath: string,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: TsConfigPaths | null,
): ExtractedImport | null {
  const argsNode = callNode.childForFieldName('arguments');
  const firstArg = argsNode?.namedChildren[0];
  const source =
    firstArg && (firstArg.type === 'string' || firstArg.type === 'template_string')
      ? stripQuotes(firstArg.text)
      : '<dynamic>';

  const location = getNodeLocation(callNode);
  const resolution =
    source === '<dynamic>'
      ? { status: 'unresolved' as const, method: 'unresolved' as const, resolvedPath: null }
      : resolveModuleSpecifier(filePath, source, knownFilePaths, tsConfigPaths);

  return {
    id: makeStableId('imp', filePath, `dynamic:${source}`, location),
    filePath,
    kind: 'dynamic',
    source,
    specifiers: [],
    isTypeOnly: false,
    location,
    resolution,
  };
}

function parseExportStatement(
  node: SyntaxNode,
  filePath: string,
  knownFilePaths: ReadonlySet<string>,
  tsConfigPaths: TsConfigPaths | null,
  exportedLocalNames: Set<string>,
): ExtractedExport | null {
  const location = getNodeLocation(node);
  const isTypeOnly = hasTypeKeyword(node);
  const sourceNode = node.childForFieldName('source');
  const source = sourceNode ? stripQuotes(sourceNode.text) : null;
  const specifiers: ExportSpecifier[] = [];

  const isDefault = node.children.some((c) => !c.isNamed && c.type === 'default');
  if (isDefault) {
    const defaultTarget = node.namedChildren[0];
    const localName = defaultTarget?.type === 'identifier' ? defaultTarget.text : 'default';
    if (defaultTarget?.type === 'identifier') {
      exportedLocalNames.add(defaultTarget.text);
    }
    specifiers.push({
      localName,
      exportedName: 'default',
      isTypeOnly,
    });
    return {
      id: makeStableId('exp', filePath, `default:${localName}`, location),
      filePath,
      kind: 'default',
      source: null,
      specifiers,
      isTypeOnly,
      location,
      resolution: null,
    };
  }

  const hasWildcard = node.children.some((c) => !c.isNamed && c.type === '*');
  if (hasWildcard && source !== null) {
    const namespaceNode = node.namedChildren.find((c) => c.type === 'namespace_export');
    const exportedName = namespaceNode?.namedChildren[0]?.text ?? '*';
    specifiers.push({
      localName: '*',
      exportedName,
      isTypeOnly,
    });
    return {
      id: makeStableId('exp', filePath, `re_export_namespace:${source}`, location),
      filePath,
      kind: 're_export_namespace',
      source,
      specifiers,
      isTypeOnly,
      location,
      resolution: resolveModuleSpecifier(filePath, source, knownFilePaths, tsConfigPaths),
    };
  }

  const exportClause = node.namedChildren.find((c) => c.type === 'export_clause');
  if (exportClause) {
    for (const spec of exportClause.namedChildren) {
      if (spec.type !== 'export_specifier') {
        continue;
      }
      const nameNode = spec.childForFieldName('name');
      const aliasNode = spec.childForFieldName('alias');
      if (!nameNode) {
        continue;
      }
      const specTypeOnly = isTypeOnly || hasTypeKeyword(spec);
      const localName = nameNode.text;
      const exportedName = aliasNode?.text ?? localName;
      if (source === null) {
        exportedLocalNames.add(localName);
      }
      specifiers.push({
        localName,
        exportedName,
        isTypeOnly: specTypeOnly,
      });
    }

    const kind: ExportKind = source !== null ? 're_export' : isTypeOnly ? 'type_export' : 'named';

    return {
      id: makeStableId('exp', filePath, `${kind}:${source ?? 'local'}`, location),
      filePath,
      kind,
      source,
      specifiers,
      isTypeOnly,
      location,
      resolution:
        source !== null
          ? resolveModuleSpecifier(filePath, source, knownFilePaths, tsConfigPaths)
          : null,
    };
  }

  const decl = node.namedChildren[0];
  if (decl) {
    const declNames = extractDeclarationExportNames(decl);
    for (const name of declNames) {
      exportedLocalNames.add(name);
      specifiers.push({
        localName: name,
        exportedName: name,
        isTypeOnly,
      });
    }
    const kind: ExportKind =
      decl.type === 'interface_declaration' || decl.type === 'type_alias_declaration' || isTypeOnly
        ? 'type_export'
        : 'named';

    return {
      id: makeStableId('exp', filePath, `${kind}:${declNames.join(',') || 'decl'}`, location),
      filePath,
      kind,
      source: null,
      specifiers,
      isTypeOnly: kind === 'type_export',
      location,
      resolution: null,
    };
  }

  return null;
}

function extractDeclarationExportNames(decl: SyntaxNode): string[] {
  if (decl.type === 'lexical_declaration' || decl.type === 'variable_declaration') {
    const names: string[] = [];
    for (const child of decl.namedChildren) {
      if (child.type === 'variable_declarator') {
        const nameNode = child.childForFieldName('name');
        if (nameNode) {
          names.push(nameNode.text);
        }
      }
    }
    return names;
  }

  const nameNode = decl.childForFieldName('name');
  return nameNode ? [nameNode.text] : [];
}

function hasTypeKeyword(node: SyntaxNode): boolean {
  return node.children.some((child) => !child.isNamed && child.type === 'type');
}
